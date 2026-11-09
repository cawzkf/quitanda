import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import worker from '../worker/index'
import type { Env } from '../worker/http'
import { createD1 } from './d1'
import { migrate } from './migrate'
import { assetHandler } from './assets'
import { backup } from './backup'

/** Self-hosted entry point: the Cloudflare worker unchanged, with SQLite for D1 and a timer for cron. */
function config() {
  const publicOrigin = process.env.QUITANDA_PUBLIC_ORIGIN
  if (!publicOrigin) throw new Error('Set QUITANDA_PUBLIC_ORIGIN, e.g. https://app.example.com')
  const origin = new URL(publicOrigin).origin
  return {
    origin,
    port: Number(process.env.PORT ?? 8787),
    host: process.env.HOST ?? '0.0.0.0',
    dataDir: resolve(process.env.QUITANDA_DATA_DIR ?? './data'),
    assetsDir: resolve(process.env.QUITANDA_ASSETS_DIR ?? './dist'),
    migrationsDir: resolve(process.env.QUITANDA_MIGRATIONS_DIR ?? './migrations'),
    clientIpHeader: process.env.QUITANDA_CLIENT_IP_HEADER?.toLowerCase() || null,
    backupKeep: Number(process.env.QUITANDA_BACKUP_KEEP ?? 14),
  }
}

const settings = config()
mkdirSync(settings.dataDir, { recursive: true })
const sqlite = new DatabaseSync(join(settings.dataDir, 'quitanda.sqlite'))
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
const applied = migrate(sqlite, settings.migrationsDir)
if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`)

/** Called at boot and hourly; it only writes once per day. QUITANDA_BACKUP_KEEP=0 disables it. */
function dailyBackup() {
  if (!(settings.backupKeep > 0)) return
  try {
    const created = backup(sqlite, join(settings.dataDir, 'backups'), settings.backupKeep)
    if (created) console.log(`Backup written: ${created}`)
  } catch (error) {
    console.error('Backup failed', error)
  }
}
dailyBackup()

const assets = assetHandler(settings.assetsDir)
const env: Env = {
  DB: createD1(sqlite),
  ASSETS: { fetch: async (input: RequestInfo) => assets(new Request(input)) } as unknown as Fetcher,
  PLUGGY_CLIENT_ID: process.env.PLUGGY_CLIENT_ID,
  PLUGGY_CLIENT_SECRET: process.env.PLUGGY_CLIENT_SECRET,
  PLUGGY_SANDBOX: process.env.PLUGGY_SANDBOX,
  PLUGGY_WEBHOOK_SECRET: process.env.PLUGGY_WEBHOOK_SECRET,
  QUITANDA_DEMO: process.env.QUITANDA_DEMO,
  QUITANDA_MEUPLUGGY_USERS: process.env.QUITANDA_MEUPLUGGY_USERS,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  MAIL_FROM: process.env.MAIL_FROM,
}

const pending = new Set<Promise<unknown>>()
const execution = {
  waitUntil(promise: Promise<unknown>) {
    const tracked = promise
      .catch((error) => console.error('Background task failed', error))
      .finally(() => pending.delete(tracked))
    pending.add(tracked)
  },
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext

/** The rate limiter keys on CF-Connecting-IP, so it is rebuilt from a trusted source only. */
function clientIp(message: IncomingMessage) {
  const forwarded = settings.clientIpHeader && message.headers[settings.clientIpHeader]
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded
  return value?.split(',')[0].trim() || message.socket.remoteAddress || 'unknown'
}

function toRequest(message: IncomingMessage) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(message.headers))
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value])
      headers.append(name, item)
  headers.set('CF-Connecting-IP', clientIp(message))
  const method = message.method ?? 'GET'
  const hasBody = method !== 'GET' && method !== 'HEAD'
  return new Request(new URL(message.url ?? '/', settings.origin), {
    method,
    headers,
    body: hasBody ? (Readable.toWeb(message) as unknown as ReadableStream) : undefined,
    duplex: 'half',
  } as RequestInit)
}

async function send(response: Response, res: ServerResponse) {
  const headers: Record<string, string | string[]> = {}
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') headers[name] = value
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length) headers['set-cookie'] = cookies
  res.writeHead(response.status, headers)
  if (!response.body) return void res.end()
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) res.write(chunk)
  res.end()
}

const server = createServer(async (message, res) => {
  try {
    await send(await worker.fetch(toRequest(message), env, execution), res)
  } catch (error) {
    console.error('Request failed', error)
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Erro interno.')
  }
})

function runScheduled() {
  dailyBackup()
  const controller = { cron: '0 * * * *', scheduledTime: Date.now(), noRetry() {} }
  worker.scheduled(controller as unknown as ScheduledController, env, execution)
}
const untilNextHour = 3_600_000 - (Date.now() % 3_600_000)
const hourly = setTimeout(() => {
  runScheduled()
  hourly.unref()
  setInterval(runScheduled, 3_600_000).unref()
}, untilNextHour)
hourly.unref()

server.listen(settings.port, settings.host, () =>
  console.log(`Quitanda on http://${settings.host}:${settings.port} as ${settings.origin}`),
)

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  server.close()
  await Promise.race([
    Promise.allSettled(pending),
    new Promise((resolve) => setTimeout(resolve, 10_000)),
  ])
  sqlite.close()
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
