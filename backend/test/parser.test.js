import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { parseInProcess } from '../services/files.js'
import { pdf } from './fixtures.js'

test('reader exits, timeouts and invalid files do not stop later uploads', async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'learnai parser '))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const reader = join(tmp, 'simulate.cjs')
  const bytes = await pdf()
  await writeFile(reader, "process.once('message', () => process.exit(7))")
  await assert.rejects(parseInProcess(bytes, reader), { status: 503, message: /3 attempts/ })
  await writeFile(reader, "process.on('message', () => setInterval(() => {}, 5000))")
  await assert.rejects(parseInProcess(bytes, reader, 500), { status: 422, message: /too long/ })
  await assert.rejects(parseInProcess(Buffer.from('%PDF-1.4\n%%EOF')), { status: 422 })
  const parsed = await parseInProcess(bytes)
  assert.equal(parsed.pageCount, 2)
  assert.match(parsed.chunks[1].text, /Chlorophyll/)
})

test('page batches retain correct page numbers and do not duplicate text', async () => {
  const doc = await PDFDocument.create()
  for (let n = 1; n <= 33; ++n) doc.addPage().drawText('Page content for lesson ' + n)
  const result = await parseInProcess(Buffer.from(await doc.save()))
  assert.equal(result.pageCount, 33)
  assert.equal(result.chunks.length, 33)
  result.chunks.forEach((entry, i) => {
    assert.equal(entry.page, i + 1)
    assert.ok(entry.text.includes('lesson ' + (i + 1)))
  })
})

test('one upload recovers from two reader exits and returns the same content', async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'learnai retry '))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const reader = join(tmp, 'retry.mjs')
  const counts = join(tmp, 'attempts')
  const parser = new URL('../services/parser.js', import.meta.url)
  await writeFile(reader, `
    import { appendFileSync } from 'node:fs'
    import ${JSON.stringify(parser.href)}
    appendFileSync(${JSON.stringify(counts)}, process.argv[2])
    if (Number(process.argv[2]) < 3) process.exit(7)
  `)
  const bytes = await pdf()
  const expected = await parseInProcess(bytes)
  const recovered = await parseInProcess(bytes, reader)
  assert.deepEqual(recovered, expected)
  assert.equal(await readFile(counts, 'utf8'), '123')
})

test('a content error is final and is not retried', async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'learnai rejected '))
  t.after(() => rm(tmp, { recursive: true, force: true }))
  const reader = join(tmp, 'reject.mjs')
  const counts = join(tmp, 'attempts')
  await writeFile(reader, `
    import { appendFileSync } from 'node:fs'
    appendFileSync(${JSON.stringify(counts)}, process.argv[2])
    process.once('message', () => process.send({error:'Locked PDF'}, () => process.exit(0)))
  `)
  await assert.rejects(parseInProcess(await pdf(), reader), { status: 422, message: 'Locked PDF' })
  assert.equal(await readFile(counts, 'utf8'), '1')
})
