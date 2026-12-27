import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
dotenv.config({ quiet: true })
if (!process.env.GEMINI_API_KEY?.trim()) {
  console.error('Add GEMINI_API_KEY to backend/.env and run npm run check:gemini again.')
  process.exit(1)
}
// This command only checks the Gemini connection. It never connects to MongoDB.
process.env.MONGO_URI = 'mongodb://localhost/check'
process.env.JWT_SECRET = randomBytes(32).toString('hex')
try {
  const { answer } = await import('../services/gemini.js')
  const { env } = await import('../config/index.js')
  const result = await answer([{ page: 1, text: 'Chlorophyll is the green pigment in plants.' }],
    'What is the name of the green pigment in plants?', [])
  if (!result.pages.includes(1) || !/chlorophyll/i.test(result.content))
    throw Error('Unexpected result')
  console.log('Gemini connection and page citation passed with ' + env.GEMINI_MODEL + '.')
} catch (error) {
  console.error(error.status ? error.message : 'Gemini check failed. Check your backend settings and try again.')
  process.exitCode = 1
}
