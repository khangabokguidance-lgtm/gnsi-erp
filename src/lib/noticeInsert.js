// noticeInsert.js — save a notice even when the database lacks some optional column (pure helper, unit-tested).
// A message like  Could not find the 'attachment_url' column of 'notices' in the schema cache  means that column is not there yet:
// leave it out and try again, so a notice can still be posted. Returns { error, dropped }.
export async function insertDroppingMissing(insert, payload, max = 10) {
  const row = { ...payload }, dropped = []
  for (let i = 0; i < max; i++) {
    const { error } = await insert(row)
    if (!error) return { error: null, dropped }
    const col = /Could not find the '([^']+)' column/.exec(String(error.message || ''))?.[1]
    if (!col || !(col in row)) return { error, dropped }
    delete row[col]; dropped.push(col)
  }
  return { error: { message: 'Too many missing columns' }, dropped }
}
