import { OAuth2Client } from 'google-auth-library'
import { z } from 'zod'
import nodemailer from 'nodemailer'
import { env } from '../config/index.js'
import { check, Problem } from '../utils/common.js'

export const googleClient = new OAuth2Client()
export async function verifiedIdentity(credential, nonce) {
  const invalid = 'Google sign-in expired or could not be verified. Please try again.'
  check(nonce && env.GOOGLE_CLIENT_ID, 401, invalid)
  let claims
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential, audience: env.GOOGLE_CLIENT_ID,
    })
    claims = ticket.getPayload()
  } catch {
    throw new Problem(401, invalid)
  }
  check(claims?.sub && claims.nonce === nonce && claims.email_verified === true &&
    typeof claims.email === 'string', 401, invalid)
  let picture
  if (typeof claims.picture === 'string' && claims.picture.length < 2048 && URL.canParse(claims.picture)) {
    const u = new URL(claims.picture)
    if (u.protocol === 'https:' && /^lh[0-9]+\.googleusercontent\.com$/.test(u.hostname)
        && !u.port && !u.username && !u.password) picture = u.href
  }
  return { sub: claims.sub, email: claims.email, name: claims.name, picture }
}

export const mailProvider = () => env.MAIL_PROVIDER === 'auto'
  ? (env.RESEND_API_KEY || env.RESEND_FROM ? 'resend' : 'smtp')
  : env.MAIL_PROVIDER

export function mailReady() {
  if (mailProvider() === 'brevo') {
    return Boolean(env.BREVO_API_KEY && !/\s/.test(env.BREVO_API_KEY) &&
      z.email().safeParse(env.BREVO_FROM).success)
  }
  if (mailProvider() === 'resend') {
    return Boolean(env.RESEND_API_KEY && !/\s/.test(env.RESEND_API_KEY) &&
      z.email().safeParse(env.RESEND_FROM).success &&
      !(env.NODE_ENV === 'production' && /@resend\.dev$/i.test(env.RESEND_FROM)))
  }
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM)
}

export class MailError extends Error {}

export function transport() {
  return nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
    requireTLS: true, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    disableFileAccess: true, disableUrlAccess: true,
  })
}
async function sendBrevo(to, subject, text) {
  let response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'LearnAI', email: env.BREVO_FROM },
        to: [{ email: to }], subject, textContent: text,
      }),
    })
  } catch {
    throw new MailError('Brevo network error or timeout.')
  }
  // Never log the response body. Provider errors can contain private addresses.
  const receipt = await response.json().catch(() => null)
  if (response.status === 429) throw new MailError('Check Brevo sending limits.')
  if ([401, 403].includes(response.status))
    throw new MailError('Check the Brevo API key, transactional email permissions and authorized IPs.')
  if (response.status !== 201 || typeof receipt?.messageId !== 'string' || !receipt.messageId.trim())
    throw new MailError('Brevo did not confirm acceptance. Check sender verification and transactional logs.')
}

async function sendResend(to, subject, text) {
  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'LearnAI <' + env.RESEND_FROM + '>', to: [to], subject, text }),
    })
  } catch {
    throw new MailError('Resend network error or timeout.')
  }
  const receipt = await response.json().catch(() => null)
  if (response.status === 429) throw new MailError('Check Resend usage limits.')
  if ([401, 403].includes(response.status))
    throw new MailError('Check the Resend key permissions and verified sender domain.')
  if (!response.ok || typeof receipt?.id !== 'string' || !receipt.id.trim())
    throw new MailError('Resend did not confirm acceptance. Check the Resend dashboard.')
}

export async function resetMail(to, token) {
  if (!mailReady()) throw new MailError('Check mail configuration.')
  const link = env.CLIENT_URL + '/reset-password#' + token
  const subject = 'Choose a new LearnAI password'
  const text = [
    'Use this link to set a new LearnAI password.', link,
    'This link works once and expires in 15 minutes.',
    'If you did not request this email, you can ignore it. Your password will stay the same.',
  ].join('\n\n')
  if (mailProvider() === 'brevo') return sendBrevo(to, subject, text)
  if (mailProvider() === 'resend') return sendResend(to, subject, text)
  const result = await transport().sendMail({ from: env.SMTP_FROM, to, subject, text })
  if (!result.accepted?.length) throw new MailError('SMTP delivery rejected.')
}
