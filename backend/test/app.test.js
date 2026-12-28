import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import request from 'supertest'
import sharp from 'sharp'
import nodemailer from 'nodemailer'
import { pdf, stubGemini } from './fixtures.js'
import { batches, retrieve } from '../services/retrieve.js'
let letter
async function verified(email) {
  await agent().post('/api/auth/registration-code').send({ email }).expect(204)
  return { ...user, email, emailCode: letter.text.match(/^\d{8}$/m)[0] }
}
let db, app, stub, models
before(async () => {
  db = await MongoMemoryReplSet.create({
    binary: { version: '7.0.24' },
    replSet: {
      count: 1,
      args:
        process.platform === 'win32'
          ? []
          : ['--nounixsocket', '--setParameter', 'diagnosticDataCollectionEnabled=false'],
    },
  })
  Object.assign(process.env, {
    MAIL_PROVIDER: 'smtp', SMTP_HOST: 'mail.example.org', SMTP_USER: 'test', SMTP_PASS: 'fake', SMTP_FROM: 'test@example.org',
    NODE_ENV: 'test',
    SERVE_WEB: '0',
    JWT_SECRET: randomBytes(32).toString('hex'),
    CLIENT_URL: 'http://localhost:5173',
    MONGO_URI: db.getUri(),
    GEMINI_API_KEY: 'test',
    GEMINI_MODEL: 'gemini-test-model',
    TRUST_PROXY: '0',
    MAX_PDF_MB: '2',
  })
  nodemailer.createTransport = () => ({ async sendMail(m) { letter = m; return { accepted: [m.to] } } })
  app = (await import('../app.js')).default
  models = await import('../models/index.js')
  await (await import('../config/index.js')).connect()
  stub = stubGemini()
})
after(async () => {
  stub?.restore()
  await mongoose.disconnect()
  await db?.stop()
})
const agent = () => request.agent(app).set('X-LearnAI', '1')
const user = {
  name: 'Test Student',
  email: 'study@example.org',
  password: 'learn_A1_test',
  confirmPassword: 'learn_A1_test',
}
test('Ranking finds a rare term, summary batches cover all chunks', () => {
  const chunks = Array.from({ length: 100 }, (_, i) => ({
    page: i + 1,
    text: 'biology '.repeat(300) + (i === 75 ? 'chlorophyll' : ''),
  }))
  assert.ok(retrieve(chunks, 'chlorophyll').some((c) => c.page === 76))
  assert.deepEqual(batches(chunks).flat(), chunks)
})
test('Learning lifecycle', async (t) => {
  const a = agent(),
    b = agent()
  const docs = '/api/documents',
    ai = '/api/ai/',
    auth = '/api/auth/',
    quizzes = '/api/quizzes',
    cards = '/api/flashcards'
  let doc, quizId, cardId, oldCookie
  await t.test('Session, validation, CSRF and an empty account', async () => {
    await a.get(docs).expect(401)
    await request(app)
      .post(auth + 'register')
      .send(user)
      .expect(403)
    await a
      .post(auth + 'register')
      .set('Origin', 'https://untrusted.example')
      .send(user)
      .expect(403)
    const r = await a
      .post(auth + 'register')
      .send(await verified(user.email))
      .expect(201)
    assert.match(r.headers['set-cookie'][0], /HttpOnly/)
    oldCookie = r.headers['set-cookie'][0].split(';')[0]
    assert.ok(!r.body.password)
    await a.get(auth + 'profile').expect(200)
    await b
      .post(auth + 'register')
      .send(await verified(user.email.toUpperCase()))
      .expect(409, { message: 'You are already registered' })
    await b
      .post(auth + 'login')
      .send({ ...user, password: 'incorrect' })
      .expect(401)
    await b
      .post(auth + 'register')
      .send(await verified('other@example.org'))
      .expect(201)
    const empty = (await a.get('/api/dashboard/overview').expect(200)).body
    assert.equal(empty.documents + empty.cards + empty.quizzes + empty.average + empty.attempts, 0)
    const image = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#444444' } })
      .png()
      .toBuffer()
    const updated = await a
      .put(auth + 'profile')
      .field('email', user.email)
      .field('name', 'New Name')
      .attach('profileImage', image, 'face.png')
      .expect(200)
    assert.match(updated.body.profileImage, /^data:image\/webp/)
  })
  await t.test('Reject invalid, oversized and image-only PDFs', async () => {
    await a
      .post(docs + '/upload')
      .attach('file', Buffer.from('junk'), 'test.pdf')
      .expect(400)
    await a
      .post(docs + '/upload')
      .attach('file', Buffer.alloc(2100000), 'test.pdf')
      .expect(400)
    await a
      .post(docs + '/upload')
      .attach('file', await pdf(true), 'test.pdf')
      .expect(422)
  })
  await t.test('Private PDF round trip, progress and page count', async () => {
    const small = await pdf()
    const split = small.lastIndexOf('%%EOF')
    const file = Buffer.concat([
      small.subarray(0, split),
      Buffer.alloc(1100000, 32),
      small.subarray(split),
    ])
    const result = await a
      .post(docs + '/upload')
      .attach('file', file, 'biology.pdf')
      .expect(201)
    doc = result.body._id
    assert.equal(result.body.pageCount, 2)
    assert.equal(await models.FilePart.countDocuments(), 2)
    assert.ok(!result.body.chunks)
    const download = await a.get(docs + '/' + doc + '/file').expect(200)
    assert.deepEqual(download.body, file)
    await b.get(docs + '/' + doc + '/file').expect(404)
    await b.delete(docs + '/' + doc).expect(404)
    await a
      .patch(docs + '/' + doc + '/progress')
      .send({ page: 2 })
      .expect(204)
  })
  await t.test('Grounded chat with context, clear history, notes and quota errors', async () => {
    const data = { documentId: doc, question: 'Explain this' }
    await b
      .post(ai + 'chat')
      .send(data)
      .expect(404)
    const reply = await a
      .post(ai + 'chat')
      .send(data)
      .expect(200)
    assert.deepEqual(reply.body[1].pages, [2])
    assert.match(stub.calls.at(-1).input.sources[1].text, /Chlorophyll/)
    const missing = await a
      .post(ai + 'chat')
      .send({ ...data, question: 'missing' })
      .expect(200)
    assert.match(missing.body[1].content, /couldn’t find/)
    assert.equal(stub.calls.at(-1).input.history.length, 2)
    await b.get(ai + 'chat-history/' + doc).expect(200, [])
    await a.delete(ai + 'chat-history/' + doc).expect(204)
    await a.get(ai + 'chat-history/' + doc).expect(200, [])
    stub.status = 429
    await a
      .post(ai + 'chat')
      .send(data)
      .expect(429)
    stub.status = 200
    await a
      .post(ai + 'chat')
      .send(data)
      .expect(200)
    const note = await a
      .post(ai + 'summary')
      .send({ ...data, style: 'Short' })
      .expect(201)
    await a
      .patch(ai + 'notes/' + note.body._id)
      .send({ saved: true })
      .expect(200)
    await a
      .post(ai + 'explain-concept')
      .send({ ...data, topic: 'Plants' })
      .expect(201)
    assert.equal((await a.get(ai + 'notes/' + doc)).body.length, 2)
  })
  const options = () => ({ documentId: doc, difficulty: 'Medium', count: 5 })
  await t.test('Invalid output rejection, card sets, reviews and favorites', async () => {
    stub.bad = true
    await a
      .post(ai + 'generate-flashcards')
      .send(options())
      .expect(502)
    stub.bad = false
    await a
      .post(ai + 'generate-flashcards')
      .send(options())
      .expect(201)
    const set = (await a.get(cards + '/document/' + doc).expect(200)).body
    assert.equal(set.length, 5)
    cardId = set[0]._id
    await b
      .patch(cards + '/' + cardId + '/review')
      .send({ isLearned: true })
      .expect(404)
    await a
      .patch(cards + '/' + cardId + '/review')
      .send({ isLearned: true })
      .expect(200)
    const r = await a
      .patch(cards + '/' + cardId + '/favorite')
      .send({ isFavorite: true })
      .expect(200)
    assert.equal(r.body.reviewCount, 1)
    assert.ok(r.body.isFavorite && r.body.isLearned)
  })
  await t.test(
    'No answer keys before submit, server grading, replay protection and retake history',
    async () => {
      const create = await a
        .post(ai + 'generate-quiz')
        .send(options())
        .expect(201)
      quizId = create.body._id
      const url = quizzes + '/' + quizId
      await b.get(url).expect(404)
      for (const r of [create, await a.get(quizzes).expect(200), await a.get(url).expect(200)])
        assert.doesNotMatch(r.text, /correctIndex|explanation/)
      await a.get(url + '/results').expect(200, [])
      const timedRun = await a
        .post(url + '/start')
        .send({ timed: true })
        .expect(201)
      await models.QuizRun.updateOne(
        { _id: timedRun.body.runId },
        { seconds: 1, createdAt: new Date(Date.now() - 60000) },
        { timestamps: false, overwriteImmutable: true },
      )
      await a
        .post(url + '/submit')
        .send({ runId: timedRun.body.runId, selectedAnswers: [0, 0, 0, 0, 0] })
        .expect(409)
      for (const timed of [true, false]) {
        const start = await a
          .post(url + '/start')
          .send({ timed })
          .expect(201)
        assert.equal(start.body.seconds, timed ? 300 : 0)
        const attempt = { runId: start.body.runId, selectedAnswers: [0, 0, 1, null, 0], score: 99 }
        const r = await a
          .post(url + '/submit')
          .send(attempt)
          .expect(201)
        assert.equal(r.body.percentage, 60)
        assert.equal(r.body.score, 3)
        assert.equal(r.body.questions[0].correctIndex, 0)
        await a
          .post(url + '/submit')
          .send(attempt)
          .expect(409)
        await a.get(url + '/results?attempt=' + r.body._id).expect(200)
        await b.get(url + '/results?attempt=' + r.body._id).expect(404)
      }
      assert.equal((await a.get(url + '/results')).body.length, 2)
    },
  )
  await t.test('Dashboard totals, analytics and cascading delete', async () => {
    const home = (await a.get('/api/dashboard/overview').expect(200)).body
    assert.deepEqual(
      [
        home.documents,
        home.cards,
        home.learned,
        home.quizzes,
        home.average,
        home.attempts,
        home.last.lastPage,
      ],
      [1, 5, 1, 1, 60, 2, 2],
    )
    const stats = (await a.get('/api/dashboard/analytics').expect(200)).body
    assert.equal(stats.scores.length, 2)
    assert.ok(stats.weekly.at(-1).count > 0)
    await a.get('/api/dashboard/activity').expect(200)
    await a.delete(cards + '/' + cardId).expect(204)
    await a.delete(docs + '/' + doc).expect(204)
    for (const [name, model] of Object.entries(models))
      if (name !== 'User') assert.equal(await model.countDocuments(), 0, name)
  })
  await t.test('Password rotation revokes old JWT, login and logout', async () => {
    const newPassword = 'new_Test_2026'
    await a
      .put(auth + 'change-password')
      .send({ currentPassword: user.password, newPassword })
      .expect(204)
    await request(app)
      .get(auth + 'profile')
      .set('Cookie', oldCookie)
      .expect(401)
    await a.post(auth + 'logout').expect(204)
    await a.get(auth + 'profile').expect(401)
    await a
      .post(auth + 'login')
      .send({ ...user, password: newPassword })
      .expect(200)
  })
})

