import { cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const pdf = dirname(dirname(fileURLToPath(import.meta.resolve('pdfjs-dist'))))
for (const name of ['cmaps', 'wasm', 'standard_fonts']) {
  mkdirSync('public/' + name, { recursive: true })
  cpSync(join(pdf, name), 'public/' + name, { recursive: true })
}
