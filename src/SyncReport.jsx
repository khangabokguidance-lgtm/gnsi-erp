// SyncReport.jsx — one read-only report: do Admissions, Students, Fees, Exams and Hostel agree about every student?
// Loads each table in bulk (no per-student queries), runs lib/syncReport.js, and lets an admin open each check and export it.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { getAllStudents } from './studentQueries'
import { fetchAllPages } from './StudyMaterialBridge'
import { buildSyncReport, reportRows } from './lib/syncReport'

const LEVEL = { red: { c: '#b91c1c', bg: '#fee2e2', t: 'Fix' }, amber: { c: '#b45309', bg: '#fef3c7', t: 'Check' }, info: { c: '#1e40af', bg: '#dbeafe', t: 'Note' } }

const csvText = rows => {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0]), q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  return [cols.map(q).join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n')
}

async function loadAll(setStep) {
  setStep('Students…')
  const students = await getAllStudents('id,gcc_no,name,status,course,batch,house,hostel_type,session,deleted_at')
  const page = (label, build) => fetchAllPages(build).then(r => { if (r.error) throw new Error(`${label}: ${r.error.message}`); return r.data })
  setStep('Admissions…')
  const admissions = await page('Admissions', () => supabase.from('admissions').select('gcc_no,applicant_name,status,course,batch,house,hostel_type,session').order('gcc_no', { ascending: true }))
  setStep('Hostel beds…')
  const allocations = await page('Hostel beds', () => supabase.from('hostel_allocations').select('student_id,status,hostel_name,room_number').order('id', { ascending: true }))
  setStep('Fees…')
  const feeGccs = new Set()
  for (const [t, col, f] of [['adm_flat_fees', 'adm_app_id', q => q.eq('paid', true).eq('reverted', false)], ['adm_course_fees', 'adm_app_id', q => q.eq('reverted', false)], ['adm_fee_collections', 'adm_app_id', q => q.eq('reverted', false)]]) {
    const rows = await page('Fees', () => f(supabase.from(t).select(col)).order('id', { ascending: true }))
    for (const r of rows) feeGccs.add(String(parseInt(r[col]) || 0))
  }
  setStep('Exam marks…')
  const marks = await page('Exam marks', () => supabase.from('exam_marks').select('student_id').order('id', { ascending: true }))
  const markStudentIds = new Set(marks.map(m => String(m.student_id)).filter(Boolean))
  return { students, admissions, allocations, feeGccs, markStudentIds }
}

export default function SyncReport() {
  const [state, setState] = useState({ loading: true, step: 'Starting…', error: '', data: null, at: null })
  const [open, setOpen] = useState('')
  const [area, setArea] = useState('All')
  const run = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }))
    try {
      const data = await loadAll(step => setState(s => ({ ...s, step })))
      setState({ loading: false, step: '', error: '', data, at: new Date() })
    } catch (e) { setState(s => ({ ...s, loading: false, error: e.message || 'Could not load the data' })) }
  }, [])
  useEffect(() => { run() }, [run])
  const report = useMemo(() => state.data ? buildSyncReport(state.data) : null, [state.data])
  const areas = useMemo(() => report ? ['All', ...new Set(report.checks.map(c => c.area))] : ['All'], [report])
  const download = () => {
    const text = csvText(reportRows(report))
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = `sync_report_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }
  const card = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 800, color: '#1e3a6e', fontSize: 16 }}>🔗 Sync report — Admissions · Students · Fees · Exams · Hostel</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Read-only. Shows where the modules disagree about the same student. {state.at ? `Checked ${state.at.toLocaleTimeString()}.` : ''}</div>
        </div>
        <select value={area} onChange={e => setArea(e.target.value)} style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #cbd5e1' }}>{areas.map(a => <option key={a}>{a}</option>)}</select>
        <button onClick={run} disabled={state.loading} style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: state.loading ? '#94a3b8' : '#1e3a6e', color: '#fff', fontWeight: 700, cursor: state.loading ? 'wait' : 'pointer' }}>{state.loading ? `⏳ ${state.step}` : '⟳ Check again'}</button>
        <button onClick={download} disabled={!report} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: report ? 'pointer' : 'not-allowed' }}>⬇ Export CSV</button>
      </div>
      {state.error && <div style={{ ...card, color: '#b91c1c', borderColor: '#fecaca' }}>❌ {state.error}</div>}
      {report && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
            <div style={card}><div style={{ fontSize: 12, color: '#64748b' }}>Students checked</div><div style={{ fontSize: 24, fontWeight: 800 }}>{report.totals.students}</div></div>
            {['red', 'amber', 'info'].map(l => <div key={l} style={{ ...card, background: LEVEL[l].bg }}><div style={{ fontSize: 12, color: LEVEL[l].c }}>{LEVEL[l].t}</div><div style={{ fontSize: 24, fontWeight: 800, color: LEVEL[l].c }}>{report.totals[l]}</div></div>)}
          </div>
          {report.checks.filter(c => area === 'All' || c.area === area).map(c => {
            const L = LEVEL[c.level], isOpen = open === c.key
            return (
              <div key={c.key} style={{ ...card, padding: 0, overflow: 'hidden' }}>
                <button onClick={() => setOpen(isOpen ? '' : c.key)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 14, cursor: c.items.length ? 'pointer' : 'default', display: 'flex', gap: 10, alignItems: 'center' }}>
                  <span style={{ background: c.items.length ? L.bg : '#dcfce7', color: c.items.length ? L.c : '#166534', borderRadius: 8, padding: '3px 9px', fontWeight: 800, fontSize: 12 }}>{c.items.length ? c.items.length : '✓'}</span>
                  <span style={{ flex: 1 }}><b style={{ color: '#0f172a' }}>{c.title}</b><br /><span style={{ fontSize: 12, color: '#64748b' }}>{c.area} · {c.why}</span></span>
                  {c.items.length > 0 && <span style={{ color: '#64748b' }}>{isOpen ? '▲' : '▼'}</span>}
                </button>
                {isOpen && (
                  <div style={{ maxHeight: 340, overflow: 'auto', borderTop: '1px solid #e2e8f0' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <tbody>{c.items.slice(0, 500).map((i, k) => <tr key={k} style={{ borderBottom: '1px solid #f1f5f9' }}><td style={{ padding: '7px 12px', whiteSpace: 'nowrap', color: '#64748b' }}>GCC {i.gcc || '—'}</td><td style={{ padding: '7px 12px', fontWeight: 600 }}>{i.name}</td><td style={{ padding: '7px 12px', color: '#475569' }}>{i.detail}</td></tr>)}</tbody>
                    </table>
                    {c.items.length > 500 && <div style={{ padding: 10, fontSize: 12, color: '#64748b' }}>Showing the first 500 of {c.items.length}. Export CSV for all.</div>}
                  </div>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
