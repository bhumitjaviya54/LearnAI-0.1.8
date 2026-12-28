import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

Object.assign(process.env, {
  NODE_ENV: 'production', CLIENT_URL: 'https://study.example.org/',
  JWT_SECRET: randomBytes(48).toString('hex'), MONGO_URI: 'mongodb://localhost/test',
  MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'private-test-key', BREVO_FROM: 'reset@example.org',
  RESEND_API_KEY: 'other-test-key', RESEND_FROM: 'other@example.org',
})
const { env } = await import('../config/index.js')
const { resetMail, mailReady, mailProvider, MailError } = await import('../services/account.js')
const recipient = 'student@example.org'

test('Brevo requires both settings and never falls back to another configured provider', async t => {
  const original = { ...env }
  t.after(() => Object.assign(env, original))
  assert.equal(mailProvider(), 'brevo')
  assert.equal(mailReady(), true)
  const send = t.mock.method(globalThis, 'fetch', () => assert.fail('no network expected'))
  for (const fields of [{ BREVO_FROM: '' }, { BREVO_FROM: 'not an email' },
    { BREVO_API_KEY: '' }, { BREVO_API_KEY: 'bad key' }]) {
    Object.assign(env, original, fields)
    assert.equal(mailReady(), false)
    await assert.rejects(resetMail(recipient, 'example'), MailError)
  }
  assert.equal(send.mock.callCount(), 0)
})

test('Brevo uses the transactional HTTPS endpoint and sends the reset link to one recipient', async t => {
  const send = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ messageId: '<example@test>' }, { status: 201 }))
  const token = randomBytes(32).toString('hex')
  await resetMail(recipient, token)
  assert.equal(send.mock.callCount(), 1)
  const [url, options] = send.mock.calls[0].arguments
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
  assert.equal(options.method, 'POST')
  assert.equal(options.redirect, 'error')
  assert.equal(options.headers['api-key'], env.BREVO_API_KEY)
  assert.equal(options.headers['Content-Type'], 'application/json')
  assert.ok(options.signal instanceof AbortSignal)
  const body = JSON.parse(options.body)
  assert.deepEqual(body.sender, { name: 'LearnAI', email: env.BREVO_FROM })
  assert.deepEqual(body.to, [{ email: recipient }])
  assert.match(body.subject, /password/)
  assert.deepEqual(body.tags, ['learnai-reset'])
  assert.ok(body.textContent.includes('https://study.example.org/reset-password#' + token))
  assert.match(body.textContent, /15 minutes/)
  assert.ok(!options.body.includes(env.BREVO_API_KEY))
})

test('Brevo rejects missing receipts, network and provider failures without leaking private details or retrying', async t => {
  const replies = [
    ...[400, 401, 403, 429, 500, 201].map(status => Response.json({ message: 'private details' }, { status })),
    new Response('invalid', { status: 201 }), Response.json({ messageId: ' ' }, { status: 201 }),
  ]
  const expected = replies.length + 1
  const send = t.mock.method(globalThis, 'fetch', async () => {
    if (replies.length) return replies.shift()
    throw Error('private network details')
  })
  for (let i = 0; i < expected; i++)
    await assert.rejects(resetMail(recipient, 'example'), e => e instanceof MailError && !e.message.includes('private'))
  assert.equal(send.mock.callCount(), expected)
})

test('Auto recognizes Brevo-only setups and keeps existing provider choices', t => {
  const original = { ...env }
  t.after(() => Object.assign(env, original))
  Object.assign(env, { MAIL_PROVIDER: 'auto', RESEND_API_KEY: '', RESEND_FROM: '',
    SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '' })
  assert.equal(mailProvider(), 'brevo')
  assert.equal(mailReady(), true)
  env.SMTP_USER = 'legacy'
  assert.equal(mailProvider(), 'smtp')
  env.MAIL_PROVIDER = 'brevo'
  assert.equal(mailProvider(), 'brevo')
})
