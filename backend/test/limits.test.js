import test from 'node:test'
import assert from 'node:assert/strict'
Object.assign(process.env, {
  NODE_ENV: 'test', GEMINI_API_KEY: 'test', GEMINI_MODEL: 'gemini-test-model',
  JWT_SECRET: 'a'.repeat(48), MONGO_URI: 'mongodb://localhost/test',
})
const { materials, summary } = await import('../services/gemini.js')
const sources = [{ page: 8, text: 'Leaves contain chlorophyll and water.' }]
const item = {
  quote: sources[0].text, question: 'Which pigment is in leaves?', answer: 'chlorophyll',
  options: ['Starch', 'Oxygen', 'Chlorophyll', 'Glucose'],
}
function stub(t, handler) {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  let calls = 0
  globalThis.fetch = async (_, init) => handler(++calls, JSON.parse(init.body))
  return () => calls
}
const success = (text) => Response.json({ candidates: [{
  finishReason: 'STOP', content: { parts: [{ text }] },
}] })
const quota = (details) => Response.json({ error: { details } }, { status: 429 })
const retry = { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '0.01s' }
test('Short quota delay allows a single retry', async (t) => {
  const count = stub(t, (i) => i === 1 ? quota([retry]) : success('Study notes'))
  assert.equal(await summary(sources, 'Short'), 'Study notes')
  assert.equal(count(), 2)
})
test('Repeated throttling stops after two calls', async (t) => {
  const count = stub(t, () => new Response('', { status: 429, headers: { 'retry-after': '0' } }))
  await assert.rejects(summary(sources, 'Short'), { status: 429 })
  assert.equal(count(), 2)
})
test('Daily quota exhaustion never retries', async (t) => {
  const count = stub(t, () => quota([retry, { violations: [{ quotaId: 'RequestsPerDay' }] }]))
  await assert.rejects(summary(sources, 'Short'), { status: 429, message: /project quota/ })
  assert.equal(count(), 1)
})
test('Invalid credentials and network failures do not disclose upstream details', async (t) => {
  stub(t, (i) => {
    if (i === 1) return Response.json({ error: { message: 'private', details: [{ reason: 'API_KEY_INVALID' }] } }, { status: 400 })
    throw Error('private')
  })
  for (let i = 0; i < 2; i++) await assert.rejects(summary(sources, 'Short'),
    (e) => e.status === 503 && !e.message.includes('private'))
})
const quiz = (count) => materials(sources, { topic: 'Plants', count, difficulty: 'Easy' }, true)
test('Quiz keeps verified items and requests only missing questions', async (t) => {
  const requests = []
  stub(t, (i, body) => {
    requests.push(body.generationConfig.responseJsonSchema.properties.items.maxItems)
    return success(JSON.stringify({ items: i === 1 ? [item, item] :
      [{ ...item, sourceId: 1, question: 'What do leaves contain besides water?' }] }))
  })
  const results = await quiz(2)
  assert.deepEqual(requests, [2, 1])
  assert.equal(results[0].correctIndex, 2)
  assert.match(results[0].explanation, /Page 8/)
})
test('Invented quotes, mismatched answers and duplicate choices are rejected', async (t) => {
  const bad = [{ ...item, quote: 'Roses contain chlorophyll.' }, { ...item, answer: 'Oxygen' },
    { ...item, options: ['Chlorophyll', 'starch', ' starch ', 'Oxygen'] }]
  stub(t, () => success(JSON.stringify({ items: bad })))
  await assert.rejects(quiz(3), { status: 422 })
})
test('Partial quizzes discard malformed, duplicate and ungrounded items independently', async (t) => {
  const calls = stub(t, (i, body) => {
    if (i === 1) return success(JSON.stringify({ items: [
      item, { ...item, question: ' WHICH pigment is in leaves ' },
      { ...item, question: ' ' }, { ...item, options: ['Chlorophyll'] },
      { ...item, question: 'Which substance?', quote: 'A new fact about chlorophyll.' },
    ] }))
    assert.equal(body.generationConfig.responseJsonSchema.properties.items.maxItems, 4)
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text).prior, [item.question])
    return success(JSON.stringify({ items: [
      { ...item, sourceId: 99, question: 'Which source?' },
      { ...item, sourceId: 1, question: 'Which gas?', answer: 'Oxygen' },
      { ...item, sourceId: 1, question: 'Which word?', answer: 'leaf', options: ['leaf','b','c','d'] },
    ] }))
  })
  const result = await quiz(5)
  assert.equal(calls(), 2)
  assert.deepEqual(result.map(q => q.question), [item.question])
})
test('Empty first pass recovers through additional numbered PDF excerpts', async (t) => {
  const chunks = Array.from({ length: 16 }, (_, index) =>
    ({ page: index + 1, text: 'Leaves contain chlorophyll and water. Page ' + (index + 1) }))
  let initial
  stub(t, (i, body) => {
    const { sources } = JSON.parse(body.contents[0].parts[0].text)
    if (i === 1) {
      initial = sources.map(s => s.page)
      return success('{"items":[]}')
    }
    const fresh = sources.find(s => !initial.includes(s.page))
    const { quote, ...question } = item
    return success(JSON.stringify({ items: [{ ...question, sourceId: fresh.sourceId }] }))
  })
  const [question] = await materials(chunks, { count: 5, difficulty: 'Hard', topic: '' }, true)
  assert.match(question.explanation, /^Page 3 · “Leaves contain chlorophyll and water. Page 3”$/)
  assert.equal(question.correctIndex, 2)
})
test('A throttled second pass preserves valid results and a first-pass quota failure stays visible', async (t) => {
  stub(t, i => i === 1 ? success(JSON.stringify({ items: [item] })) : quota([]))
  assert.equal((await quiz(5)).length, 1)
  await assert.rejects(quiz(5), { status: 429 })
})
test('No source support never produces an empty quiz or an invented answer', async (t) => {
  const calls = stub(t, () => success('{"items":[]}'))
  await assert.rejects(quiz(5), { status: 422, message: /Clear the topic/ })
  assert.equal(calls(), 2)
})
test('PDF typography does not cause a false rejection and complete quizzes need one call', async (t) => {
  const calls = stub(t, () => success(JSON.stringify({ items: [item] })))
  const result = await materials([{ page: 9, text: 'Leaves\ncontain chloro\u00adphyll and water.' }],
    { count: 1, topic: '', difficulty: 'Easy' }, true)
  assert.equal(result.length, 1)
  assert.equal(calls(), 1)
})
