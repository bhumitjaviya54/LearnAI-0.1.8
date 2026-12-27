import { spawn, execFileSync } from 'node:child_process'
execFileSync(process.execPath, ['prepare.mjs'], { cwd: 'frontend', stdio: 'inherit' })
const api = spawn(process.execPath, ['--watch', 'server.js'], { cwd: 'backend', stdio: 'inherit' })
const web = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
  cwd: 'frontend',
  stdio: 'inherit',
})
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of [api, web]) if (child.exitCode === null) child.kill('SIGTERM')
  process.exitCode = code
}
for (const child of [api, web]) child.on('exit', (code) => stop(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop(0))
