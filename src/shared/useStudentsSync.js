// useStudentsSync(reload) — run `reload` whenever a student changes anywhere (this tab or, through the bridge, another device).
// Changes that arrive together (a whole batch) cause one reload.
import { useEffect, useRef } from 'react'
import { STUDENTS_EVENT } from '../studentsSync.js'

export function useStudentsSync(reload, { delay = 300 } = {}) {
  const ref = useRef(reload)
  useEffect(() => { ref.current = reload })
  useEffect(() => {
    let t
    const h = () => { clearTimeout(t); t = setTimeout(() => { try { ref.current?.() } catch { /* a failed reload keeps the old data */ } }, delay) }
    window.addEventListener(STUDENTS_EVENT, h)
    return () => { clearTimeout(t); window.removeEventListener(STUDENTS_EVENT, h) }
  }, [delay])
}
