import express from 'express'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import { env } from './config/index.js'
import { api, limit } from './routes/index.js'
import { errors } from './middleware/errors.js'
const app = express()
app.set('trust proxy', env.TRUST_PROXY)
app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginResourcePolicy: { policy: 'same-site' },
    contentSecurityPolicy: {
      directives: {
        'font-src': ["'self'", 'data:', 'blob:'],
        'worker-src': ["'self'", 'blob:'],
        'script-src': ["'self'", "'wasm-unsafe-eval'", 'https://accounts.google.com/gsi/client'],
        'frame-src': ["'self'", 'https://accounts.google.com/gsi/'],
        'connect-src': ["'self'", 'https://accounts.google.com/gsi/'],
        'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        'upgrade-insecure-requests': env.NODE_ENV === 'production' ? [] : null,
      },
    },
  }),
)
app.get('/health', (_, res) => res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503))
app.use(
  '/api',
  (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    if (req.headers.origin && req.headers.origin !== env.CLIENT_URL)
      return res.status(403).json({ message: 'Origin not allowed.' })
    next()
  },
  cors({ origin: env.CLIENT_URL, credentials: true, exposedHeaders: ['X-LearnAI-Provider'] }),
  limit(240),
  (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-LearnAI') !== '1')
      return res.status(403).json({ message: 'Missing request header.' })
    next()
  },
  express.json({ limit: '48kb' }),
  cookieParser(),
  api,
)
if (env.SERVE_WEB) {
  const dist = fileURLToPath(new URL('../frontend/dist/', import.meta.url))
  app.use('/api', (_req, res) => res.status(404).json({ message: 'Route not found.' }))
  app.use(express.static(dist, {
    setHeaders(res, path) {
      if (path.endsWith('.html')) res.set('Cache-Control', 'no-store')
    },
  }))
  app.get('/{*path}', (req, res, next) => {
    if (!req.accepts('html')) return next()
    res.set('Cache-Control', 'no-store').sendFile(dist + 'index.html')
  })
}
app.use((req, res) => res.status(404).json({ message: 'Route not found.' }))
app.use(errors)
export default app
