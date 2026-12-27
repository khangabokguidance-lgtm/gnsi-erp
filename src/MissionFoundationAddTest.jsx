// MissionFoundationAddTest.jsx — admin: add one test on any date, a past one that is missing from the list included. The test gets its papers
// straight away (without papers no marks can be entered), then Marks entry opens on it.
import { useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { BATCHES, newTestPlan, freeTestNo } from './missionFoundationData'

const day = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

export default function AddTestCard({ tests, allPapersByTest, today, me, flash, audit, onAdded, note = '' }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  const [f, setF] = useState({ title: '', date: '', no: '', batches: null, source: null })
  const withPapers = tests.filter(t => (allPapersByTest[t.id] || []).some(p => !p.class_name))
  const batches = f.batches || BATCHES, source = f.source ?? (withPapers[0]?.id || ''), no = f.no === '' ? freeTestNo(tests) : f.no
  const { error, test, papers } = newTestPlan({ title: f.title, date: f.date, no, batches, tests, source: tests.find(t => t.id === source), sourcePapers: allPapersByTest[source] || [], today })
  const past = !!f.date && f.date <= today
  const set = patch => setF(o => ({ ...o, ...patch }))

  const add = async () => {
    if (error) return flash(error, true)
    setBusy(true)
    const made = await supabase.from('mission_foundation_tests').insert({ ...test, updated_by: me }).select('id').single()
    if (made.error) { setBusy(false); return flash('Not added: ' + made.error.message, true) }
    const res = await supabase.from('mission_foundation_papers').insert(papers.map(p => ({ ...p, test_id: made.data.id, updated_by: me })))
    if (res.error) {
      await supabase.from('mission_foundation_tests').delete().eq('id', made.data.id)   // a test without papers cannot take marks
      setBusy(false); return flash('Not added: ' + res.error.message, true)
    }
    setBusy(false); setOpen(false); setF({ title: '', date: '', no: '', batches: null, source: null })
    audit?.('test_add', test.title, { test_no: test.test_no, test_date: test.test_date })
    flash(`${test.title} added.${past ? ' Now enter its marks.' : ''}`)
    onAdded?.(made.data.id, past)
  }

  return (
    <PremiumCard title="Add a test" subtitle="Add one test on any date, such as an earlier test that is missing from the list"
      right={<button type="button" className={'px-btn ' + (open ? 'ghost' : 'gold')} aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? 'Close' : '＋ Add a test'}</button>}>
      {open ? <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
          <label>Test name<input className="px-input" value={f.title} placeholder="Knowledge Based Test I" onChange={e => set({ title: e.target.value })} /></label>
          <label>Date of the test<input className="px-input" type="date" value={f.date} onChange={e => set({ date: e.target.value })} /></label>
          <label>Test number<input className="px-input" type="number" min="1" value={no} onChange={e => set({ no: e.target.value })} /></label>
          {withPapers.length > 0 && <label>Same subjects and marks as<select className="px-input" value={source} onChange={e => set({ source: e.target.value })}>{withPapers.map(t => <option key={t.id} value={t.id}>{t.title || 'Test ' + t.test_no} · {day(t.test_date)}</option>)}</select></label>}
        </div>
        <div role="group" aria-label="Batches" style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>{BATCHES.map(b => <label key={b} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={batches.includes(b)} onChange={() => set({ batches: batches.includes(b) ? batches.filter(x => x !== b) : [...batches, b] })} />{b}</label>)}</div>
        <div style={{ color: PX.sub, fontSize: 13.5 }}>{past ? 'This date has come, so the test is added as Conducted with its papers marked Approved, and Marks entry opens for it.' : 'You can change its chapters, questions, marks and setters afterwards.'} Report cards list the tests in date order.{note && <> <b>{note}</b></>}</div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="px-btn gold" disabled={busy || !!error} onClick={add}>{busy ? 'Adding…' : past ? 'Add test and enter marks' : 'Add test'}</button>
          {error && (f.title || f.date) && <span role="status" style={{ color: PX.bad, fontSize: 13.5, fontWeight: 700 }}>{error}</span>}
        </div>
      </div> : <div style={{ color: PX.sub }}>Its subjects and full marks are copied from another test, so marks can be entered at once.</div>}
    </PremiumCard>
  )
}
