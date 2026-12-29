// Run through npm run test:browser after installing both packages and Chromium.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import express from 'express'
import deployment from '../../frontend/vercel.json' with { type: 'json' }
import mongoose from 'mongoose'
import { chromium } from 'playwright-core'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { pdf, stubGemini } from './fixtures.js'
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url))
// Exercise a clean same-origin build, matching the Vercel /api rewrite.
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  cwd: frontend,
  stdio: 'inherit',
  env: { ...process.env, VITE_API_BASE_URL: '/api' },
})
const db = await MongoMemoryReplSet.create({
  binary: { version: '7.0.24' },
  replSet: {
    count: 1,
    args:
      process.platform === 'win32'
        ? []
        : ['--nounixsocket', '--setParameter', 'diagnosticDataCollectionEnabled=false'],
  },
})
const stub = stubGemini()
let server, browser
try {
  const site = express()
  server = site.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  Object.assign(process.env, {
    SERVE_WEB: '1',
    NODE_ENV: 'test',
    MONGO_URI: db.getUri(),
    JWT_SECRET: randomBytes(36).toString('hex'),
    CLIENT_URL: origin,
    GOOGLE_CLIENT_ID: 'browser.apps.googleusercontent.com',
    MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'test-only', BREVO_FROM: 'reset@example.org',
    GEMINI_MODEL: 'gemini-test-model',
    GEMINI_API_KEY: 'test',
    TRUST_PROXY: '0',
    MAX_PDF_MB: '15',
  })
  const app = (await import('../app.js')).default
  await (await import('../config/index.js')).connect()
  const { googleClient } = await import('../services/account.js')
  let secondIdentity = false
  googleClient.verifyIdToken = async ({ idToken }) => ({ getPayload: () => ({
    sub: secondIdentity ? 'new-browser-id' : 'test-browser-id', name: 'Test Student', email_verified: true,
    email: secondIdentity ? 'new-browser@example.org' : 'browser@example.org', nonce: idToken,
  }) })
  const geminiFetch = globalThis.fetch
  let message
  globalThis.fetch = async (url, init) => {
    if (String(url) !== 'https://api.brevo.com/v3/smtp/email') return geminiFetch(url, init)
    assert.equal(init.headers['api-key'], 'test-only')
    const body = JSON.parse(init.body)
    assert.deepEqual(body.to, [{ email: 'browser@example.org' }])
    message = body.textContent
    return Response.json({ messageId: 'test-accepted' }, { status: 201 })
  }
  // Serve the actual Vercel policy on HTML and assets, retaining Express for API calls.
  const assets = express.static(frontend + 'dist')
  site.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    for (const { key, value } of deployment.headers[0].headers) res.set(key, value)
    assets(req, res, () => res.sendFile(frontend + 'dist/index.html'))
  })
  site.use(app)
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--disable-gpu'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  // Simulate the external widget. All application routes and session cookies are real.
  await page.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `window.google = { accounts: { id: {
      initialize(data) {
        if (this.settings) throw Error('Google initialized more than once')
        this.settings = data
      },
      renderButton(el, opts) {
        if (opts.text !== 'continue_with') throw Error('Wrong button')
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.textContent = 'Continue with Google'
        btn.className = 'btn secondary w-full'
        btn.onclick = () => this.settings.callback({ credential: this.settings.nonce })
        el.appendChild(btn)
      }
    } } }`,
  }))
  const errors = []
  let deniedCount = 0, noQuestions = 0
  page.on('console', msg => {
    if (msg.type() === 'error' && /Content Security Policy|violates the following/i.test(msg.text()))
      errors.push(msg.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (r.status() === 422 && r.url() === origin + '/api/ai/generate-quiz') {
      noQuestions++
      return
    }
    if (r.status() === 403 && r.url() === origin + '/api/auth/google') {
      deniedCount++
      return
    }
    if (r.status() >= 400 && r.status() !== 401) errors.push(r.status() + ' ' + r.url())
  })
  page.setDefaultTimeout(50000)
  const button = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const nav = (name) => page.getByRole('navigation').getByText(name, { exact: true }).click()
  const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value)
  const dialog = (name) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  const width = async () => {
    // Wait for ResizeObserver and React to commit the new chart dimensions.
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, {
      timeout: 2000,
    })
    const overflow = await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(document.documentElement.scrollWidth - innerWidth)),
          ),
        ),
    )
    assert.ok(overflow <= 0, 'Unexpected horizontal overflow of ' + overflow + ' pixels')
  }
  let startupRequests = 0
  const startup = Promise.withResolvers()
  await page.route(origin + '/api/auth/profile', async route => {
    if (++startupRequests === 1) return route.abort()
    await startup.promise
    await route.continue()
  })
  await page.goto(origin + '/')
  await page.getByText(/retry automatically/).waitFor()
  await fill('email', 'typing@example.org')
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
  assert.ok(await signIn.isDisabled())
  assert.equal(await page.getByRole('navigation').count(), 0)
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
    .some(entry => /\/assets\/(reader|charts)-/.test(entry.name))), false)
  await button('Change theme')
  await button('Change theme')
  startup.resolve()
  await page.getByText(/retry automatically/).waitFor({ state: 'hidden' })
  assert.equal(startupRequests, 2)
  assert.ok(await signIn.isEnabled())
  assert.equal(await page.locator('input[name=email]').inputValue(), 'typing@example.org')
  await button('Continue with Google')
  await page.getByRole('alert').filter({ hasText: 'Create an account first' }).waitFor()
  assert.equal(deniedCount, 1)
  await page.getByRole('link', { name: 'Create an account', exact: true }).click()
  await page.getByTestId('build-version').waitFor()
  await page.getByText('OR', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Continue with Google' }).waitFor()
  await fill('name', 'Test Student')
  await fill('email', 'browser@example.org')
  await fill('password', 'browser_test_1')
  await page.setViewportSize({ width: 360, height: 800 })
  await width()
  await button('Send code')
  await page.getByText(/newest code/).waitFor()
  await width()
  await page.setViewportSize({ width: 1440, height: 960 })
  await fill('emailCode', message.match(/^\d{8}$/m)[0])
  await fill('confirmPassword', 'browser_test_1')
  await button('Create account')
  await page.getByText('Quick actions').waitFor()
  // A returning user still reaches the requested private URL after a slow profile check.
  const resume = Promise.withResolvers()
  await page.route(origin + '/api/auth/profile', async route => {
    await resume.promise
    await route.continue()
  }, { times: 1 })
  await page.goto(origin + '/?resume=1')
  await page.getByText(/retry automatically/).waitFor()
  assert.equal(await page.getByRole('navigation').count(), 0)
  resume.resolve()
  await page.getByText('Quick actions').waitFor()
  assert.equal(page.url(), origin + '/?resume=1')
  await width()
  await button('Upload document')
  const bytes = await pdf()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'biology.pdf', mimeType: 'application/pdf', buffer: bytes })
  await dialog('Upload document')
  await page.locator('#root canvas').waitFor()
  await button('Next page')
  await button('What are the most important topics?')
  await button('Page 2')
  await page.getByText('Gemini', { exact: true }).waitFor()
  assert.equal(await page.locator('.workspace [aria-label="AI provider"]').count(), 0)
  await button('AI Actions')
  await button('Generate summary')
  await button('Save note')
  await page.getByText('Saved', { exact: true }).waitFor()
  await page.getByLabel('Concept', { exact: true }).fill('Plants')
  await button('Explain concept')
  await page
    .locator('select option')
    .filter({ hasText: 'Plants' })
    .first()
    .waitFor({ state: 'attached' })
  assert.equal(stub.calls.length, 3)
  await button('Flashcards')
  await button('Generate flashcards')
  await dialog('Generate flashcards')
  await button('Reveal answer')
  await button('Add to favorites')
  await page.getByRole('button', { name: 'Remove favorite' }).waitFor()
  await button('Mark learned')
  await page.getByText(/Card 2 of/).waitFor()
  await button('Close')
  await nav('Favorites')
  await page.getByText('Study set', { exact: true }).waitFor()
  await nav('Quizzes')
  await button('Create quiz')
  stub.quizLimit = 0
  await fill('topic', 'Plants')
  await page.locator('select[name=count]').selectOption('10')
  await dialog('Create quiz')
  await page.getByRole('dialog').getByText(/No questions could be verified/).waitFor()
  assert.equal(noQuestions, 1)
  assert.equal(await page.locator('input[name=topic]').inputValue(), 'Plants')
  stub.quizLimit = 3
  await dialog('Create quiz')
  await page.getByText(/We could verify 3 of 10/).waitFor()
  await page.getByText(/Set a 3-minute timer/).waitFor()
  await button('Begin quiz')
  assert.equal(stub.calls.length, 8)
  assert.ok(
    stub.calls.every(
      (c) =>
        c.url.endsWith('/gemini-test-model:generateContent') && c.apiKey === 'test',
    ),
  )
  await page.locator('.option').first().click()
  await button('Submit quiz')
  await dialog('Submit')
  await page.locator('.ring').waitFor()
  assert.equal(await page.locator('.ring').textContent(), '33%')
  await nav('Dashboard')
  await page.getByText('Quick actions').waitFor()
  assert.deepEqual(await page.locator('.stat strong').allTextContents(), ['1', '10', '1', '33%'])
  await page.setViewportSize({ width: 390, height: 844 })
  await width()
  await button('Continue learning')
  await page.locator('#root canvas').waitFor()
  assert.equal(await page.getByLabel('Page number').inputValue(), '2')
  await width()
  await button('Learning tools')
  await page.getByRole('button', { name: 'Page 2' }).waitFor()
  await width()
  await button('Dark mode')
  await button('Open navigation')
  await nav('Profile')
  await page.locator('#profile').waitFor()
  await page.reload()
  await page.locator('#profile').waitFor()
  await width()
  await page.getByRole('main').getByRole('button', { name: 'Log out' }).click()
  await page.getByText('Welcome back', { exact: true }).waitFor()
  await width()
  await page.getByText('Forgot password?', { exact: true }).waitFor()
  await page.getByText('OR', { exact: true }).waitFor()
  await button('Continue with Google')
  await page.getByText('Connect Google', { exact: true }).waitFor()
  await fill('password', 'browser_test_1')
  await button('Connect and sign in')
  await page.locator('#profile').waitFor()
  await page.getByText(/Connected to Google/).waitFor()
  await page.getByRole('main').getByRole('button', { name: 'Log out' }).click()
  await page.getByText('Forgot password?', { exact: true }).click()
  await fill('email', 'browser@example.org')
  await button('Send reset link')
  await page.getByText('Check your inbox', { exact: true }).waitFor()
  await width()
  const link = message.split('\n').find(line => line.startsWith(origin + '/reset-password#'))
  assert.ok(link)
  await page.goto(link)
  await fill('newPassword', 'new-study-password')
  await fill('confirmPassword', 'new-study-password')
  await width()
  await button('Save password')
  await page.getByText('Password saved', { exact: true }).waitFor()
  await page.getByText('Back to sign in', { exact: true }).click()
  await fill('email', 'browser@example.org')
  await fill('password', 'new-study-password')
  await button('Sign in')
  await page.getByText('Quick actions').waitFor()
  secondIdentity = true
  await page.context().clearCookies()
  await page.goto(origin + '/register')
  await button('Continue with Google')
  await page.getByText('Finish registration', { exact: true }).waitFor()
  assert.equal(await page.locator('input[name=email]').inputValue(), 'new-browser@example.org')
  await width()
  await fill('password', 'student_pass_1')
  await fill('confirmPassword', 'student_pass_1')
  await button('Create account')
  await page.getByText('Quick actions').waitFor()
  await page.context().clearCookies()
  await page.goto(origin + '/login')
  await fill('email', 'new-browser@example.org')
  await fill('password', 'student_pass_1')
  await button('Sign in')
  await page.getByText('Quick actions').waitFor()
  await page.context().clearCookies()
  await page.goto(origin + '/login')
  await button('Continue with Google')
  await page.getByText('Quick actions').waitFor()
  assert.equal(deniedCount, 1)
  assert.deepEqual(errors, [])
  console.log('Desktop, mobile, database and simulated Gemini, Google sign-in and email checks passed.')
} finally {
  await browser?.close()
  server?.close()
  stub.restore()
  await mongoose.disconnect()
  await db.stop()
}
