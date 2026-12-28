import { createHmac, randomInt, randomBytes, timingSafeEqual } from 'node:crypto'
import { MailChallenge } from '../models/index.js'
import { env } from '../config/index.js'
import { check, Problem } from '../utils/common.js'
import { mailReady, sendMail, logMailFailure } from './account.js'

const invalid = 'Invalid or expired code. Use the newest code or request another.'
const digest = (key, salt, code) =>
  createHmac('sha256', env.JWT_SECRET).update(JSON.stringify(['email-code', key, salt, code])).digest('hex')

export async function sendCode(email, purpose) {
  check(mailReady(), 503, 'Email verification is unavailable. Please try again later.')
  const code = String(randomInt(100000000)).padStart(8, '0')
  const salt = randomBytes(16).toString('hex')
  const key = purpose + ':' + email
  const now = Date.now()
  // Unique key plus conditional upsert also serializes concurrent resends across instances.
  try {
    await MailChallenge.findOneAndUpdate(
      { key, sent: { $lte: new Date(now - 60000) } },
      { $set: { key, salt, proof: digest(key, salt, code), attempts: 0,
        sent: new Date(now), expires: new Date(now + 600000) } }, { upsert: true })
  } catch (e) {
    if (e.code === 11000) throw new Problem(429, 'Wait 60 seconds before requesting another code.')
    throw e
  }
  const action = purpose === 'register' ? 'create your LearnAI account' : 'change your LearnAI email address'
  try {
    await sendMail(email, 'Verify your LearnAI email', [
      'Use this code to ' + action + '.', code, 'It expires in 10 minutes.',
      'Do not share this code. If you did not request it, ignore this email.',
    ].join('\n\n'))
  } catch (error) {
    logMailFailure('Verification', error)
    await MailChallenge.deleteOne({ key, salt })
    throw new Problem(503, 'We could not send the code. Try again later or contact support.')
  }
}

export async function consumeCode(email, purpose, code) {
  check(typeof code === 'string' && /^\d{8}$/.test(code), 400, 'Enter the 8-digit email verification code.')
  const key = purpose + ':' + email
  const row = check(await MailChallenge.findOneAndUpdate(
    { key, attempts: { $lt: 5 }, expires: { $gt: new Date() } },
    { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean(), 400, invalid)
  check(timingSafeEqual(Buffer.from(row.proof), Buffer.from(digest(key, row.salt, code))), 400, invalid)
  // Only one caller can redeem this code. Never delete a more recent challenge.
  const result = await MailChallenge.deleteOne({ _id: row._id, salt: row.salt, expires: { $gt: new Date() } })
  check(result.deletedCount === 1, 400, invalid)
}