test('Gemini API contract, strict nested schema, refusal and incomplete output', async () => {
  const ai = await import('../services/gemini.js')
  const chunks = [{ page: 2, text: 'Chlorophyll absorbs light in leaves.' }]
  await ai.materials(chunks, { topic: '', count: 5, difficulty: 'Easy' }, true)
  const { config, apiKey, url } = stub.calls.at(-1)
  assert.equal(apiKey, 'test')
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent')
  assert.equal(config.generationConfig.responseMimeType, 'application/json')
  assert.equal(config.generationConfig.responseJsonSchema.properties.items.items.properties.options.minItems, 4)
  stub.refused = true
  await assert.rejects(ai.answer(chunks, 'Question', []), { status: 422 })
  stub.refused = false
  stub.incomplete = true
  await assert.rejects(ai.answer(chunks, 'Question', []), { status: 502 })
  stub.incomplete = false
})

test('Only the configured Gemini model can receive new requests, and older history stays readable', async () => {
  const client = agent()
  const registration = await client
    .post('/api/auth/register')
    .send(await verified('upgrade@example.org'))
    .expect(201)
  assert.equal(registration.body.aiReady, true)
  assert.equal(registration.body.aiModel, 'gemini-test-model')
  assert.ok(!Object.hasOwn(registration.body, 'GEMINI_API_KEY'))
  const uploaded = await client
    .post('/api/documents/upload')
    .attach('file', await pdf(), 'plants.pdf')
    .expect(201)
  const documentId = uploaded.body._id
  const old = 'Historical question'
  await models.ChatHistory.collection.insertOne({
    userId: new mongoose.Types.ObjectId(registration.body._id),
    documentId: new mongoose.Types.ObjectId(documentId),
    createdAt: new Date(0),
    provider: 'legacy',
    messages: [
      {
        _id: new mongoose.Types.ObjectId(),
        role: 'user',
        content: old,
        timestamp: new Date(0),
        provider: 'legacy',
      },
    ],
  })
  const query = { documentId, question: 'How do plants use light?' }
  const initial = stub.calls.length
  await client
    .post('/api/ai/chat')
    .send({ ...query, provider: 'legacy' })
    .expect(400)
  await client
    .post('/api/ai/chat')
    .send({ ...query, model: 'override' })
    .expect(400)
  assert.equal(stub.calls.length, initial)
  await client.post('/api/ai/chat').send(query).expect(200)
  assert.deepEqual(stub.calls.at(-1).input.history, [])
  const log = await client.get('/api/ai/chat-history/' + documentId).expect(200)
  assert.equal(log.body.length, 3)
  assert.equal(log.body[0].content, old)
  assert.ok(!Object.hasOwn(log.body[0], 'provider'))
  const { env } = await import('../config/index.js')
  const key = env.GEMINI_API_KEY
  try {
    env.GEMINI_API_KEY = ''
    const profile = await client.get('/api/auth/profile').expect(200)
    assert.equal(profile.body.aiReady, false)
    await client.post('/api/ai/chat').send(query).expect(503)
    assert.equal(stub.calls.length, initial + 1)
  } finally {
    env.GEMINI_API_KEY = key
  }
})

