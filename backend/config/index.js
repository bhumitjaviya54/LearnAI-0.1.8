import dotenv from 'dotenv'
import { z } from 'zod'
import mongoose from 'mongoose'
dotenv.config({ quiet: true })
const config = z.object({
  SERVE_WEB: z
    .enum(['0', '1'])
    .default('0')
    .transform((v) => v === '1'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MAX_PDF_MB: z.coerce.number().int().min(1).max(40).default(15),
  MONGO_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
  JWT_SECRET: z.string().min(32),
  GEMINI_MODEL: z.string().trim().regex(/^gemini-[a-z0-9][a-z0-9.-]*$/).default('gemini-3.5-flash-lite'),
  GEMINI_API_KEY: z.string().trim().default(''),
  GOOGLE_CLIENT_ID: z.string().trim().default(''),
  MAIL_PROVIDER: z.enum(['auto', 'brevo', 'resend', 'smtp']).default('auto'),
  BREVO_API_KEY: z.string().trim().default(''),
  BREVO_FROM: z.string().trim().default(''),
  RESEND_API_KEY: z.string().trim().default(''),
  RESEND_FROM: z.string().trim().default(''),
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().trim().default(''),
  CLIENT_URL: z
    .url()
    .default('http://localhost:5173')
    .transform((v) => new URL(v).origin),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
})
const parsed = config.safeParse(process.env)
if (!parsed.success)
  throw Error(
    'Check backend environment settings for ' +
      parsed.error.issues.map((i) => i.path.join('.')).join(', '),
  )
export const env = parsed.data
if (env.SERVE_WEB && env.NODE_ENV === 'development' && env.CLIENT_URL === 'http://localhost:5173') {
  env.CLIENT_URL = 'http://localhost:' + env.PORT
}
if (env.NODE_ENV === 'production' && !env.CLIENT_URL.startsWith('https://'))
  throw Error('Set CLIENT_URL to the HTTPS frontend origin.')
export async function connect() {
  await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
  const topology = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!topology.setName && topology.msg !== 'isdbgrid') throw Error('Atlas or replica set required')
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
}
