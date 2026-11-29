// On this PC only: lets the website preview open the residents' dashboard (Resident login, Register,
// My dashboard) the same way the live server does (deploy/site/Caddyfile.snippet):
//   /login /register /home /pickups… /reports…  → the dashboard's index.html
//   /app/…                                      → the dashboard's own files
// It serves the built dashboard from apps/resident/dist (build it with: pnpm --filter ./apps/resident build).
import { existsSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import type { Plugin } from 'vite'

const DIST = resolve(import.meta.dirname, '../resident/dist')
const SCREENS = /^\/(login|register|home|pickups(\/.*)?|reports(\/.*)?)$/
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2',
}

/** Which file of the built dashboard answers this address, or null if it is not a dashboard address */
export function dashFile(url: string): string | null {
  const path = decodeURIComponent(url.split(/[?#]/)[0])
  if (SCREENS.test(path)) return 'index.html'
  if (!path.startsWith('/app/')) return null
  const file = path.slice('/app/'.length)
  if (!file || file.split('/').some((part) => part === '..' || part === '')) return null
  return file
}

export function residentDashboard(): Plugin {
  const serve = (req: { url?: string }, res: import('node:http').ServerResponse, next: () => void) => {
    const file = dashFile(req.url ?? '/')
    if (!file) return next()
    const full = resolve(DIST, file)
    if (!existsSync(full)) {
      res.statusCode = file === 'index.html' ? 503 : 404
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end(file === 'index.html' ? 'The residents\' dashboard is not built yet. Run: pnpm --filter ./apps/resident build' : 'Not found')
      return
    }
    res.setHeader('content-type', TYPES[extname(full)] ?? 'application/octet-stream')
    res.setHeader('cache-control', 'no-cache')
    res.end(readFileSync(full))
  }
  return {
    name: 'swas-resident-dashboard',
    configureServer: (server) => { server.middlewares.use(serve) },
    configurePreviewServer: (server) => { server.middlewares.use(serve) },
  }
}
