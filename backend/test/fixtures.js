// Test helpers only. The application never imports this module.
import { PDFDocument } from 'pdf-lib'
export async function pdf(blank = false) {
  const doc = await PDFDocument.create()
  for (const line of [
    'Plants use sunlight for photosynthesis.',
    'Chlorophyll absorbs light in leaves.',
  ]) {
    const page = doc.addPage([550, 700])
    if (!blank) {
      page.drawText('Plant Biology', { x: 40, y: 610, size: 30 })
      page.drawText(line, { x: 40, y: 550, size: 18 })
    }
  }
  return Buffer.from(await doc.save())
}
export function stubGemini() {
  const real = globalThis.fetch
  const state = { calls: [], status: 200, restore: () => { globalThis.fetch = real } }
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) return real(url, init)
    const config = JSON.parse(init.body)
    const input = JSON.parse(config.contents[0].parts[0].text)
    const task = config.systemInstruction.parts[0].text
    state.calls.push({ input, task, config, apiKey: init.headers['x-goog-api-key'], url })
    if (state.status !== 200)
      return Response.json({ error: { code: state.status, status: 'RESOURCE_EXHAUSTED' } }, { status: state.status })
    if (state.refused) return Response.json({ promptFeedback: { blockReason: 'SAFETY' } })
    let text = '## Plant biology\n\nPlants use **sunlight** (p. 1).'
    if (task.includes('Answer the study'))
      text = JSON.stringify({
        supported: input.question !== 'missing',
        answer: 'Chlorophyll absorbs **light**.',
        pages: [2, 999],
      })
    if (task.includes('Generate exactly')) {
      const count = Number(task.match(/Generate exactly (\d+)/)[1])
      const items = Array.from({ length: count }, (_, i) => ({
        question: 'Which pigment absorbs light in example ' + (i + 1) + '?',
        ...(task.includes('multiple choice')
          ? {
              options: ['Chlorophyll', 'Water', 'Starch', 'Oxygen'],
              answer: 'Chlorophyll',
              quote: 'Chlorophyll absorbs light in leaves.',
            }
          : { answer: 'Chlorophyll' }),
      }))
      if (task.includes('multiple choice') && state.quizLimit !== undefined)
        items.length = input.prior.length ? 0 : Math.min(count, state.quizLimit)
      text = JSON.stringify({ items })
    }
    if (state.bad) text = '{"items":[{}]}'
    return Response.json({ candidates: [{
      finishReason: state.incomplete ? 'MAX_TOKENS' : 'STOP',
      content: { role: 'model', parts: [{ thought: true, text: 'discard' }, { text }] },
    }] })
  }
  return state
}
