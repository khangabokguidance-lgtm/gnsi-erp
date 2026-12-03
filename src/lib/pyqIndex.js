// pyqIndex.js — the PYQ match index over public/sainik-pyq/pyq.json, built once per page load.
import { loadPyq, flatten, qText } from './sainikPyq'
import { buildPyqIndex } from './pyqMatch'

let built = null
export function getPyqIndex() {
  if (!built) built = loadPyq().then(d => buildPyqIndex(flatten(d).map(r => ({ id: r.id, text: qText(r.q), ref: `${r.year} Q${r.no} · ${r.chapter}` })))).catch(e => { built = null; throw e })
  return built
}
