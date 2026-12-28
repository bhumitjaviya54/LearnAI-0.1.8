import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'

Object.assign(process.env, {
  NODE_ENV: 'production', CLIENT_URL: 'https://study.example.org',
  JWT_SECRET: randomBytes(48).toString('hex'), MONGO_URI: 'mongodb://localhost/test',
  BREVO_API_KEY: '', BREVO_FROM: '', MAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-only', RESEND_FROM: 'study@example.org',
  SMTP_HOST: 'smtp.example.org', SMTP_USER: 'demo', SMTP_PASS: 'test', SMTP_FROM: 'demo@example.org',
})
const { env } = await import('../config/index.js')
const { resetMail, mailReady, mailProvider, MailError } = await import('../services/account.js')
const { forgotPassword } = await import('../controllers/auth.js')
const { User } = await import('../models/index.js')
const recipient = 'user@example.org'

test('Auto mode supports old SMTP settings, partial Resend settings fail closed', (t) => {
  const settings = { ...env }
  t.after(() => Object.assign(env, settings))
  env.MAIL_PROVIDER = 'auto'
  assert.equal(mailProvider(), 'resend')
  assert.ok(mailReady())
  env.RESEND_FROM = 'onboarding@resend.dev'
  assert.equal(mailReady(), false)
  env.RESEND_FROM = ''
  assert.equal(mailReady(), false)
  env.RESEND_API_KEY = ''
  assert.equal(mailProvider(), 'smtp')
  assert.ok(mailReady())
  env.MAIL_PROVIDER = 'resend'
  assert.equal(mailReady(), false)
})
test('Resend uses HTTPS and the configured frontend origin, keeping the token out of the API URL', async (t) => {
  const token = randomBytes(32).toString('hex')
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'mail-id' }))
  await resetMail(recipient, token)
  assert.equal(send.mock.callCount(), 1)
  const [url, init] = send.mock.calls[0].arguments
  assert.equal(url, 'https://api.resend.com/emails')
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'error')
  assert.equal(init.headers.Authorization, 'Bearer test-only')
  assert.equal(init.headers['Content-Type'], 'application/json')
  const body = JSON.parse(init.body)
  assert.equal(body.from, 'LearnAI <study@example.org>')
  assert.deepEqual(body.to, [recipient])
  assert.ok(body.text.includes('https://study.example.org/reset-password#' + token))
  assert.match(body.text, /15 minutes/)
  assert.ok(!init.body.includes(env.RESEND_API_KEY))
})
test('Provider errors and invalid receipts never expose provider secrets or trigger a second delivery', async (t) => {
  const responses = [
    ...[401, 403, 429, 500, 200].map(status => Response.json({ message: 'private' }, { status })),
    new Response('bad json'),
  ]
  const send = t.mock.method(globalThis, 'fetch', async () => {
    if (responses.length) return responses.shift()
    throw Error('private network address')
  })
  for (let i = 0; i < 7; i++)
    await assert.rejects(resetMail(recipient, 'example'), e => e instanceof MailError && !e.message.includes('private'))
  assert.equal(send.mock.callCount(), 7)
})
test('Rejected mail invalidates just its own reset link and returns an identical public response', async (t) => {
  let target = null, stored, cleared, sent
  t.mock.method(User, 'findOneAndUpdate', (_, update) => {
    stored = update.$set
    return { select: () => ({ lean: async () => target }) }
  })
  t.mock.method(User, 'updateOne', async (query, update) => { cleared = { query, update } })
  const errors = t.mock.method(console, 'error', () => {})
  const send = t.mock.method(globalThis, 'fetch', async (_, init) => {
    sent = JSON.parse(init.body)
    return Response.json({ message: 'private information' }, { status: 403 })
  })
  async function request() {
    let result
    await forgotPassword({ body: { email: recipient } }, {
      status: code => ({ json: data => { result = { code, data } } }),
    })
    return result
  }
  const missing = await request()
  assert.equal(missing.code, 202)
  assert.equal(send.mock.callCount(), 0)
  target = { _id: 'account' }
  assert.deepEqual(await request(), missing)
  assert.equal(send.mock.callCount(), 1)
  const token = sent.text.match(/reset-password#([a-f0-9]{64})/)[1]
  const resetDigest = createHash('sha256').update(token).digest('hex')
  assert.equal(stored.resetDigest, resetDigest)
  assert.deepEqual(cleared.query, { _id: target._id, resetDigest })
  assert.deepEqual(cleared.update.$unset, { resetDigest: 1, resetExpires: 1, resetSent: 1 })
  const logs = JSON.stringify(errors.mock.calls.map(c => c.arguments))
  for (const value of [token, recipient, 'private information', env.RESEND_API_KEY])
    assert.equal(logs.includes(value), false)
})
