import { setTimeout as delay } from 'node:timers/promises'
import { fork } from 'node:child_process'
import { Problem, check } from '../utils/common.js'
import { FilePart } from '../models/index.js'
let active = 0
export async function extract(file) {
  check(
    file &&
      file.mimetype === 'application/pdf' &&
      /\.pdf$/i.test(file.originalname) &&
      file.buffer.subarray(0, 5).toString() === '%PDF-' &&
      file.buffer.subarray(-4096).includes('%%EOF'),
    400,
    'Choose a valid PDF file.',
  )
  check(active < 2, 503, 'Other PDFs are being processed. Try again shortly.')
  active++
  try {
    return await parseInProcess(file.buffer)
  } finally {
    active--
  }
}

// A reader crash can be retried safely here. The controller only starts the
// database transaction after extraction has returned a single complete result.
const defaultReader = new URL('./parser.js', import.meta.url)
class ReaderFailure extends Error {}

export async function parseInProcess(buffer, program = defaultReader, timeout = 45000) {
  const deadline = performance.now() + timeout
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await delay(Math.min(150 * (attempt - 1), Math.max(0, deadline - performance.now())))
    const remaining = deadline - performance.now()
    if (remaining <= 0) throw tooSlow()
    try {
      const reply = await readOnce(buffer, program, remaining, attempt)
      if (attempt > 1) console.info('LearnAI PDF reader recovered', { attempt })
      return reply
    } catch (error) {
      // Invalid, locked, scanned or oversized PDFs will not improve on retry.
      if (!(error instanceof ReaderFailure)) throw error
      console.warn('LearnAI PDF reader stopped', { attempt, reason: error.message })
      if (attempt === 3)
        throw new Problem(503, 'The PDF reader stopped after 3 attempts. Try exporting a fresh PDF or splitting it.')
    }
  }
}

function tooSlow() {
  return new Problem(422, 'PDF took too long to read. Try a smaller section.')
}

function readOnce(buffer, program, remaining, attempt) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = fork(program, [String(attempt)], {
        execArgv: ['--max-old-space-size=192'],
        // Do not inherit watch/debug flags, database credentials or API keys.
        env: Object.fromEntries(
          Object.entries(process.env).filter(([name]) =>
            /^(SystemRoot|WINDIR|PATH|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(name),
          ),
        ),
        serialization: 'advanced',
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      })
    } catch (error) {
      return reject(new ReaderFailure(error.code || error.name))
    }
    let reply, failure
    const timer = setTimeout(() => {
      failure = tooSlow()
      child.kill('SIGKILL')
    }, remaining)
    function onError(error) {
      if (failure) return
      failure = new ReaderFailure(error.code || error.name)
      if (child.pid && child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
    }
    child.on('error', onError)
    child.once('message', (message) => {
      reply = message
    })
    child.once('close', (code, signal) => {
      clearTimeout(timer)
      if (failure) return reject(failure)
      if (code !== 0 || !reply)
        return reject(new ReaderFailure(signal || 'exit ' + code))
      if (reply.error) return reject(new Problem(422, reply.error))
      if (!Array.isArray(reply.chunks) || !reply.chunks.length || !Number.isInteger(reply.pageCount) || reply.pageCount < 1)
        return reject(new ReaderFailure('invalid response'))
      resolve(reply)
    })
    try {
      child.send(buffer, (error) => {
        if (error) onError(error)
      })
    } catch (error) {
      onError(error)
    }
  })
}

export async function storeFile(session, keys, storageKey, buffer) {
  const size = 1024 * 1024
  for (let offset = 0; offset < buffer.length; offset += size) {
    await new FilePart({
      ...keys,
      storageKey,
      part: offset / size,
      bytes: buffer.subarray(offset, offset + size),
    }).save({ session })
  }
}
