import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dashFile } from '../dev-dashboard.ts'

test('the residents\' screens get the dashboard page, like the live server', () => {
  for (const p of ['/login', '/register', '/home', '/pickups', '/pickups/42', '/reports', '/reports/new', '/login?next=%2Fhome'])
    assert.equal(dashFile(p), 'index.html', p)
})

test('the dashboard\'s own files are served from under /app/', () => {
  assert.equal(dashFile('/app/assets/index-abc.js'), 'assets/index-abc.js')
  assert.equal(dashFile('/app/manifest.webmanifest?v=1'), 'manifest.webmanifest')
})

test('website pages and tricks are left alone', () => {
  for (const p of ['/', '/about/', '/contact/', '/loginx', '/homepage', '/res/stats', '/app/../../secret', '/app/'])
    assert.equal(dashFile(p), null, p)
})
