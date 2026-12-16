// upiPay.js — the entrance-form fee paid by GPay / UPI to the institute's number, confirmed by staff.
// Pure and import-free: api/_entrance/upiPay.js is a byte-identical copy (tests/fees.test.js checks it).
// Flow: the applicant pays to UPI_PAY.number, types the UPI transaction ID (UTR) on the form → it is saved as the
// candidate's fee_ref ("GPAY <utr>") with the fee still Unpaid → staff match it with the GPay history and mark it paid.
export const UPI_PAY = { number: '8974298074', apps: 'Google Pay (GPay), PhonePe, Paytm or any UPI app' }

export const cleanUtr = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
// UPI transaction IDs (UTR) are 12 digits; some apps show longer alphanumeric IDs, so allow 8-30 letters/digits.
export const utrOk = v => /^[A-Z0-9]{8,30}$/.test(cleanUtr(v))
export const utrRef = v => 'GPAY ' + cleanUtr(v)
// The UTR an applicant reported, from a fee_ref (or '' when none).
export const claimedUtr = ref => (/^GPAY ([A-Z0-9]+)$/.exec(String(ref || '').trim()) || [])[1] || ''
// Waiting for staff to confirm a GPay payment?
export const upiPending = c => !!c && !['Paid', 'Waived'].includes(c.fee_status) && !!claimedUtr(c.fee_ref)
