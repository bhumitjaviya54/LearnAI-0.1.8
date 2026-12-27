import { webIsCurrent } from './frontend-state.js'
if (!webIsCurrent()) {
  console.log('Building the current LearnAI web app…')
  await import('./build.js')
}
process.env.SERVE_WEB = '1'
process.chdir('backend')
await import('../backend/server.js')
