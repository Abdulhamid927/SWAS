// Checks the go-live files in deploy/site for the mistakes that would strand residents or break email:
// the new dashboard build must stay reachable at resident.swaswaste.com until swaswaste.com works,
// the forwards come later and are temporary, the rollback restores the files, and email records are checked.
// (DEPLOY_DIR can point at another copy of the folder, e.g. an older version, to see these fail.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = process.env.DEPLOY_DIR ?? fileURLToPath(new URL('../../../deploy/site', import.meta.url))
const read = (name: string) => (existsSync(join(DIR, name)) ? readFileSync(join(DIR, name), 'utf8') : '')
/** The text of one top-level `host { … }` block in a Caddyfile */
function block(caddy: string, host: string): string {
  const start = caddy.search(new RegExp(`^${host.replace(/\./g, '\\.')} \\{`, 'm'))
  if (start < 0) return ''
  const end = caddy.indexOf('\n}', start)
  return caddy.slice(start, end + 2)
}

test('phase A keeps resident.swaswaste.com serving the new dashboard files under /app/', () => {
  const r = block(read('Caddyfile.snippet'), 'resident.swaswaste.com')
  assert.ok(r, 'phase-A snippet has a resident.swaswaste.com block')
  assert.match(r, /handle_path \/app\/\*/, 'resident block serves /app/*')
  assert.match(r, /reverse_proxy 127\.0\.0\.1:3001/, 'resident block still reaches the API')
  assert.doesNotMatch(r, /https:\/\/swaswaste\.com/, 'no forward to swaswaste.com in phase A')
})

test('phase B forwards are separate and temporary', () => {
  const f = read('Caddyfile.resident-forward.snippet')
  assert.match(block(f, 'resident.swaswaste.com'), /redir \/sign-in https:\/\/swaswaste\.com\/login/)
  assert.doesNotMatch(f, /^\s*redir .*permanent/m, 'resident forwards are not permanent')
})

test('go-live backs up and restores the resident files, and publishes right after phase A', () => {
  const g = read('GO-LIVE.md')
  assert.match(g, /cp -a \/srv\/swas\/resident \/root\/backups\/resident\.before-site/)
  assert.match(g, /cp -a \/root\/backups\/resident\.before-site \/srv\/swas\/resident/)
  assert.ok(g.indexOf('Caddyfile.snippet') > 0 && g.indexOf('Caddyfile.snippet') < g.indexOf('swas-update 2>&1'), 'Caddy phase A comes before running swas-update')
  assert.ok(g.indexOf('Caddyfile.resident-forward.snippet') > g.indexOf('## 7.'), 'forwards only after the checks after DNS')
})

test('go-live checks HTTPS only after DNS, without -k', () => {
  const g = read('GO-LIVE.md')
  assert.doesNotMatch(g, /curl -s?k|--resolve/, 'no certificate-less checks')
})

test('go-live checks the email records before DNS moves', () => {
  const g = read('GO-LIVE.md')
  const before = g.slice(0, g.indexOf('Then change **only** these two records'))
  for (const want of [/MX[^\n]*mail\.swaswaste\.com/, /SPF[^\n]*ip4:82\.38\.4\.100/, /`smtp`, `pop`, `imap`/, /mail\.swaswaste\.com\*\*/])
    assert.match(before, want)
  assert.match(g, /\*\*from\*\* the company mailbox/, 'an outgoing email test')
})
