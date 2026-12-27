import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

for (const cwd of ['backend', 'frontend']) {
  execFileSync(process.execPath, [process.env.npm_execpath, 'ci'], { cwd, stdio: 'inherit' })
  const file = cwd + '/.env'
  if (existsSync(file)) continue
  const template = readFileSync(file + '.example', 'utf8')
  writeFileSync(
    file,
    template.replace(/^JWT_SECRET=$/m, 'JWT_SECRET=' + randomBytes(48).toString('hex')),
    { flag: 'wx', mode: 0o600 },
  )
}
console.log('Setup complete. Set MONGO_URI, GEMINI_API_KEY, GOOGLE_CLIENT_ID and Brevo, Resend or SMTP settings in backend/.env. See START-HERE.txt, then run npm start.')
