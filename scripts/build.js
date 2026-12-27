import { recordWebBuild } from './frontend-state.js'
import { execFileSync } from 'node:child_process'
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  cwd: 'frontend',
  stdio: 'inherit',
  env: { ...process.env, VITE_API_BASE_URL: '/api' },
})
recordWebBuild()
