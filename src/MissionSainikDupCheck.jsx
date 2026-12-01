// MissionSainikDupCheck.jsx — the smart duplicate detector in Practice Maker, for one subject of one practice set.
// It always checks this set (every teacher's questions against each other) and shows a warning strip when it finds something.
// Opened, it can also check the same subject in the other practice sets and the Pre Mock paper of this test.
// Exact copies (same wording) and reworded copies (same options and answer, similar wording) are listed in pairs, worst first,
// and the teacher who set a question (or an admin) can delete their copy straight from here.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { scanDuplicates } from './lib/missionSainikSimilar'
import { dupKey } from './lib/missionSainikQuestions'
import { mathPlain } from './lib/mathText'
import { fullName } from './missionSainikData'

const OPTS = ['A', 'B', 'C', 'D']
const short = (s, n = 160) => { const t = mathPlain(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }

export default function MissionSainikDupCheck({ testNo, section, list, all = [], tid, canModify, onDelete, isMobile }) {
  const [open, setOpen] = useState(false)
  const [wide, setWide] = useState(false)      // also the other practice sets of this subject
  const [withPre, setWithPre] = useState(true)  // also the Pre Mock paper of this test
  const [pre, setPre] = useState([])
  const otherTests = useMemo(() => all.filter(q => q.section === section && q.test_no !== testNo), [all, section, testNo])
  useEffect(() => {
    if (!open || !withPre) return undefined
    let live = true
    supabase.from('mission_sainik_questions').select('id,question,option_a,option_b,option_c,option_d,answer,uploaded_by,image_data,test_no,section')
      .eq('series', 'pre').eq('test_no', testNo).eq('section', section).is('deleted_at', null)
      .then(({ data }) => { if (live) setPre((data || []).map(q => ({ ...q, _pre: true }))) }, () => {})
    return () => { live = false }
  }, [open, withPre, testNo, section])

  const inSet = useMemo(() => scanDuplicates(list, [], dupKey), [list])
  const pairs = useMemo(() => {
    if (!open) return inSet
    const pool = [...(wide ? otherTests : []), ...(withPre ? pre : [])]
    return pool.length ? scanDuplicates(list, pool, dupKey) : inSet
  }, [open, inSet, list, wide, otherTests, withPre, pre])
  const exact = pairs.filter(p => p.kind === 'exact').length, near = pairs.length - exact

  const where = q => q._pre ? `Pre Mock ${tid(q.test_no).replace(/^\w+-/, 'PMT-')}` : q.test_no === testNo ? `This set` : tid(q.test_no)
  const side = q => (
    <div style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 10, background: '#fff', border: `1px solid ${PX.line || '#e5e9f2'}` }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6, fontSize: 11.5 }}>
        <b style={{ color: PX.navy }}>{fullName(q.uploaded_by) || '—'}</b>
        <span style={{ padding: '1px 7px', borderRadius: 99, background: q._pre ? '#fde8e8' : '#eef3ff', color: q._pre ? '#a11d1d' : '#1d4f91', fontWeight: 800 }}>{where(q)}</span>
        {!q._pre && canModify(q) && <button type="button" className="px-btn ghost" style={{ marginLeft: 'auto', padding: '3px 10px', fontSize: 12 }} onClick={() => onDelete(q)}>🗑 Delete</button>}
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.45, color: '#1b2540' }}>{short(q.question) || <i>(picture question)</i>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '2px 10px', marginTop: 6, fontSize: 12, color: '#46526b' }}>
        {OPTS.map(k => <span key={k} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: q.answer === k ? 800 : 400, color: q.answer === k ? '#0f7a4c' : undefined }}>{k}. {short(q['option_' + k.toLowerCase()], 40)}{q.answer === k ? ' ✓' : ''}</span>)}
      </div>
    </div>)

  if (!list.length) return null
  const tone = exact ? '#b42318' : near ? '#b54708' : '#0f7a4c'
  return (
    <div style={{ margin: '10px 0', borderRadius: 12, border: `1.5px solid ${tone}40`, background: exact ? '#fff5f4' : near ? '#fffaeb' : '#f3fbf6', overflow: 'hidden' }}>
      <button type="button" data-ti-skip onClick={() => setOpen(v => !v)} aria-expanded={open}
        style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', cursor: 'pointer' }}>
        <span aria-hidden="true" style={{ fontSize: 18 }}>{pairs.length ? '🔍' : '✅'}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: '#1b2540' }}>
          <b style={{ color: tone }}>Duplicate check</b>{' · '}
          {pairs.length
            ? <>{exact ? <b>{exact} exact cop{exact === 1 ? 'y' : 'ies'}</b> : null}{exact && near ? ' · ' : ''}{near ? <b>{near} look{near === 1 ? 's' : ''} alike</b> : null} {open ? '' : `in ${section} for ${tid(testNo)}`}</>
            : open ? 'No duplicates found.' : `No duplicates in ${section} for ${tid(testNo)}.`}
        </span>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: PX.navy, flex: 'none' }}>{open ? 'Hide ▴' : 'Check more ▾'}</span>
      </button>
      {open && (
        <div style={{ padding: '0 14px 14px' }}>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: '#46526b', marginBottom: 10 }}>
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked disabled /> All teachers' questions in this set ({list.length})</label>
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={wide} onChange={e => setWide(e.target.checked)} /> Other practice sets of {section} ({otherTests.length})</label>
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={withPre} onChange={e => setWithPre(e.target.checked)} /> Pre Mock paper of this test{withPre ? ` (${pre.length})` : ''}</label>
          </div>
          {!pairs.length ? <div style={{ fontSize: 13, color: '#0f7a4c', fontWeight: 700 }}>✅ Every question here is different.</div> : (
            <div style={{ display: 'grid', gap: 10 }}>
              {pairs.slice(0, 60).map((p, i) => (
                <div key={i} style={{ padding: 10, borderRadius: 12, background: p.kind === 'exact' ? '#fde8e6' : '#fdf1d8' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12 }}>
                    <span style={{ padding: '2px 9px', borderRadius: 99, fontWeight: 900, letterSpacing: '.04em', color: '#fff', background: p.kind === 'exact' ? '#b42318' : '#b54708' }}>{p.kind === 'exact' ? 'EXACT COPY' : `LOOKS ALIKE · ${Math.round(p.score * 100)}%`}</span>
                    <span style={{ color: '#46526b' }}>{p.kind === 'exact' ? 'Same wording' : p.why}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexDirection: isMobile ? 'column' : 'row' }}>{side(p.a)}{side(p.b)}</div>
                </div>))}
              {pairs.length > 60 && <div style={{ fontSize: 12.5, color: PX.sub }}>Showing the first 60 of {pairs.length}.</div>}
            </div>)}
          <div style={{ marginTop: 10, fontSize: 11.5, color: PX.sub }}>“Looks alike” is a guess for a person to judge: two different sums can look similar. Exact copies should be replaced.</div>
        </div>)}
    </div>
  )
}
