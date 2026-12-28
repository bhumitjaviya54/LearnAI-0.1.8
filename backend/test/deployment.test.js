import { test } from 'node:test'
import assert from 'node:assert/strict'
import config from '../../frontend/vercel.json' with { type: 'json' }
import { spawnSync } from 'node:child_process'
test('Vercel proxies health and API before the SPA with trusted HTTPS and a protected frontend', () => {
  const [health, api, spa] = config.rewrites
  assert.match(health.destination, /^https:\/\/[a-z0-9-]+\.onrender\.com\/health$/)
  assert.equal(health.source, '/api/health')
  assert.equal(api.source, '/api/:path*')
  assert.equal(api.destination, new URL(health.destination).origin + '/api/:path*')
  assert.equal(spa.destination, '/index.html')
  const policy = config.headers[0].headers.find(h => h.key === 'Content-Security-Policy').value
  assert.match(policy, /frame-ancestors 'none'/)
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval' https:\/\/accounts.google.com\/gsi\/client;/)
  assert.ok(!policy.includes("'unsafe-eval'"))
})
test('Vercel rejects direct browser calls to a localhost override', () => {
  const result = spawnSync(process.execPath, ['vite.config.js'], {
    cwd: new URL('../../frontend/', import.meta.url),
    env: { ...process.env, VERCEL: '1', VITE_API_BASE_URL: 'http://localhost:5000/api' },
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Use \/api for VITE_API_BASE_URL/)
})
