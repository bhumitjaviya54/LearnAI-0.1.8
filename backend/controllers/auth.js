import { createHash, randomBytes } from 'node:crypto'
import { verifiedIdentity, resetMail, mailReady, logMailFailure, passwordNotice } from '../services/account.js'
import { sendCode, consumeCode } from '../services/verification.js'
import { env } from '../config/index.js'
import { z } from 'zod'
import sharp from 'sharp'
import bcrypt from 'bcryptjs'
import { session, clear } from '../middleware/auth.js'
import { User } from '../models/index.js'
import { Problem, check } from '../utils/common.js'
const info = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(254).email(),
})
const password = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .refine((v) => !bcrypt.truncates(v), 'Use at most 72 bytes for your password.')
const creds = info.pick({ email: true }).extend({ password })
const publicUser = ({ _id, name, email, profileImage, createdAt, googleSub, googlePicture, passwordEnabled }) => ({
  _id,
  name,
  email,
  profileImage: profileImage || googlePicture,
  googleLinked: Boolean(googleSub),
  hasPassword: passwordEnabled !== false,
  createdAt,
  aiReady: Boolean(env.GEMINI_API_KEY),
  aiModel: env.GEMINI_MODEL,
})
const googleCredential = z.string().min(1).max(12000)
async function googleIdentity(req, credential) {
  check(env.GOOGLE_CLIENT_ID, 503, 'Google sign-in is not configured.')
  const identity = await verifiedIdentity(credential, req.cookies[challenge])
  return {
    email: info.shape.email.parse(identity.email),
    googleSub: z.string().min(1).max(255).parse(identity.sub),
    picture: identity.picture ? { googlePicture: identity.picture } : {},
    name: String(identity.name || '').trim().slice(0, 80),
  }
}

// A Google selection on the registration page only prefills the form.
// No user or session exists until the password and registration are submitted.
export async function googlePreview(req, res) {
  const { credential } = z.object({ credential: googleCredential }).strict().parse(req.body)
  const { email, googleSub, name } = await googleIdentity(req, credential)
  check(!(await User.exists({ $or: [{ email }, { googleSub }] })), 409,
    'This account is already registered. Please sign in.')
  res.json({ email, name: name.length >= 2 ? name : '' })
}

export async function registrationCode(req, res) {
  const { email } = info.pick({ email: true }).parse(req.body)
  await sendCode(email, 'register')
  res.sendStatus(204)
}

export async function changeEmailCode(req, res) {
  const { email } = info.pick({ email: true }).parse(req.body)
  check(!req.user.googleSub && email !== req.user.email, 400, 'Choose a different, editable email.')
  await sendCode(email, 'change-' + req.user.id)
  res.sendStatus(204)
}

export async function register(req, res) {
  const data = info.extend({
    password, confirmPassword: password, credential: googleCredential.optional(),
  }).parse(req.body)
  check(data.password === data.confirmPassword, 400, 'Passwords do not match.')
  const googleFields = {}
  if (data.credential) {
    const identity = await googleIdentity(req, data.credential)
    check(identity.email === data.email, 400, 'Use the email verified by Google.')
    check(!(await User.exists({ googleSub: identity.googleSub })), 409,
      'This Google account is already registered. Please sign in.')
    Object.assign(googleFields, { googleSub: identity.googleSub }, identity.picture)
  } else {
    await consumeCode(data.email, 'register', req.body.emailCode)
  }
  check(!(await User.exists({ email: data.email })), 409, 'You are already registered')
  const user = await User.create({
    name: data.name,
    email: data.email,
    password: await bcrypt.hash(data.password, 12),
    ...googleFields,
  })
  if (data.credential) res.clearCookie(challenge, options)
  session(res, user)
  res.status(201).json(publicUser(user))
}
export async function login(req, res) {
  const data = creds.parse(req.body)
  const user = await User.findOne({ email: data.email }).select('+password +version')
  check(
    user?.password && (await bcrypt.compare(data.password, user.password)),
    401,
    'Incorrect email or password.',
  )
  session(res, user)
  res.json(publicUser(user))
}
export function profile(req, res) {
  res.json(publicUser(req.user))
}
export async function updateProfile(req, res) {
  const data = info.parse(req.body)
  const changingEmail = data.email !== req.user.email
  if (changingEmail) {
    check(!req.user.googleSub, 400, 'Your sign-in email is linked to Google.')
    const existing = await User.findById(req.user.id).select('+password')
    check(existing?.password && await bcrypt.compare(password.parse(req.body.emailPassword), existing.password),
      400, 'Current password is incorrect.')
  }
  if (req.file) {
    try {
      const img = sharp(req.file.buffer, { limitInputPixels: 20000000 })
      check(['png', 'jpeg', 'webp'].includes((await img.metadata()).format))
      data.profileImage =
        'data:image/webp;base64,' +
        (await img.rotate().resize(256, 256).webp({ quality: 84 }).toBuffer()).toString('base64')
    } catch {
      throw new Problem(400, 'Choose a valid JPG, PNG or WebP image under 20 megapixels.')
    }
  }
  if (changingEmail) await consumeCode(data.email, 'change-' + req.user.id, req.body.emailCode)
  const updated = check(await User.findOneAndUpdate(
    { _id: req.user.id, version: req.user.version, email: req.user.email,
      ...(changingEmail && { googleSub: { $exists: false } }) },
    { $set: data, ...(changingEmail && { $unset: clearReset, $inc: { version: 1 } }) },
    { returnDocument: 'after', runValidators: true },
  ).select('+version'), 401, 'Sign in again.')
  if (changingEmail) session(res, updated)
  res.json(publicUser(updated))
}
export async function changePassword(req, res) {
  const data = z.object({ currentPassword: password, newPassword: password }).parse(req.body)
  const u = await User.findById(req.user.id).select('+password')
  check(u?.password && await bcrypt.compare(data.currentPassword, u.password), 400, 'Current password is incorrect.')
  const user = check(
    await User.findOneAndUpdate(
      { _id: u.id, version: req.user.version },
      { $set: { password: await bcrypt.hash(data.newPassword, 12) }, $unset: clearReset, $inc: { version: 1 } },
      { returnDocument: 'after' },
    ).select('+version'),
    401,
    'Sign in again.',
  )
  session(res, user)
  res.sendStatus(204)
  await passwordNotice(user.email)
}
export async function logout(req, res) {
  await User.updateOne({ _id: req.user.id, version: req.user.version }, { $inc: { version: 1 } })
  clear(res)
  res.sendStatus(204)
}

