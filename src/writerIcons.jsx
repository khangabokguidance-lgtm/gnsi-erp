// writerIcons.jsx — small line icons for the Writer ribbon (24×24 grid, stroke only, inherit the button colour).
const P = {
  undo: ['M3 7v6h6', 'M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13'],
  redo: ['M21 7v6h-6', 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13'],
  paste: ['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', 'M9 2h6v4H9z'],
  cut: ['M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M20 4 8.1 15.9', 'M14.5 14.5 20 20', 'M8.1 8.1 12 12'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  painter: ['M18 3H5a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z', 'M12 10v4', 'M10 14h4v7h-4z'],
  eraser: ['M20 20H9l-5-5a2 2 0 0 1 0-2.8L13.2 3.9a2 2 0 0 1 2.8 0l5 5a2 2 0 0 1 0 2.8L12 20', 'M7 12l5 5'],
  grow: ['M4 20 10 5l6 15', 'M6.2 15h7.6', 'M19 6v6', 'M16 9h6'],
  shrink: ['M4 20 10 5l6 15', 'M6.2 15h7.6', 'M16 9h6'],
  left: ['M3 6h18', 'M3 12h12', 'M3 18h16'],
  center: ['M3 6h18', 'M6 12h12', 'M4 18h16'],
  right: ['M3 6h18', 'M9 12h12', 'M5 18h16'],
  justify: ['M3 6h18', 'M3 10h18', 'M3 14h18', 'M3 18h18'],
  bullets: ['M9 6h12', 'M9 12h12', 'M9 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  numbers: ['M10 6h11', 'M10 12h11', 'M10 18h11', 'M4 5l1-1v5', 'M3.5 14.5h2l-2 3h2.5'],
  check: ['m3 7 2 2 4-4', 'm3 17 2 2 4-4', 'M13 6h8', 'M13 12h8', 'M13 18h8'],
  indent: ['M3 8l4 4-4 4', 'M21 6H11', 'M21 12H11', 'M21 18H11'],
  outdent: ['M7 8l-4 4 4 4', 'M21 6H11', 'M21 12H11', 'M21 18H11'],
  spacing: ['M21 6h-9', 'M21 12h-9', 'M21 18h-9', 'M6 4v16', 'M3 7l3-3 3 3', 'M3 17l3 3 3-3'],
  quote: ['M3 21c3 0 7-1 7-8V5H4v7h4', 'M14 21c3 0 7-1 7-8V5h-6v7h4'],
  find: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
  select: ['M4 4h16v16H4z', 'M9 12l2 2 4-4'],
  table: ['M3 4h18v16H3z', 'M3 10h18', 'M3 15h18', 'M9 4v16', 'M15 4v16'],
  image: ['M3 4h18v16H3z', 'M8.5 9.5h.01', 'm21 16-5-5L5 20'],
  link: ['M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7', 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'],
  pagebreak: ['M4 8V4h16v4', 'M4 16v4h16v-4', 'M2 12h3', 'M10 12h4', 'M19 12h3'],
  blank: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
  toc: ['M9 6h12', 'M9 12h12', 'M9 18h12', 'M3 6h3', 'M3 12h3', 'M3 18h3'],
  header: ['M3 4h18v16H3z', 'M3 9h18', 'M3 15h18'],
  calendar: ['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M16 2v4', 'M8 2v4', 'M3 10h18'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  line: ['M3 12h18'],
  code: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'],
  upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  print: ['M6 9V2h12v7', 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', 'M6 14h12v8H6z'],
  drop: ['M12 2.7 5.6 9.1a9 9 0 1 0 12.8 0z'],
  book: ['M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z', 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'],
  nav: ['M4 5h16', 'M8 10h12', 'M12 15h8', 'M16 20h4'],
  full: ['M8 3H5a2 2 0 0 0-2 2v3', 'M21 8V5a2 2 0 0 0-2-2h-3', 'M3 16v3a2 2 0 0 0 2 2h3', 'M16 21h3a2 2 0 0 0 2-2v-3'],
  exitfull: ['M8 3v3a2 2 0 0 1-2 2H3', 'M21 8h-3a2 2 0 0 1-2-2V3', 'M3 16h3a2 2 0 0 1 2 2v3', 'M16 21v-3a2 2 0 0 1 2-2h3'],
  keyboard: ['M2 6h20v12H2z', 'M6 10h.01', 'M10 10h.01', 'M14 10h.01', 'M18 10h.01', 'M7 14h10'],
  globe: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
  shuffle: ['M16 3h5v5', 'M4 20 21 3', 'M21 16v5h-5', 'M15 15l6 6', 'M4 4l5 5'],
  ok: ['M20 6 9 17l-5-5'],
  hash: ['M4 9h16', 'M4 15h16', 'M10 3 8 21', 'M16 3l-2 18'],
  abc: ['M3 17 7 7l4 10', 'M4.5 14h5', 'M14 7v10h3a2.5 2.5 0 0 0 0-5h-3'],
  save: ['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z', 'M17 21v-8H7v8', 'M7 3v5h8'],
  history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 7v5l3 2'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  words: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
}

export function Ic({ n, size = 18 }) {
  const d = P[n]
  if (!d) return null
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      {d.map((x, i) => <path key={i} d={x} />)}
    </svg>
  )
}
