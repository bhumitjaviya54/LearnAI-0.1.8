import { z } from 'zod'
import { Quiz, QuizAttempt, QuizRun, Activity } from '../models/index.js'
import { tx, log, check, owned, scope, id, lockDoc } from '../utils/common.js'
const filter = (req) => ({ userId: req.user._id, quizId: id.parse(req.params.id) })
export async function list(req, res) {
  const keys = req.query.documentId ? scope(req, req.query.documentId) : { userId: req.user._id }
  const [quizzes, attempts] = await Promise.all([
    Quiz.find(keys).select('-provider').sort('-createdAt').lean(),
    QuizAttempt.find(keys).select('-selectedAnswers').sort('-completedAt').lean(),
  ])
  res.json(quizzes.map((q) => ({ ...q, attempts: attempts.filter((a) => a.quizId.equals(q._id)) })))
}
export async function details(req, res) {
  const quiz = check(await Quiz.findOne(owned(req)).select('+questions -provider').lean())
  res.json({
    ...quiz,
    questions: quiz.questions.map(({ question, options, difficulty }) => ({
      question,
      options,
      difficulty,
    })),
  })
}
async function lockQuiz(req, session) {
  const q = check(
    await Quiz.findOneAndUpdate(owned(req), { $inc: { revision: 1 } }, { session }).select('+questions'),
  )
  const keys = scope(req, String(q.documentId))
  await lockDoc(keys, session)
  return { q, keys }
}
export async function start(req, res) {
  const timed = z.boolean().default(false).parse(req.body?.timed)
  const run = await tx(async (session) => {
    const { keys, q } = await lockQuiz(req, session)
    return new QuizRun({
      ...keys,
      quizId: q.id,
      seconds: timed ? q.totalQuestions * 60 : 0,
      expiresAt: new Date(Date.now() + 86400000),
    }).save({ session })
  })
  res.status(201).json({ runId: run.id, seconds: run.seconds, startedAt: run.createdAt })
}
export function grade(questions, answers) {
  const score = questions.filter((q, i) => q.correctIndex === answers[i]).length
  return {
    score,
    percentage: Math.round((100 * score) / questions.length),
    totalQuestions: questions.length,
  }
}
function result(q, attempt) {
  return { ...attempt.toObject(), title: q.title, questions: q.questions }
}
export async function submit(req, res) {
  const { runId, selectedAnswers } = z
    .object({ runId: id, selectedAnswers: z.array(z.int().min(0).max(3).nullable()).max(20) })
    .parse(req.body)
  const received = Date.now()
  const data = await tx(async (session) => {
    const { q, keys } = await lockQuiz(req, session)
    check(
      selectedAnswers.length === q.totalQuestions,
      400,
      'Send one selection or null for each question.',
    )
    const run = check(
      await QuizRun.findOneAndDelete({ ...filter(req), _id: runId }, { session }),
      409,
      'This session expired or was already submitted.',
    )
    const elapsed = Math.max(0, Math.floor((received - run.createdAt.getTime()) / 1000))
    check(
      run.expiresAt > new Date(received) && (!run.seconds || elapsed <= run.seconds + 12),
      409,
      'Time expired. Start a new attempt.',
    )
    const stats = grade(q.questions, selectedAnswers)
    const attempt = await new QuizAttempt({
      ...keys,
      quizId: q.id,
      selectedAnswers,
      ...stats,
      timeTaken: run.seconds ? Math.min(run.seconds, elapsed) : elapsed,
    }).save({ session })
    await log(keys, session, 'score', 'Completed a quiz · ' + stats.percentage + '%', q.title, q._id)
    return result(q, attempt)
  })
  res.status(201).json(data)
}
export async function results(req, res) {
  const data = await QuizAttempt.find(filter(req)).sort('-completedAt')
  if (!req.query.attempt) return res.json(data)
  const a = check(data.find((row) => row.id === req.query.attempt))
  const q = check(await Quiz.findOne(owned(req)).select('+questions'))
  res.json(result(q, a))
}
export async function remove(req, res) {
  await tx(async (session) => {
    check(await Quiz.findOneAndDelete(owned(req), { session }))
    for (const Model of [QuizAttempt, QuizRun, Activity])
      await Model.deleteMany(filter(req), { session })
  })
  res.sendStatus(204)
}
