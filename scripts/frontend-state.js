// The combined server uses /api. A standalone Vite build may target a different API.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const stamp = 'frontend/dist/.learnai-build'
function addTree(hash, path) {
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path).sort()) addTree(hash, join(path, entry))
    return
  }
  const name = relative('frontend', path).split(sep).join('/')
  const bytes = readFileSync(path)
  hash.update(JSON.stringify([name, bytes.length])).update(bytes)
}
function fingerprint() {
  const hash = createHash('sha256').update('LearnAI web /api v1')
  for (const path of ['src', 'index.html', 'public/mark.svg', 'prepare.mjs',
    'vite.config.js', 'package.json', 'package-lock.json', 'dist/index.html', 'dist/assets']) {
    addTree(hash, join('frontend', path))
  }
  return hash.digest('hex')
}
export function webIsCurrent() {
  try {
    return readFileSync(stamp, 'utf8') === fingerprint()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}
export function recordWebBuild() {
  writeFileSync(stamp, fingerprint())
}
