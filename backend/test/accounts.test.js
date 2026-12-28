import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import nodemailer from 'nodemailer'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import sharp from 'sharp'
const origin = 'http://localhost:5000'
const audience = 'test.apps.googleusercontent.com'
const face = 'https://lh3.googleusercontent.com/a/learner'
const creds = { name: 'Student', email: 'learner@example.org', password: 'study_pass1', confirmPassword: 'study_pass1' }
const next = { newPassword: 'new-study-123', confirmPassword: 'new-study-123' }
let app, db, User, env
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const client = () => request.agent(app).set('X-LearnAI', '1')
const url = '/api/auth/'
const inbox = []
const create = nodemailer.createTransport
before(async () => {
  db = await MongoMemoryReplSet.create({ binary: { version: '7.0.24' }, replSet: { count: 1,
    args: process.platform === 'win32' ? [] : ['--nounixsocket', '--setParameter', 'diagnosticDataCollectionEnabled=false'] } })
  Object.assign(process.env, {
    MAIL_PROVIDER: 'smtp', NODE_ENV: 'test', MONGO_URI: db.getUri(), JWT_SECRET: randomBytes(48).toString('hex'),
    CLIENT_URL: origin, GOOGLE_CLIENT_ID: audience, SMTP_USER: 'student', SMTP_HOST: 'mail.example.org',
    SMTP_PASS: 'test-only', SMTP_FROM: 'sender@example.org', SMTP_PORT: '587', TRUST_PROXY: '0', SERVE_WEB: '0',
  })
  app = (await import('../app.js')).default
  User = (await import('../models/index.js')).User
  const config = await import('../config/index.js')
  env = config.env
  await config.connect()
  const { googleClient } = await import('../services/account.js')
  googleClient.getFederatedSignonCertsAsync = async () => ({
    certs: { test: publicKey.export({ format: 'pem', type: 'spki' }) },
  })
  nodemailer.createTransport = opts => ({ async sendMail(message) {
    assert.equal(opts.requireTLS, true)
    inbox.push(message)
    return { accepted: [message.to] }
  } })
})
after(async () => {
  nodemailer.createTransport = create
  await mongoose.disconnect()
  await db?.stop()
})
async function issue(c, changes = {}) {
  const { body } = await c.get(url + 'google/config').expect(200)
  assert.equal(body.clientId, audience)
  return jwt.sign({ sub: '12345678', email: creds.email, name: 'Student', picture: face,
    email_verified: true, nonce: body.nonce, aud: audience, iss: 'https://accounts.google.com', ...changes },
    privateKey, { keyid: 'test', algorithm: 'RS256', expiresIn: '5m' })
}
test('Google rejects mismatched audience, nonce, unverified email and missing cookie', async () => {
  const c = client()
  for (const change of [{ aud: 'other' }, { nonce: 'other' }, { email_verified: false }]) {
    const credential = await issue(c, change)
    await c.post(url + 'google').send({ credential }).expect(401)
  }
  await client().post(url + 'google').send({ credential: await issue(c) }).expect(401)
  assert.equal(await User.countDocuments(), 0)
})
test('Neither sign-in method can create an account for a new user', async () => {
  const c = client()
  const identity = { sub: 'new-id', email: 'new@example.org' }
  const credential = await issue(c, identity)
  const denied = await c.post(url + 'google').send({ credential }).expect(403)
  assert.match(denied.body.message, /Create an account first/)
  assert.ok(!denied.headers['set-cookie'])
  await c.post(url + 'google').send({ credential, password: creds.password }).expect(403)
  await c.post(url + 'login').send({ email: identity.email, password: creds.password }).expect(401)
  await c.get(url + 'profile').expect(401)
  assert.equal(await User.countDocuments({ email: identity.email }), 0)
})
test('Google preview cannot sign in and registration requires matching passwords and verified email', async () => {
  const c = client()
  const identity = { sub: 'new-id', email: 'new@example.org' }
  const credential = await issue(c, identity)
  await c.post(url + 'google/preview').send({ credential }).expect(200, { email: identity.email, name: 'Student' })
  await c.post(url + 'register').send({ ...creds, credential, email: identity.email, confirmPassword: 'different-password' }).expect(400)
  await c.post(url + 'register').send({ ...creds, credential }).expect(400)
  await c.get(url + 'profile').expect(401)
  assert.equal(await User.countDocuments({ googleSub: identity.sub }), 0)
})
test('Google registration, photo replacement and subsequent login preserve the same account', async () => {
  const c = client()
  const identity = { sub: '567', email: 'google@example.org' }
  const credential = await issue(c, identity)
  const registration = { ...creds, email: identity.email, credential }
  const { body } = await c.post(url + 'register').send(registration).expect(201)
  assert.equal(body.hasPassword, true)
  assert.ok(!Object.hasOwn(body, 'password'))
  assert.equal(body.profileImage, face)
  await c.post(url + 'google').send({ credential }).expect(401)
  await client().post(url + 'login').send({ email: identity.email, password: 'wrong-pass' }).expect(401)
  const signedIn = await client().post(url + 'login').send({ email: identity.email, password: creds.password }).expect(200)
  assert.equal(signedIn.body._id, body._id)
  await c.put(url + 'profile').send({ email: 'other@example.org', name: 'Test' }).expect(400)
  const photo = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#318400' } }).png().toBuffer()
  const saved = await c.put(url + 'profile').field('name', 'Student').field('email', identity.email)
    .attach('profileImage', photo, 'custom.png').expect(200)
  assert.match(saved.body.profileImage, /^data:image\/webp/)
  await c.post(url + 'logout').expect(204)
  const returnToken = await issue(c, identity)
  const again = await c.post(url + 'google').send({ credential: returnToken }).expect(200)
  assert.equal(again.body._id, body._id)
  assert.equal(again.body.profileImage, saved.body.profileImage)
})
test('Existing account requires a password to connect Google and preserves its password login', async () => {
  const c = client()
  await c.post(url + 'registration-code').send(creds).expect(204)
  const emailCode = inbox.pop().text.match(/^\d{8}$/m)[0]
  const old = await client().post(url + 'register').send({ ...creds, emailCode }).expect(201)
  await client().post(url + 'login').send({ ...creds, password: 'wrong-pass' }).expect(401)
  const credential = await issue(c)
  const confirm = await c.post(url + 'google').send({ credential }).expect(200)
  assert.deepEqual(confirm.body, { confirmLink: true, email: creds.email })
  await c.get(url + 'profile').expect(401)
  await c.post(url + 'google').send({ credential, password: 'wrong-pass' }).expect(401)
  const result = await c.post(url + 'google').send({ credential, password: creds.password }).expect(200)
  assert.equal(result.body._id, old.body._id)
  assert.equal(result.body.profileImage, face)
  await client().post(url + 'login').send(creds).expect(200)
  const otherToken = await issue(c, { sub: 'different' })
  await c.post(url + 'google').send({ credential: otherToken }).expect(409)
})
test('One-time email links hide account existence, expire, invalidate prior sessions and support concurrent redemption', async () => {
  const c = client()
  await c.post(url + 'login').send(creds).expect(200)
  const forgot = (email) => c.post(url + 'forgot-password').send({ email }).expect(202)
  const unknown = await forgot('absent@example.org')
  const known = await forgot(creds.email)
  assert.deepEqual(unknown.body, known.body)
  await forgot(creds.email)
  assert.equal(inbox.length, 1)
  assert.equal(inbox[0].to, creds.email)
  const token = inbox[0].text.split(origin + '/reset-password#')[1].slice(0, 64)
  const doc = await User.findOne({ email: creds.email }).select('+resetDigest')
  assert.ok(doc.resetDigest && doc.resetDigest !== token)
  const reset = () => client().post(url + 'reset-password').send({ ...next, token })
  const results = await Promise.all([reset(), reset()])
  assert.deepEqual(results.map(r => r.status).sort(), [204, 400])
  await c.get(url + 'profile').expect(401)
  await client().post(url + 'login').send(creds).expect(401)
  await client().post(url + 'login').send({ email: creds.email, password: next.newPassword }).expect(200)
  assert.match(inbox[1].subject, /password changed/)
  assert.ok(!inbox[1].text.includes(next.newPassword))
  await forgot(creds.email)
  await User.updateOne({ email: creds.email }, { $set: { resetExpires: new Date(0) } })
  await client().post(url + 'reset-password').send({ ...next, token: inbox[2].text.split('#')[1].slice(0, 64) }).expect(400)
})
test('Pre-upgrade Google-only user can set a password by email', async () => {
  const email = 'legacy@example.org'
  await User.create({ email, name: 'Legacy', googleSub: 'legacy', passwordEnabled: false })
  await client().post(url + 'forgot-password').send({ email }).expect(202)
  await client().post(url + 'reset-password').send({ ...next, token: inbox.at(-1).text.split('#')[1].slice(0, 64) }).expect(204)
  const result = await client().post(url + 'login').send({ email, password: next.newPassword }).expect(200)
  assert.equal(result.body.hasPassword, true)
  assert.equal(result.body.googleLinked, true)
})
test('Unconfigured Google and SMTP keep password login available', async () => {
  env.GOOGLE_CLIENT_ID = ''
  env.SMTP_PASS = ''
  await client().get(url + 'google/config').expect(200, { clientId: null })
  await client().post(url + 'login').send({ email: creds.email, password: next.newPassword }).expect(200)
  const res = await client().post(url + 'forgot-password').send({ email: creds.email })
  assert.equal(res.status, 503)
})
