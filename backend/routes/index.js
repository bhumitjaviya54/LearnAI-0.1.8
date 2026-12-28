import { Router } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { env } from '../config/index.js'
import { protect } from '../middleware/auth.js'
import * as auth from '../controllers/auth.js'
import * as docs from '../controllers/documents.js'
import * as ai from '../controllers/ai.js'
import * as cards from '../controllers/flashcards.js'
import * as quiz from '../controllers/quizzes.js'
import * as dashboard from '../controllers/dashboard.js'
export const api = Router()
const upload = (field, mb) =>
  multer({
    storage: multer.memoryStorage(),
    defParamCharset: 'utf8',
    limits: { files: 1, fields: 4, fileSize: mb * 1024 * 1024, fieldSize: 2048 },
  }).single(field)
export const limit = (limit, perUser = false) =>
  rateLimit({
    limit,
    windowMs: 60000,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Too many requests. Please wait a minute.' },
    ...(perUser ? { keyGenerator: (req) => req.user.id } : {}),
  })
const sign = limit(15)
const generate = limit(10, true)
api.post('/auth/registration-code', limit(5), auth.registrationCode)
api.post('/auth/register', sign, auth.register)
api.post('/auth/login', sign, auth.login)
api.get('/auth/google/config', limit(60), auth.googleConfig)
api.post('/auth/google/preview', limit(15), auth.googlePreview)
api.post('/auth/google', limit(15), auth.googleLogin)
api.post('/auth/forgot-password', limit(6), auth.forgotPassword)
api.post('/auth/reset-password', limit(10), auth.resetPassword)
api.use(protect)
api.post('/auth/change-email-code', limit(5, true), auth.changeEmailCode)
api.post('/auth/logout', auth.logout)
api.get('/auth/profile', auth.profile)
api.put('/auth/profile', limit(8, true), upload('profileImage', 3), auth.updateProfile)
api.put('/auth/change-password', sign, auth.changePassword)
api.post('/documents/upload', limit(6, true), upload('file', env.MAX_PDF_MB), docs.upload)
api.get('/documents', docs.list)
api.get('/documents/:id', docs.details)
api.patch('/documents/:id/progress', docs.progress)
api.get('/documents/:id/file', docs.download)
api.delete('/documents/:id', docs.remove)
api.post('/ai/chat', generate, ai.chat)
api.post('/ai/summary', generate, ai.makeNote('summary'))
api.post('/ai/explain-concept', generate, ai.makeNote('concept'))
api.post('/ai/generate-flashcards', generate, ai.generate(false))
api.post('/ai/generate-quiz', generate, ai.generate(true))
api.get('/ai/chat-history/:documentId', ai.history)
api.delete('/ai/chat-history/:documentId', ai.clearChat)
api.get('/ai/notes/:documentId', ai.notes)
api.patch('/ai/notes/:id', ai.saveNote)
api.get('/flashcards', cards.list)
api.get('/flashcards/document/:documentId', cards.list)
api.patch('/flashcards/:id/favorite', cards.favorite)
api.patch('/flashcards/:id/review', cards.review)
api.delete('/flashcards/:id', cards.remove)
api.get('/quizzes', quiz.list)
api.get('/quizzes/:id', quiz.details)
api.post('/quizzes/:id/start', quiz.start)
api.post('/quizzes/:id/submit', quiz.submit)
api.get('/quizzes/:id/results', quiz.results)
api.delete('/quizzes/:id', quiz.remove)
api.get('/dashboard/overview', dashboard.overview)
api.get('/dashboard/activity', dashboard.activity)
api.get('/dashboard/analytics', dashboard.analytics)