test('Only verified questions are stored, timed and scored on short quizzes', async (t) => {
  const c = agent()
  await c.post('/api/auth/register').send(await verified('short-quiz@example.org')).expect(201)
  const doc = await c.post('/api/documents/upload').attach('file', await pdf(), 'short.pdf').expect(201)
  const settings = { documentId: doc.body._id, difficulty: 'Medium', count: 10 }
  t.after(() => { delete stub.quizLimit })
  stub.quizLimit = 0
  await c.post('/api/ai/generate-quiz').send(settings).expect(422)
  await c.get('/api/quizzes').expect(200, [])
  stub.quizLimit = 2
  const { body } = await c.post('/api/ai/generate-quiz').send(settings).expect(201)
  assert.equal(body.requestedQuestions, 10)
  assert.equal(body.totalQuestions, 2)
  const path = '/api/quizzes/' + body._id
  const saved = await c.get(path).expect(200)
  assert.equal(saved.body.questions.length, 2)
  assert.doesNotMatch(saved.text, /correctIndex|explanation/)
  const start = await c.post(path + '/start').send({ timed: true }).expect(201)
  assert.equal(start.body.seconds, 120)
  const answer = await c.post(path + '/submit')
    .send({ runId: start.body.runId, selectedAnswers: [0, 1] }).expect(201)
  assert.equal(answer.body.percentage, 50)
  assert.equal(answer.body.totalQuestions, 2)
  assert.match(answer.body.questions[0].explanation, /Page 2/)
})
