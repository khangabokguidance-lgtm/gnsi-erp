// entranceAdmit.js — open the printable admit card (or the registration confirmation slip) for one candidate.
import QRCode from 'qrcode'
import { printWindow, openPrint, admitCardHtml } from './entrancePrint'
export { printWindow }
import { hallTicketNo } from './lib/entranceNumbers'

// Call straight from a click handler: the print window is opened first (so pop-up blockers allow it), then filled
// once the QR code is ready.
export async function printAdmitCard({ candidate, exam, photo, signature, slip = false }) {
  const win = printWindow(slip ? 'registration slip' : 'admit card')
  const text = slip ? `GNSI-APP:${candidate.application_no}` : hallTicketNo(exam.id, candidate.roll_number)
  const qr = await QRCode.toDataURL(text, { margin: 0, width: 160, errorCorrectionLevel: 'M' }).catch(() => '')
  openPrint(`${slip ? 'Registration slip' : 'Admit card'} · ${candidate.application_no}`, admitCardHtml(candidate, exam, { photo, signature, qr, slip }), '', win)
}

// Many admit cards in one print window, one card per page (cards: [{ candidate, exam, photo, signature, duplicate?, stub?, issuedOn?, issuedBy? }]).
// Same card as printAdmitCard; the fonts and card styles are sent once.
// win: a print window already opened inside the click (pass it when there is waiting before this call).
export async function printAdmitCards(cards, title = 'Admit cards', win = null) {
  win = win || printWindow(`${cards.length} admit cards`)
  if (!win) return
  const pages = await Promise.all(cards.map(async ({ candidate, exam, photo, signature, ...opts }) => {
    const qr = await QRCode.toDataURL(hallTicketNo(exam.id, candidate.roll_number), { margin: 0, width: 160, errorCorrectionLevel: 'M' }).catch(() => '')
    return admitCardHtml(candidate, exam, { photo, signature, qr, ...opts })   // opts: duplicate, stub, issuedOn, issuedBy
  }))
  // Each card carries the shared <link>/<style> head: keep it on the first card only.
  const head = pages[0]?.match(/^[\s\S]*?<\/style>/)?.[0] || ''
  const body = pages.map((p, i) => (i && head && p.startsWith(head) ? p.slice(head.length) : p)).join('')
  openPrint(title, body, '', win)
}
