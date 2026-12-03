import test from 'node:test'
import assert from 'node:assert/strict'
import { insertDroppingMissing } from '../src/lib/noticeInsert.js'

const fake = missing => { const calls = []; return { calls, insert: async row => { calls.push({ ...row }); const bad = missing.find(c => c in row); return bad ? { error: { message: `Could not find the '${bad}' column of 'notices' in the schema cache` } } : { error: null } } } }

test('leaves out the columns the table does not have and posts the rest', async () => {
  const f = fake(['attachment_url', 'template_name'])
  const r = await insertDroppingMissing(f.insert, { title: 'T', attachment_url: '', template_name: 'x', audience: 'Staff' })
  assert.equal(r.error, null); assert.deepEqual(r.dropped, ['attachment_url', 'template_name'])
  assert.deepEqual(f.calls.at(-1), { title: 'T', audience: 'Staff' })
})

test('other errors are returned untouched; nothing missing posts at once', async () => {
  const bad = await insertDroppingMissing(async () => ({ error: { message: 'permission denied' } }), { a: 1 })
  assert.equal(bad.error.message, 'permission denied'); assert.deepEqual(bad.dropped, [])
  const f = fake([]); const ok = await insertDroppingMissing(f.insert, { a: 1 })
  assert.equal(ok.error, null); assert.equal(f.calls.length, 1)
  const odd = await insertDroppingMissing(async () => ({ error: { message: "Could not find the 'zzz' column of 'notices'" } }), { a: 1 })
  assert.match(odd.error.message, /zzz/)             // a column we did not send: give up, do not loop
})
