// usePyqData.js — the Sainik PYQ data (public/sainik-pyq/pyq.json), loaded once and shared.
import { useEffect, useState } from 'react'
import { loadPyq, cachedPyq } from './sainikPyq'

export function usePyqData() {
  const [data, setData] = useState(cachedPyq)
  useEffect(() => { if (!data) loadPyq().then(setData).catch(() => {}) }, [data])
  return data
}
