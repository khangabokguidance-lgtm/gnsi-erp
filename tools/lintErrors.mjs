// lintErrors.mjs — fails only on lint findings that crash or break a screen (undefined names, hooks called wrongly, duplicate keys…).
// The project has ~1,800 style warnings that are not worth blocking a change for; these few rules are.
import { execFileSync } from 'node:child_process'
const BLOCK = new Set(['no-undef', 'react-hooks/rules-of-hooks', 'no-dupe-keys', 'no-dupe-args', 'no-dupe-class-members', 'no-const-assign', 'no-redeclare',
  'no-unreachable', 'no-func-assign', 'no-import-assign', 'no-self-assign', 'no-cond-assign', 'no-dupe-else-if', 'use-isnan', 'valid-typeof', 'no-unsafe-finally', 'getter-return'])
let out
try { out = execFileSync('npx', ['eslint', 'src', 'api', 'tools', '-f', 'json'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }) }
catch (e) { out = e.stdout }   // eslint exits non-zero when it finds anything; the JSON is still on stdout
const bad = []
for (const f of JSON.parse(out || '[]')) for (const m of f.messages) {
  if (m.fatal || BLOCK.has(m.ruleId)) bad.push(`${f.filePath.replace(process.cwd() + '/', '')}:${m.line}  ${m.ruleId || 'parse error'}  ${m.message}`)
}
if (bad.length) { console.error(`✖ ${bad.length} problem(s) that break a screen:\n` + bad.join('\n')); process.exit(1) }
console.log('✓ no undefined names, misused hooks or duplicate keys')
