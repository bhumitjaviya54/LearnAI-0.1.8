import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const config = JSON.parse(
  readFileSync(
    new URL('../../frontend/vercel.json', import.meta.url),
    'utf8'
  )
)

test('Vercel routes API requests to Render', () => {
  const { rewrites } = config

  assert.equal(rewrites[0].source, '/api/health')

  assert.match(
    rewrites[0].destination,
    /^https:\/\/[\w-]+\.onrender\.com\/health$/
  )

  const origin = new URL(rewrites[0].destination).origin

  assert.equal(rewrites[1].source, '/api/:path*')

  assert.equal(
    rewrites[1].destination,
    origin + '/api/:path*'
  )

  assert.equal(
    rewrites.at(-1).destination,
    '/index.html'
  )
})