const challenge = 'learnai_google'
const options = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/' }
export function googleConfig(req, res) {
  if (!env.GOOGLE_CLIENT_ID) return res.json({ clientId: null })
  const nonce = randomBytes(32).toString('hex')
  res.cookie(challenge, nonce, { ...options, maxAge: 10 * 60 * 1000 })
  res.json({ clientId: env.GOOGLE_CLIENT_ID, nonce })
}

export async function googleLogin(req, res) {
  const data = z.object({ credential: googleCredential, password: password.optional() }).strict().parse(req.body)
  const { email, googleSub, picture } = await googleIdentity(req, data.credential)
  let user = await User.findOne({ googleSub }).select('+version')
  if (user) {
    check(user.email === email, 409, 'The Google email changed. Use your LearnAI email to sign in.')
    if (picture.googlePicture && user.googlePicture !== picture.googlePicture) {
      await User.updateOne({ _id: user.id, googleSub }, { $set: picture })
      user.googlePicture = picture.googlePicture
    }
  } else {
    const existing = await User.findOne({ email }).select('+password +version')
    check(existing, 403, 'No LearnAI account is linked to this email. Create an account first.')
    check(!existing.googleSub && existing.password, 409, 'Use the Google account already linked to this email.')
    if (!data.password) return res.json({ confirmLink: true, email })
    check(await bcrypt.compare(data.password, existing.password), 401, 'Incorrect LearnAI password.')
    user = check(await User.findOneAndUpdate(
      { _id: existing.id, email, version: existing.version, googleSub: { $exists: false } },
      { $set: { googleSub, ...picture }, $inc: { version: 1 }, $unset: clearReset },
      { returnDocument: 'after' },
    ).select('+version'), 409, 'Account changed. Please sign in again.')
  }
  res.clearCookie(challenge, options)
  session(res, user)
  res.json(publicUser(user))
}

const clearReset = { resetDigest: 1, resetExpires: 1, resetSent: 1 }
const digest = (token) => createHash('sha256').update(token).digest('hex')
export async function forgotPassword(req, res) {
  const { email } = info.pick({ email: true }).parse(req.body)
  check(mailReady(), 503, 'Password email is unavailable. Ask the administrator to check the email settings.')
  const token = randomBytes(32).toString('hex')
  const resetDigest = digest(token)
  const now = Date.now()
  const target = await User.findOneAndUpdate(
    { email, $or: [{ resetSent: { $exists: false } }, { resetSent: { $lt: new Date(now - 60000) } }] },
    { $set: { resetDigest, resetExpires: new Date(now + 900000), resetSent: new Date(now) } },
  ).select('_id').lean()
  // Don't expose account existence or email delivery latency in the response.
  res.status(202).json({ message: 'If this email belongs to a LearnAI account, a link will arrive shortly.' })
  if (!target) return
  try {
    await resetMail(email, token)
  } catch (error) {
    // Log only our own failure category. Provider messages can include recipient details.
    logMailFailure('Reset', error)
    await User.updateOne({ _id: target._id, resetDigest }, { $unset: clearReset })
      .catch(() => console.error('Reset token cleanup failed.'))
  }
}
export async function resetPassword(req, res) {
  const data = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid reset link.'),
    newPassword: password, confirmPassword: password }).parse(req.body)
  check(data.newPassword === data.confirmPassword, 400, 'Passwords do not match.')
  const hashed = await bcrypt.hash(data.newPassword, 12)
  const result = await User.findOneAndUpdate(
    { resetDigest: digest(data.token), resetExpires: { $gt: new Date() } },
    { $set: { password: hashed, passwordEnabled: true }, $inc: { version: 1 }, $unset: clearReset },
  ).select('email').lean()
  check(result, 400, 'This link has expired or was already used. Request another link.')
  clear(res)
  res.sendStatus(204)
  await passwordNotice(result.email)
}
