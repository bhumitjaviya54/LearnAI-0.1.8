import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ChatHistory, Document, Flashcard, Note, Quiz } from '../models/index.js'
import { owned, scope, tx, check, lockDoc, log, id } from '../utils/common.js'
import * as gemini from '../services/gemini.js'
const base = z.object({
  documentId: id,
  provider: z.literal('gemini').optional(),
  model: z.never().optional(),
})
const options = base.extend({
  topic: z.string().trim().max(120).default(''),
  count: z.int().min(1).max(30),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
})
async function source(req) {
  const { documentId } = base.parse(req.body)
  const keys = scope(req, documentId)
  const doc = check(
    await Document.findOne({ _id: documentId, userId: keys.userId }).select('+chunks').lean(),
  )
  return { keys, doc }
}
export async function chat(req, res) {
  const { question } = base.extend({ question: z.string().trim().min(1).max(2000) }).parse(req.body)
  const { doc, keys } = await source(req)
  const timestamp = new Date()
  // Display all existing history, but only include turns from this provider in new prompts.
  const provider = 'gemini'
  const turns = await ChatHistory.find({ ...keys, provider }).sort('-createdAt').limit(5).lean()
  const history = turns.reverse().flatMap((t) =>
    t.messages.map((m) => ({ role: m.role, content: m.content.slice(0, 3000) })),
  )
  const reply = await gemini.answer(doc.chunks, question, history)
  res.set('X-LearnAI-Provider', provider)
  const turn = await tx(async (session) => {
    await lockDoc(keys, session)
    const turn = await new ChatHistory({
      ...keys,
      provider,
      messages: [
        { role: 'user', content: question, timestamp },
        { role: 'assistant', ...reply },
      ],
    }).save({ session })
    await log(keys, session, 'chat', 'Asked LearnAI', doc.title)
    return turn
  })
  res.json(turn.messages)
}
export async function history(req, res) {
  const keys = scope(req, req.params.documentId)
  const turns = await ChatHistory.find(keys)
    .select('messages._id messages.role messages.content messages.timestamp messages.pages')
    .sort('createdAt')
    .lean()
  res.json(turns.flatMap((t) => t.messages))
}
export async function clearChat(req, res) {
  await ChatHistory.deleteMany(scope(req, req.params.documentId))
  res.sendStatus(204)
}
export const makeNote = (kind) => async (req, res) => {
  const summary = kind === 'summary'
  const { doc, keys } = await source(req)
  const title = summary
    ? z.enum(['Short', 'Detailed', 'Exam revision']).parse(req.body.style)
    : z.string().trim().min(1).max(200).parse(req.body.topic)
  const content = await (summary ? gemini.summary : gemini.explain)(doc.chunks, title)
  res.set('X-LearnAI-Provider', 'gemini')
  const note = await tx(async (session) => {
    await lockDoc(keys, session)
    if (summary)
      await Document.updateOne({ _id: doc._id, userId: keys.userId }, { summary: content }, { session })
    await log(keys, session, kind, summary ? 'Created a summary' : 'Explored a concept', doc.title)
    return new Note({ ...keys, kind, title, content }).save({ session })
  })
  res.status(201).json(note)
}
export async function notes(req, res) {
  res.json(
    await Note.find(scope(req, req.params.documentId)).select('-provider').sort('-saved -createdAt'),
  )
}
export async function saveNote(req, res) {
  const saved = z.boolean().parse(req.body?.saved)
  res.json(
    check(
      await Note.findOneAndUpdate(owned(req), { saved }, { returnDocument: 'after' }).select(
        '-provider',
      ),
    ),
  )
}
export const generate = (quiz) => async (req, res) => {
  const settings = options.parse(req.body)
  const { topic, count, difficulty } = settings
  if (quiz) check([5, 10, 15, 20].includes(count), 400, 'Choose 5, 10, 15 or 20 questions.')
  const { doc, keys } = await source(req)
  const items = await gemini.materials(doc.chunks, settings, quiz)
  res.set('X-LearnAI-Provider', 'gemini')
  const result = await tx(async (session) => {
    await lockDoc(keys, session)
    if (quiz) {
      const title = topic || doc.title
      const q = await new Quiz({
        ...keys,
        difficulty,
        title,
        requestedQuestions: count, totalQuestions: items.length,
        questions: items,
      }).save({ session })
      await log(keys, session, 'quiz', 'Created a quiz', title, q._id)
      return { _id: q.id, title, requestedQuestions: count, totalQuestions: items.length, difficulty }
    }
    const setId = randomUUID()
    await Flashcard.insertMany(
      items.map((i) => ({ ...keys, ...i, topic: topic || doc.title, setId })),
      { session },
    )
    await log(keys, session, 'cards', 'Generated ' + count + ' flashcards', doc.title)
    return { setId, count }
  })
  res.status(201).json(result)
}
