// ParentLoginCheck.jsx — Admin → Parent Login. Lists the active students who cannot sign in to the Parents Portal (GCC No. + contact
// number) so the office can fix the number before parents try. Read-only; fix a number in Students (edit the student's guardian phone).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getActiveStudents } from './studentQueries'
import { getInstitute } from './systemSettings'
import { buildLoginCheck, REASONS } from './lib/parentLoginCheck'

const card = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }
const csvText = rows => {
  if (!rows.length) return ''
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, cols = Object.keys(rows[0])
  return [cols.map(q).join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n')
}

export default function ParentLoginCheck() {
  const [state, setState] = useState({ loading: true, error: '', students: [], at: null })
  const [filter, setFilter] = useState('all'), [q, setQ] = useState('')
  const run = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }))
    try { setState({ loading: false, error: '', students: await getActiveStudents('*'), at: new Date() }) }
    catch (e) { setState(s => ({ ...s, loading: false, error: e.message || 'Could not load students' })) }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads on mount
  useEffect(() => { run() }, [run])

  const report = useMemo(() => buildLoginCheck({ students: state.students, office: [getInstitute().phone].filter(Boolean) }), [state.students])
  const needle = q.trim().toLowerCase()
  const rows = report.problems.filter(p => (filter === 'all' || p.reason === filter) && (!needle || `${p.name} ${p.gcc} ${p.course} ${p.batch}`.toLowerCase().includes(needle)))
  const counts = useMemo(() => { const c = {}; for (const p of report.problems) c[p.reason] = (c[p.reason] || 0) + 1; return c }, [report])
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csvText(rows.map(p => ({ GCC: p.gcc, Name: p.name, Course: p.course, Batch: p.batch, Problem: REASONS[p.reason], Detail: p.detail })))], { type: 'text/csv;charset=utf-8' }))
    a.download = `parent_login_problems_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontWeight: 800, color: '#1e3a6e', fontSize: 16 }}>👪 Parent login check</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Parents sign in with the GCC No. and the guardian contact number on record. These active students cannot. {state.at ? `Checked ${state.at.toLocaleTimeString()}.` : ''}</div>
        </div>
        <button onClick={run} disabled={state.loading} style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: state.loading ? '#94a3b8' : '#1e3a6e', color: '#fff', fontWeight: 700, cursor: state.loading ? 'wait' : 'pointer' }}>{state.loading ? '⏳ Checking…' : '⟳ Check again'}</button>
        <button onClick={download} disabled={!rows.length} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: rows.length ? 'pointer' : 'not-allowed' }}>⬇ Export CSV</button>
      </div>
      {state.error && <div style={{ ...card, color: '#b91c1c', borderColor: '#fecaca' }}>❌ {state.error}</div>}
      {!state.loading && !state.error && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
            <div style={card}><div style={{ fontSize: 12, color: '#64748b' }}>Active students</div><div style={{ fontSize: 24, fontWeight: 800 }}>{report.total}</div></div>
            <div style={{ ...card, background: '#dcfce7' }}><div style={{ fontSize: 12, color: '#166534' }}>Can sign in</div><div style={{ fontSize: 24, fontWeight: 800, color: '#166534' }}>{report.ok}</div></div>
            <div style={{ ...card, background: report.problems.length ? '#fee2e2' : '#dcfce7' }}><div style={{ fontSize: 12, color: report.problems.length ? '#b91c1c' : '#166534' }}>Cannot sign in</div><div style={{ fontSize: 24, fontWeight: 800, color: report.problems.length ? '#b91c1c' : '#166534' }}>{report.problems.length}</div></div>
          </div>
          {report.columns.length === 0 && <div style={{ ...card, color: '#b45309', background: '#fef3c7' }}>No guardian phone column was found on the students table, so no one can sign in. Tell the developer.</div>}
          {report.problems.length > 0 && (
            <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: 8, padding: 12, flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0' }}>
                <select value={filter} onChange={e => setFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #cbd5e1' }}>
                  <option value="all">All problems ({report.problems.length})</option>
                  {Object.entries(REASONS).filter(([k]) => counts[k]).map(([k, l]) => <option key={k} value={k}>{l} ({counts[k]})</option>)}
                </select>
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, GCC, course" style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #cbd5e1', minWidth: 200 }} />
              </div>
              <div style={{ maxHeight: 480, overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <tbody>{rows.slice(0, 500).map((p, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '7px 12px', whiteSpace: 'nowrap', color: '#64748b' }}>GCC {p.gcc || '—'}</td>
                      <td style={{ padding: '7px 12px', fontWeight: 600 }}>{p.name}</td>
                      <td style={{ padding: '7px 12px', color: '#64748b' }}>{[p.course, p.batch].filter(Boolean).join(' · ')}</td>
                      <td style={{ padding: '7px 12px', color: '#b45309' }}>{REASONS[p.reason]}{p.detail ? ` — ${p.detail}` : ''}</td>
                    </tr>))}</tbody>
                </table>
                {rows.length > 500 && <div style={{ padding: 10, fontSize: 12, color: '#64748b' }}>Showing the first 500 of {rows.length}. Export CSV for all.</div>}
                {rows.length === 0 && <div style={{ padding: 16, color: '#64748b', textAlign: 'center' }}>Nothing matches.</div>}
              </div>
            </div>
          )}
          {report.problems.length === 0 && report.columns.length > 0 && <div style={{ ...card, color: '#166534', background: '#f0fdf4' }}>✅ Every active student has a valid contact number on record.</div>}
        </>
      )}
    </div>
  )
}
