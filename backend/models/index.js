import { Schema, model } from 'mongoose'
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true })
const text = (maxlength = 256) => ({ type: String, trim: true, required: true, maxlength })
const count = { type: Number, default: 0, min: 0 }
const difficulty = { type: String, required: true, enum: ['Easy', 'Medium', 'Hard'] }
const owner = { userId: ref('User') }
const belongs = { ...owner, documentId: ref('Document') }
const quizRef = { ...belongs, quizId: ref('Quiz') }
function define(name, fields, indexes = []) {
  const s = new Schema(fields, { timestamps: true, versionKey: false })
  if (fields.userId) s.index({ userId: 1, createdAt: -1 })
  if (fields.documentId) s.index({ userId: 1, documentId: 1 })
  for (const [keys, options] of indexes) s.index(keys, options)
  return model(name, s)
}
export const User = define('User', {
  name: text(80),
  email: { ...text(254), unique: true, lowercase: true },
  password: { type: String, select: false, required() { return !this.googleSub } },
  passwordEnabled: { type: Boolean, default: true },
  googleSub: { type: String, unique: true, sparse: true },
  googlePicture: String,
  resetDigest: { type: String, select: false, unique: true, sparse: true },
  resetExpires: { type: Date, select: false },
  resetSent: { type: Date, select: false },
  profileImage: String,
  version: { ...count, select: false },
})
export const Document = define(
  'Document',
  {
    ...owner,
    title: text(),
    fileName: text(),
    storageKey: { ...text(), unique: true },
    fileSize: { type: Number, min: 1, required: true },
    chunks: {
      type: [new Schema({ page: { type: Number, min: 1 }, text: text(3500) }, { _id: false })],
      select: false,
    },
    pageCount: { type: Number, min: 1, required: true },
    summary: { type: String, select: false },
    lastOpened: { type: Date, default: Date.now },
    lastPage: { type: Number, min: 1, default: 1 },
    revision: count,
  },
  [[{ userId: 1, lastOpened: -1 }]],
)
export const FilePart = define(
  'FilePart',
  {
    ...belongs,
    storageKey: text(),
    part: { type: Number, min: 0, required: true },
    bytes: { type: Buffer, required: true },
  },
  [[{ storageKey: 1, part: 1 }, { unique: true }]],
)
export const Flashcard = define(
  'Flashcard',
  {
    ...belongs,
    setId: text(),
    topic: text(),
    difficulty,
    question: text(1200),
    answer: text(3000),
    isFavorite: { type: Boolean, default: false },
    isLearned: { type: Boolean, default: false },
    reviewCount: count,
  },
  [[{ userId: 1, setId: 1 }]],
)
const question = new Schema(
  {
    question: text(1200),
    options: { type: [text(600)], validate: (a) => a.length === 4 },
    correctIndex: { type: Number, required: true, min: 0, max: 3 },
    explanation: text(3000),
    difficulty,
  },
  { _id: false },
)
export const Quiz = define('Quiz', {
  ...belongs,
  title: text(300),
  difficulty,
  requestedQuestions: { type: Number, enum: [5, 10, 15, 20] },
  totalQuestions: { type: Number, required: true, min: 1, max: 20, validate: Number.isInteger },
  questions: {
    type: [question], select: false, required: true,
    validate(items) {
      return items.length === this.totalQuestions &&
        (!this.requestedQuestions || this.totalQuestions <= this.requestedQuestions)
    },
  },
  revision: count,
})
export const QuizRun = define('QuizRun', {
  ...quizRef,
  seconds: count,
  expiresAt: { type: Date, required: true, expires: 0 },
})
export const QuizAttempt = define(
  'QuizAttempt',
  {
    ...quizRef,
    selectedAnswers: [{ type: Number, min: 0, max: 3 }],
    score: count,
    percentage: { ...count, max: 100 },
    timeTaken: count,
    totalQuestions: count,
    completedAt: { type: Date, default: Date.now },
  },
  [[{ userId: 1, quizId: 1, completedAt: -1 }]],
)
// One turn per record keeps long conversations below the BSON document limit.
export const ChatHistory = define(
  'ChatHistory',
  {
    ...belongs,
    // Keep the context of each provider separate.
    provider: { type: String, default: 'gemini', immutable: true, select: false },
    messages: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: text(50000),
        timestamp: { type: Date, default: Date.now },
        pages: [Number],
      },
    ],
  },
  [[{ userId: 1, documentId: 1, createdAt: -1 }]],
)
export const Note = define('Note', {
  ...belongs,
  kind: { type: String, enum: ['summary', 'concept'], required: true },
  title: text(),
  content: text(50000),
  saved: { type: Boolean, default: false },
})
export const Activity = define('Activity', {
  ...belongs,
  kind: {
    type: String,
    enum: ['upload', 'cards', 'review', 'quiz', 'score', 'chat', 'summary', 'concept'],
    required: true,
  },
  title: text(500),
  detail: text(500),
  quizId: { type: Schema.Types.ObjectId, ref: 'Quiz' },
})

// Pending verifications are separate from accounts. Only challenges have a TTL.
export const MailChallenge = define('MailChallenge', {
  key: { type: String, required: true, unique: true },
  salt: String, proof: String, attempts: count, sent: Date, expires: Date,
}, [[{ expires: 1 }, { expireAfterSeconds: 0 }]])
