// Explicit diagnostic only. No public route, user lookup, credentials or recovery link.
import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
dotenv.config({ quiet: true })
process.env.MONGO_URI = 'mongodb://localhost/check'
process.env.JWT_SECRET = randomBytes(32).toString('hex')
const { mailReady, mailProvider, sendMail, logMailFailure } = await import('../services/account.js')
const { env } = await import('../config/index.js')
if (mailProvider() !== 'brevo' || !mailReady()) {
  console.error('Set MAIL_PROVIDER=brevo, BREVO_API_KEY and a verified BREVO_FROM email.')
  process.exitCode = 1
} else {
  try {
    await sendMail(env.BREVO_FROM, 'LearnAI email delivery check',
      'Your LearnAI server sent this test at ' + new Date().toISOString() + '. No account was changed.')
    console.log('Check the BREVO_FROM mailbox and Brevo transactional logs for this test.')
  } catch (error) {
    logMailFailure('Test', error)
    process.exitCode = 1
  }
}
