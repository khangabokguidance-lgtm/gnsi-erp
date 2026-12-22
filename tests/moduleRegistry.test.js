// Missing-module check: every file an import points to exists, every permission-matrix module has a screen, and every
// module the Add/Edit/Delete switch enforces is really wired in App.jsx.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ENFORCED_MODULES } from '../src/lib/crudEnforce.js'

const root = path.resolve(import.meta.dirname, '..')
const read = p => fs.readFileSync(path.join(root, p), 'utf8')
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
const EXT = ['', '.js', '.jsx', '.mjs', '.json', '.css', '/index.js', '/index.jsx']

test('every relative import points at a file that exists', () => {
  const missing = []
  for (const f of walk(path.join(root, 'src')).filter(f => /\.(jsx?|mjs)$/.test(f))) {
    const code = fs.readFileSync(f, 'utf8')
    for (const m of code.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const base = path.resolve(path.dirname(f), m[1].split('?')[0])
      if (!EXT.some(x => fs.existsSync(base + x) && fs.statSync(base + x).isFile())) missing.push(`${path.relative(root, f)} → ${m[1]}`)
    }
  }
  assert.deepEqual(missing, [], 'imports that point at nothing:\n' + missing.join('\n'))
})

test('every module in the permission matrix has a screen in the app', () => {
  const admin = read('src/AdminPage.jsx')
  const start = admin.indexOf('const ALL_MODULES = ['), end = admin.indexOf('\n]', start)
  const keys = [...admin.slice(start, end).matchAll(/key:\s*'([a-z0-9_]+)'/g)].map(m => m[1])
  assert.ok(keys.length > 30, 'could not read the module list')
  const app = read('src/App.jsx') + read('src/moduleHubs.js')
  const orphans = keys.filter(k => !new RegExp(`['"]${k}['"]|\\b${k}\\s*:`).test(app))
  assert.deepEqual(orphans, [], 'permission rows with no screen: ' + orphans.join(', '))
})

test('modules enforced by the Add/Edit/Delete switch exist in the matrix and in App.jsx', () => {
  const admin = read('src/AdminPage.jsx'), app = read('src/App.jsx')
  for (const k of ENFORCED_MODULES) {
    assert.match(admin, new RegExp(`key:\\s*'${k}'`), `${k} is missing from the permission matrix`)
    assert.match(app, new RegExp(`\\n\\s+${k}:\\s+guard\\(`), `${k} is not wrapped in guard() in App.jsx`)
  }
})
