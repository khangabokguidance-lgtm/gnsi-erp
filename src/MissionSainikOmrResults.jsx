// MissionSainikOmrResults.jsx — what happens to an OMR test next: one card with a way into every Results screen, each opening on this test.
import { PremiumCard, PX } from './premiumUI'
import { handOff } from './lib/omrSync'

export default function MissionSainikOmrResults({ kind, test, checkedCount, savedTo, onGo, isMobile }) {
  const daily = kind === 'daily', mega = kind === 'mega'
  const items = [
    [daily ? 'marks' : 'mockmarks', daily ? '📝' : '✍️', daily ? 'Class test marks' : 'Mock marks', savedTo ? `${savedTo} is saved — open it` : 'Where the checked marks are saved'],
    ...(!daily ? [
      ['studentres', '🧑‍🎓', 'Student results', 'Every student’s record across the tests'],
      ['groups', '🧮', 'Merit groups', 'Rank and group the students by this test'],
      ['prizes', '🥇', 'Prizes', 'The toppers of this test'],
      [mega ? 'megamock' : 'premock', mega ? '📈' : '📊', mega ? 'Mega analyzer' : 'Pre analyzer', 'Question and subject analysis of the test'],
      ['certs', '🏆', 'Certificates', 'Merit and prize certificates'],
    ] : []),
  ]
  return (
    <PremiumCard title="Results from this test" subtitle={`${test.id} · open any Results screen straight on this test${checkedCount ? ` · ${checkedCount} sheet${checkedCount === 1 ? '' : 's'} checked` : ''}`}>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
        {items.map(([tab, ico, label, hint]) => (
          <button key={tab} type="button" onClick={() => { handOff(tab, kind, test.no); onGo(tab) }}
            style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${tab === 'mockmarks' && savedTo ? PX.gold : PX.line}`, background: tab === 'mockmarks' && savedTo ? PX.goldBg : '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
            <b style={{ display: 'block', color: PX.navy, fontSize: 14 }}>{ico} {label} →</b>
            <span style={{ fontSize: 12, color: PX.sub, lineHeight: 1.4 }}>{hint}</span>
          </button>))}
      </div>
    </PremiumCard>
  )
}
