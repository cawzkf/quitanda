import { readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

/** Reads the global block of a Cloudflare _headers file so both hosts send the same security headers. */
export function globalHeaders(directory: string): Record<string, string> {
  let text = ''
  try {
    text = readFileSync(join(directory, '_headers'), 'utf8')
  } catch {
    return {}
  }
  const headers: Record<string, string> = {}
  let inGlobal = false
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    if (!/^\s/.test(line)) {
      inGlobal = line.trim() === '/*'
      continue
    }
    const separator = line.indexOf(':')
    if (inGlobal && separator > 0)
      headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim()
  }
  return headers
}

/** Static files with single-page fallback; hashed assets are cached for a year, the shell never. */
export function assetHandler(directory: string) {
  const root = normalize(directory + sep)
  const headers = globalHeaders(directory)
  const fileAt = (pathname: string) => {
    const file = normalize(join(root, decodeURIComponent(pathname)))
    if (!file.startsWith(root)) return null
    try {
      return statSync(file).isFile() ? file : null
    } catch {
      return null
    }
  }
  return (request: Request): Response => {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response('Method Not Allowed', { status: 405, headers })
    const { pathname } = new URL(request.url)
    let file: string | null
    try {
      file = fileAt(pathname)
    } catch {
      return new Response('Bad Request', { status: 400, headers })
    }
    const fallback = !file && !extname(pathname)
    if (fallback) file = fileAt('/index.html')
    if (!file) return new Response('Not Found', { status: 404, headers })
    const immutable = pathname.startsWith('/assets/') && !fallback
    return new Response(request.method === 'HEAD' ? null : readFileSync(file), {
      headers: {
        ...headers,
        'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    })
  }
}
