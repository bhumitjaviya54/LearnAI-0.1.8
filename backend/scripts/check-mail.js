import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
dotenv.config({ quiet: true })
process.env.MONGO_URI = 'mongodb://localhost/check'
process.env.JWT_SECRET = randomBytes(32).toString('hex')
const { mailReady, mailProvider, transport } = await import('../services/account.js')
if (mailProvider() === 'brevo') {
  if (!mailReady()) {
    console.error('Check BREVO_API_KEY and BREVO_FROM. Use a Brevo API key and a plain verified sender address.')
    process.exitCode = 1
  } else {
    console.log('Brevo settings are present. This offline check cannot verify the key or sender. No email was sent.')
  }
} else if (mailProvider() === 'resend') {
  if (!mailReady()) {
    console.error('Check RESEND_API_KEY and RESEND_FROM. Production requires a plain email address on a verified sending domain.')
    process.exitCode = 1
  } else {
    console.log('Resend settings are present. This offline check cannot verify the key or domain. No email was sent.')
  }
} else if (!mailReady()) {
  console.error('Fill in SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in backend/.env.')
  process.exitCode = 1
} else {
  try {
    await transport().verify()
    console.log('SMTP connection and login passed. No email was sent.')
  } catch {
    console.error('SMTP login failed. Check host, port, credentials and network access.')
    process.exitCode = 1
  }
}
