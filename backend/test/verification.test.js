import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
let db, app, models, consumeCode, sendCode
const sent = []
const fetchBefore = globalThis.fetch
const user = { name: 'Taylor', email: 'verify@example.org', password: 'pass-test-123', confirmPassword: 'pass-test-123' }
const api = () => request.agent(app).set('X-LearnAI', '1')
const code = () => sent.at(-1).textContent.match(/^\d{8}$/m)[0]
before(async () => {
  db = await MongoMemoryReplSet.create({ binary: { version: '7.0.24' }, replSet: { count: 1,
    args: process.platform === 'win32' ? [] : ['--nounixsocket', '--setParameter', 'diagnosticDataCollectionEnabled=false'] } })
  Object.assign(process.env, {
    MAIL_PROVIDER: 'brevo', NODE_ENV: 'test', MONGO_URI: db.getUri(), JWT_SECRET: randomBytes(48).toString('hex'),
    CLIENT_URL: 'http://localhost:5000', BREVO_API_KEY: 'dummy', BREVO_FROM: 'sender@example.org', TRUST_PROXY: '0',
  })
  app = (await import('../app.js')).default
  models = await import('../models/index.js')
  ;({ consumeCode, sendCode } = await import('../services/verification.js'))
  await (await import('../config/index.js')).connect()
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
    sent.push(JSON.parse(options.body))
    return Response.json({ messageId: 'mock-id' }, { status: 201 })
  }
})
after(async () => {
  globalThis.fetch = fetchBefore
  await mongoose.disconnect()
  await db?.stop()
})
test('Registration requires mailbox ownership before any account exists. Codes cannot be replayed.', async () => {
  const c = api()
  await c.post('/api/auth/register').send(user).expect(400)
  await c.post('/api/auth/registration-code').send({email:user.email}).expect(204)
  const emailCode = code()
  await c.get('/api/auth/profile').expect(401)
  assert.equal(await models.User.countDocuments(), 0)
  const record = await models.MailChallenge.findOne().lean()
  assert.ok(!JSON.stringify(record).includes('pass-test-123'))
  assert.equal(record.proof.length, 64)
  await c.post('/api/auth/registration-code').send(user).expect(429)
  await c.post('/api/auth/register').send({...user, email:'wrong@example.org', emailCode}).expect(400)
  await c.post('/api/auth/register').send({...user, emailCode}).expect(201)
  await api().post('/api/auth/register').send({...user, emailCode}).expect(400)
  await api().post('/api/auth/login').send(user).expect(200)
  const change = {name:user.name, email:'changed@example.org', emailPassword:user.password}
  await c.put('/api/auth/profile').send(change).expect(400)
  await c.post('/api/auth/change-email-code').send(change).expect(204)
  const changeCode = code()
  await assert.rejects(consumeCode(change.email,'register',changeCode), {status:400})
  await c.put('/api/auth/profile').send({...change, emailCode:changeCode}).expect(200)
  await api().post('/api/auth/login').send(user).expect(401)
  await api().post('/api/auth/login').send({...user,email:change.email}).expect(200)
  await c.put('/api/auth/change-password').send({currentPassword:user.password, newPassword:'new-test-password'}).expect(204)
  assert.match(sent.at(-1).subject, /password changed/)
  assert.equal(sent.at(-1).to[0].email, change.email)
  assert.ok(!sent.at(-1).textContent.includes('new-test-password'))
})
test('Mailbox codes expire, stop at five wrong attempts, and permit only one concurrent redemption', async () => {
  const email = 'another@example.org'
  const issue = () => sendCode(email,'register')
  const verify = n => consumeCode(email,'register',n)
  await issue()
  const wrong = code() === '00000000' ? '11111111' : '00000000'
  for (let i=0;i<5;i++) await assert.rejects(verify(wrong),{status:400})
  await assert.rejects(verify(code()),{status:400})
  await models.MailChallenge.updateMany({}, { $set:{ sent:new Date(0) } })
  await issue()
  await models.MailChallenge.updateMany({}, { $set:{ expires:new Date(0), sent:new Date(0) } })
  await assert.rejects(verify(code()),{status:400})
  await issue()
  const results = await Promise.allSettled([verify(code()),verify(code())])
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1)
})
test('A rejected Brevo request allows retry and logs safe, actionable details only',async t => {
  const logs=t.mock.method(console,'error',()=>{})
  const deny=t.mock.method(globalThis,'fetch',async()=>Response.json({message:'unauthorized IP address secret-value'}, {status:401}))
  const email='rejected@example.org'
  await api().post('/api/auth/registration-code').send({email}).expect(503)
  assert.equal(await models.MailChallenge.countDocuments({key:'register:'+email}),0)
  const output = JSON.stringify(logs.mock.calls.map(c=>c.arguments))
  assert.match(output,/rejected the sending IP/)
  assert.ok(!output.includes(email) && !output.includes('secret-value'))
  deny.mock.restore()
  await api().post('/api/auth/registration-code').send({email}).expect(204)
})
