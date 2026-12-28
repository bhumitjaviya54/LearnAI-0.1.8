import pkg from './package.json' with { type: 'json' }
import app from './app.js'
import { connect, env } from './config/index.js'
import mongoose from 'mongoose'
import { mailReady, mailProvider } from './services/account.js'
try {
  await connect()
} catch (e) {
  console.error(
    'MongoDB startup failed. Check Atlas database user, connection string, IP access list and replica set.',
    e.name,
    e.code || '',
  )
  process.exit(1)
}
if (!env.GEMINI_API_KEY)
  console.warn('GEMINI_API_KEY is missing. AI requests will return a configuration message.')
const server = app.listen(env.PORT, '0.0.0.0', (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE'
      ? 'Port ' + env.PORT + ' is already in use. Stop the previous server with Ctrl+C and run npm start again.'
      : 'LearnAI failed to start. ' + error.code)
    process.exit(1)
  }
  console.log('LearnAI v' + pkg.version + (env.SERVE_WEB ? ' running at ' + env.CLIENT_URL : ' API listening on port ' + env.PORT))
  console.log('Account email (verification, reset and alerts):', mailProvider(), mailReady() ? 'configured' : 'unavailable, check sender and credentials')
  console.log('Google sign-in configuration: ' + (env.GOOGLE_CLIENT_ID ? 'client ID set' : 'missing GOOGLE_CLIENT_ID in backend/.env'))
})
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () =>
    server.close(async () => {
      await mongoose.disconnect()
    }),
  )
