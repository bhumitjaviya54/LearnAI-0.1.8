import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { z } from 'zod'
import {
  Document,
  FilePart,
  Quiz,
  QuizRun,
  Flashcard,
  QuizAttempt,
  ChatHistory,
  Activity,
  Note,
} from '../models/index.js'
import { tx, check, log, owned, scope } from '../utils/common.js'
import { extract, storeFile } from '../services/files.js'
import { env } from '../config/index.js'
const meta = 'title fileName fileSize pageCount lastOpened lastPage createdAt'
export async function upload(req, res) {
  const { file } = req
  const parsed = await extract(file)
  const fileName = file.originalname.replace(/[\u0000-\u001f\\/]/g, '').slice(-250)
  const data = {
    userId: req.user._id,
    fileName,
    title: fileName.slice(0, -4).trim() || 'Untitled',
    fileSize: file.size,
    storageKey: randomUUID(),
    ...parsed,
  }
  const doc = await tx(async (session) => {
    const d = await new Document(data).save({ session })
    const keys = scope(req, d.id)
    await storeFile(session, keys, d.storageKey, file.buffer)
    await log(keys, session, 'upload', 'Uploaded a document', data.title)
    return d
  })
  res.status(201).json(await Document.findById(doc.id).select(meta))
}
export async function listDocs(userId) {
  const counts = (Model) =>
    Model.aggregate([{ $match: { userId } }, { $group: { _id: '$documentId', n: { $sum: 1 } } }])
  const [docs, c, q] = await Promise.all([
    Document.find({ userId }).select(meta).sort('-createdAt').lean(),
    counts(Flashcard),
    counts(Quiz),
  ])
  const map = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]))
  const cards = map(c),
    quizzes = map(q)
  return docs.map((d) => ({ ...d, cardCount: cards[d._id] || 0, quizCount: quizzes[d._id] || 0 }))
}
export async function list(req, res) {
  res.json({ items: await listDocs(req.user._id), maxMB: env.MAX_PDF_MB })
}
export async function details(req, res) {
  res.json(check(await Document.findOne(owned(req)).select(meta)))
}
export async function progress(req, res) {
  const { page } = z.object({ page: z.int().positive().optional() }).parse(req.body)
  const filter = owned(req)
  if (page) filter.pageCount = { $gte: page }
  check(
    await Document.findOneAndUpdate(filter, {
      lastOpened: new Date(),
      ...(page ? { lastPage: page } : {}),
    }),
  )
  res.sendStatus(204)
}
export async function download(req, res) {
  const doc = check(await Document.findOne(owned(req)))
  res.attachment(doc.fileName).type('application/pdf').set('Content-Length', String(doc.fileSize))
  const cursor = FilePart.find({ ...scope(req, doc.id), storageKey: doc.storageKey })
    .sort({ part: 1 })
    .cursor()
  let sent = 0
  for await (const part of cursor) {
    if (res.destroyed) return
    sent += part.bytes.length
    if (!res.write(part.bytes)) await once(res, 'drain', { signal: AbortSignal.timeout(30000) })
  }
  if (sent !== doc.fileSize) return res.destroy()
  res.end()
}
export async function remove(req, res) {
  await tx(async (session) => {
    const doc = check(await Document.findOneAndDelete(owned(req), { session }))
    for (const Model of [FilePart, Flashcard, QuizRun, QuizAttempt, Quiz, ChatHistory, Activity, Note])
      await Model.deleteMany(scope(req, doc.id), { session })
  })
  res.sendStatus(204)
}
