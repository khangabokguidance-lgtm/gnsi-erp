// MissionSainikOmrResults.jsx — the flow from an OMR test to its certificates: check the sheets → save the marks → look at the results → print certificates.
// Each step opens the matching screen already on this test. Daily class tests stop at the saved marks (they have no ranked certificates).
import { PremiumCard, PX } from './premiumUI'
import { handOff } from './lib/omrSync'

export default function MissionSainikOmrResults({ kind, test, checkedCount, savedTo, onGo, isMobile }) {
  const daily = kind === 'daily', mega = kind === 'mega'
  const steps = [
    { n: 1, title: 'Check the sheets', hint: checkedCount ? `${checkedCount} sheet${checkedCount === 1 ? '' : 's'} checked` : 'Scan or enter the answer sheets above', done: checkedCount > 0 },
    { n: 2, title: 'Save the marks', hint: savedTo ? `${savedTo} is saved` : 'Use “Save to marks” above', done: !!savedTo, tab: daily ? 'marks' : 'mockmarks', cta: daily ? 'Class test marks' : 'Mock marks' },
    ...(!daily ? [
      { n: 3, title: 'See the results', hint: 'Every student’s record, merit groups, prizes and the analysis of this test', done: false, links: [['studentres', 'Student results'], ['groups', 'Merit groups'], ['prizes', 'Prizes'], [mega ? 'megamock' : 'premock', mega ? 'Mega analyzer' : 'Pre analyzer']] },
      { n: 4, title: 'Print certificates', hint: 'Result list and merit certificates for the toppers', done: false, tab: 'certs', cta: 'Certificates', gold: true },
    ] : []),
  ]
  const go = tab => { handOff(tab, kind, test.no); onGo(tab) }
  const btn = (tab, label, gold) => <button key={tab} type="button" className={gold ? 'px-btn gold' : 'px-hbtn'} onClick={() => go(tab)}>{label} →</button>
  return (
    <PremiumCard title="From OMR to certificate" subtitle={`${test.id} · follow the steps; each opens on this test`}>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {steps.map(st => (
          <li key={st.n} style={{ padding: '12px 14px', borderRadius: 14, border: `1.5px solid ${st.done ? PX.ok : PX.line}`, background: st.done ? '#f1faf5' : '#fff', display: 'grid', gap: 6, alignContent: 'start' }}>
            <b style={{ color: PX.navy, fontSize: 14 }}><span style={{ display: 'inline-block', width: 22, height: 22, lineHeight: '22px', textAlign: 'center', borderRadius: 99, background: st.done ? PX.ok : PX.navy, color: '#fff', fontSize: 12, marginRight: 8 }}>{st.done ? '✓' : st.n}</span>{st.title}</b>
            <span style={{ fontSize: 12, color: PX.sub, lineHeight: 1.4 }}>{st.hint}</span>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{st.tab && btn(st.tab, st.cta, st.gold)}{(st.links || []).map(([t, l]) => btn(t, l))}</span>
          </li>))}
      </ol>
    </PremiumCard>
  )
}
