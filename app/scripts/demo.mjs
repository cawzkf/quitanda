// Demonstration instance: its own local database and only Pluggy's fictitious banks.
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
const ui = process.env.QUITANDA_DEMO_UI_PORT ?? '5174'
const api = process.env.QUITANDA_DEMO_API_PORT ?? '8788'
const persist = ['--persist-to', '.wrangler/demo']
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' }
const initialized = spawnSync(
  process.execPath,
  [wrangler, 'd1', 'migrations', 'apply', 'quitanda', '--local', ...persist],
  { cwd: root, stdio: 'inherit', env: { ...env, CI: '1' } },
)
if (initialized.status !== 0) process.exit(initialized.status ?? 1)
const children = [
  spawn(
    process.execPath,
    [
      wrangler,
      'dev',
      '--port',
      api,
      '--inspector-port',
      '9230',
      '--assets',
      './public',
      ...persist,
      '--var',
      'QUITANDA_DEMO:true',
    ],
    { cwd: root, stdio: 'inherit', env },
  ),
  spawn(process.execPath, [vite, '--host', '127.0.0.1'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      QUITANDA_UI_PORT: ui,
      QUITANDA_API_PORT: api,
      VITE_QUITANDA_DEMO: '1',
    },
  }),
]
console.log(`\nQuitanda demonstração: http://localhost:${ui}/\n`)
let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exitCode = code
}
for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message)
    stop(1)
  })
  child.on('exit', (code) => stop(code ?? 0))
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
