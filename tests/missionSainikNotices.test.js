import test from 'node:test'
import assert from 'node:assert/strict'
import { liveNotices, newestFirst, unseenOf, seenKey, readSeen, writeSeen, excerpt, SAINIK_AUDIENCES } from '../src/lib/missionSainikNotices.js'

const n = (id, o = {}) => ({ id, status: 'Published', audience: 'All', publish_date: '2026-12-01', expiry_date: '', pinned: false, created_at: `2026-12-0${id}T10:00:00Z`, ...o })

test('liveNotices: published, started, not expired, for staff; pinned first then newest', () => {
  const rows = [n(1), n(2, { audience: 'Students' }), n(3, { status: 'Draft' }), n(4, { expiry_date: '2026-12-02' }), n(5, { publish_date: '2026-12-20' }), n(6, { audience: 'Staff' }), n(7, { pinned: true, created_at: '2026-12-01T01:00:00Z' })]
  assert.deepEqual(liveNotices(rows, '2026-12-05').map(x => x.id), [7, 6, 1])
  assert.deepEqual(liveNotices(rows, '2026-12-02').map(x => x.id), [7, 6, 4, 1])      // the expiry day itself still counts
  assert.deepEqual(SAINIK_AUDIENCES, ['All', 'Staff', 'Teachers'])
  assert.deepEqual(liveNotices(null, '2026-12-05'), [])
})

test('unseen notices and the newest one', () => {
  const list = [n(1), n(2), n(3)]
  assert.deepEqual(unseenOf(list, new Set(['2'])).map(x => x.id), [1, 3])
  assert.equal(newestFirst(list)[0].id, 3)
  assert.deepEqual(unseenOf(list, new Set(['1', '2', '3'])), [])
})

test('seen list is kept per person and survives bad storage', () => {
  const store = new Map(), st = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  const k = seenKey({ email: 'A@B.com' })
  assert.equal(k, 'ms:notices-seen:a@b.com')
  assert.equal(readSeen(k, st).size, 0)
  writeSeen(k, new Set(['1', 2]), st)
  assert.deepEqual([...readSeen(k, st)], ['1', '2'])
  store.set(k, '{not json'); assert.equal(readSeen(k, st).size, 0)
  assert.equal(readSeen(k, null).size, 0)
})

test('excerpt', () => {
  assert.equal(excerpt('a   b\n c'), 'a b c')
  assert.equal(excerpt('x'.repeat(300), 50).length, 50)
  assert.equal(excerpt(null), '')
})

test('a notice without an audience column is for everyone', () => {
  assert.deepEqual(liveNotices([{ id: 1, status: 'Published', created_at: '2026-12-01' }], '2026-12-05').map(x => x.id), [1])
})
