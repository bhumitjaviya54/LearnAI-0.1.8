import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { webIsCurrent, recordWebBuild } from './frontend-state.js'

test('A previous build, edited login source or overwritten entry requires a new build', () => {
  const root = mkdtempSync(join(tmpdir(), 'learnai-build-'))
  const cwd = process.cwd()
  try {
    process.chdir(root)
    for (const dir of ['dist/assets', 'src', 'public']) mkdirSync('frontend/' + dir, { recursive: true })
    for (const name of ['prepare.mjs', 'vite.config.js', 'package.json', 'package-lock.json', 'index.html',
      'src/Auth.jsx', 'public/mark.svg', 'dist/index.html', 'dist/assets/main.js']) {
      writeFileSync('frontend/' + name, 'fixture')
    }
    assert.equal(webIsCurrent(), false)
    recordWebBuild()
    assert.equal(webIsCurrent(), true)
    writeFileSync('frontend/src/Auth.jsx', 'new authentication form')
    assert.equal(webIsCurrent(), false)
    recordWebBuild()
    assert.equal(webIsCurrent(), true)
    writeFileSync('frontend/dist/index.html', 'older entry point')
    assert.equal(webIsCurrent(), false)
    recordWebBuild()
    rmSync('frontend/dist/assets/main.js')
    assert.equal(webIsCurrent(), false)
  } finally {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  }
})
