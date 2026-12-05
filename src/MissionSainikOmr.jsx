// MissionSainikOmr.jsx — the OMR tab of Mission Sainik: the shared OMR desk with the Sainik program (Pre Mock, Mega Mock, Daily tests).
import { useMemo } from 'react'
import OmrDesk from './OmrDesk'
import { sainikProgram } from './omrPrograms'
import { useSainikRoster } from './useSainikRoster'

export default function MissionSainikOmr({ settings = {}, today = '', ...rest }) {
  const roster = useSainikRoster({ photos: false, resultClasses: true })
  const P = useMemo(() => sainikProgram({ settings }), [settings])
  return <OmrDesk P={P} roster={roster} today={today} {...rest} />
}
