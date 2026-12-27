import { Activity, Document, Flashcard, Quiz, QuizAttempt } from '../models/index.js'
export async function overview(req, res) {
  const keys = { userId: req.user._id }
  const [documents, cards, learned, quizzes, scores, recent, last] = await Promise.all([
    Document.countDocuments(keys),
    Flashcard.countDocuments(keys),
    Flashcard.countDocuments({ ...keys, isLearned: true }),
    Quiz.countDocuments(keys),
    QuizAttempt.aggregate([
      { $match: keys },
      { $group: { _id: null, average: { $avg: '$percentage' }, attempts: { $sum: 1 } } },
    ]),
    Document.find(keys).select('title fileSize createdAt pageCount').sort('-createdAt').limit(4),
    Document.findOne(keys).select('title lastPage pageCount').sort('-lastOpened'),
  ])
  res.json({
    documents,
    cards,
    learned,
    quizzes,
    average: Math.round(scores[0]?.average || 0),
    attempts: scores[0]?.attempts || 0,
    recent,
    last,
  })
}
export async function activity(req, res) {
  res.json(await Activity.find({ userId: req.user._id }).sort('-createdAt').limit(6))
}
export async function analytics(req, res) {
  const userId = req.user._id
  const tz = Number(req.query.offset) || 0
  const shift = Math.min(840, Math.max(-840, Math.round(tz))) * 60000
  const day = 86400000
  const start = Math.floor((Date.now() - shift) / day) * day - 6 * day + shift
  const [totals, scores] = await Promise.all([
    Activity.aggregate([
      { $match: { userId, createdAt: { $gte: new Date(start) } } },
      {
        $group: {
          _id: { $floor: { $divide: [{ $subtract: ['$createdAt', new Date(start)] }, day] } },
          count: { $sum: 1 },
        },
      },
    ]),
    QuizAttempt.find({ userId }).sort('-completedAt').limit(10).select('percentage completedAt'),
  ])
  const weekly = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(start + i * day),
    count: totals.find((t) => t._id === i)?.count || 0,
  }))
  res.json({ weekly, scores: scores.reverse() })
}
