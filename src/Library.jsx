// Library.jsx — books, issue and return, overdue and fines. Rules live in lib/library.js; tables in
// supabase/migrations/20270130_transport_library.sql. A loan is 14 days and a late fine is ₹2 a day (lib/library.js).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { getActiveStudents } from './studentQueries'
import { PX } from './premiumUI'
import { Btn, Field, Card, Stat, Tabs, Table, useToast, StudentPicker, inputStyle } from './shared/modUI'
import { validateBook, available, canIssue, overdueList, openIssues, dueDateFor, daysLate, fineFor, borrowerKeyOf, LOAN_DAYS, FINE_PER_DAY } from './lib/library'

const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)
const emptyBook = { accession_no: '', title: '', author: '', category: '', isbn: '', shelf: '', copies: 1 }

export default function Library({ perms = {}, currentUser }) {
  const [tab, setTab] = useState('books')
  const [books, setBooks] = useState([]), [issues, setIssues] = useState([]), [students, setStudents] = useState([]), [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true), [err, setErr] = useState('')
  const [toast, node] = useToast()
  const canAdd = !!perms.add, canEdit = !!perms.edit, canDel = !!perms.delete

  const load = useCallback(async () => {
    setErr('')
    const [b, i, s] = await Promise.all([
      supabase.from('library_books').select('*').order('title'),
      supabase.from('library_issues').select('*').order('issued_on', { ascending: false }).limit(5000),
      supabase.from('staff_profiles').select('id,name').order('name'),
    ])
    const e = b.error || i.error
    if (e) { setErr(/does not exist|schema cache/i.test(e.message) ? 'The Library tables are not set up yet. Ask an admin to run supabase/migrations/20270130_transport_library.sql in Supabase.' : e.message); setLoading(false); return }
    setBooks(b.data || []); setIssues(i.data || []); setStaff(s.data || [])
    try { setStudents(await getActiveStudents('id,gcc_no,name,course,batch')) } catch (x) { setErr('Could not load students: ' + x.message) }
    setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads on mount
  useEffect(() => { load() }, [load])

  const open = useMemo(() => openIssues(issues), [issues])
  const late = useMemo(() => overdueList(issues), [issues])
  const bookById = useMemo(() => new Map(books.map(b => [String(b.id), b])), [books])

  if (loading) return <div style={{ padding: 40, textAlign: 'center', color: PX.sub }}>Loading Library…</div>
  if (err && !books.length) return <div style={{ padding: 24, color: PX.bad }}>{err}</div>
  return (
    <div style={{ padding: 18, fontFamily: PX.sans, maxWidth: 1100, margin: '0 auto' }}>
      <h2 style={{ margin: '0 0 4px', color: PX.navy }}>📚 Library</h2>
      <div style={{ color: PX.sub, fontSize: 13, marginBottom: 12 }}>Loan period {LOAN_DAYS} days · fine ₹{FINE_PER_DAY} per day late.</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Stat label="Titles" value={books.filter(b => b.active !== false).length} /><Stat label="Copies" value={books.reduce((s, b) => s + (Number(b.copies) || 0), 0)} />
        <Stat label="Issued now" value={open.length} /><Stat label="Overdue" value={late.length} tone={late.length ? 'bad' : undefined} />
      </div>
      {err && <div style={{ color: PX.bad, marginBottom: 10 }}>{err}</div>}
      <Tabs value={tab} onChange={setTab} tabs={[['books', 'Books'], ['issue', 'Issue / Return'], ['overdue', `Overdue (${late.length})`], ['history', 'History']]} />
      {tab === 'books' && <Books {...{ books, issues, canAdd, canEdit, canDel, toast, reload: load }} />}
      {tab === 'issue' && <IssueReturn {...{ books, issues, open, bookById, students, staff, canAdd, canEdit, toast, reload: load, currentUser }} />}
      {tab === 'overdue' && <Overdue {...{ late, bookById, canEdit, toast, reload: load }} />}
      {tab === 'history' && <History {...{ issues, bookById }} />}
      {node}
    </div>
  )
}

function Books({ books, issues, canAdd, canEdit, canDel, toast, reload }) {
  const [f, setF] = useState(null), [q, setQ] = useState(''), [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    const m = validateBook(f, books); if (m) return toast(m, true)
    if (f.id) { const out = issues.filter(i => !i.returned_on && String(i.book_id) === String(f.id)).length; if (Number(f.copies) < out) return toast(`${out} copies are out, so copies cannot be fewer than ${out}.`, true) }
    setBusy(true)
    const row = { accession_no: f.accession_no.trim(), title: f.title.trim(), author: (f.author || '').trim(), category: (f.category || '').trim(), isbn: (f.isbn || '').trim(), shelf: (f.shelf || '').trim(), copies: Number(f.copies) }
    const { error } = f.id ? await supabase.from('library_books').update(row).eq('id', f.id) : await supabase.from('library_books').insert(row)
    setBusy(false)
    if (error) return toast('Not saved: ' + error.message, true)
    toast('Book saved'); setF(null); reload()
  }
  const del = async b => {
    if (!window.confirm(`Delete "${b.title}"?`)) return
    const { error } = await supabase.from('library_books').delete().eq('id', b.id)
    if (error) toast('Could not delete (it has issue history — switch it off instead): ' + error.message, true); else { toast('Book deleted'); reload() }
  }
  const toggle = async b => { const { error } = await supabase.from('library_books').update({ active: b.active === false }).eq('id', b.id); if (error) toast(error.message, true); else reload() }
  const needle = q.trim().toLowerCase()
  const rows = books.filter(b => !needle || [b.title, b.author, b.accession_no, b.category, b.isbn].some(x => String(x || '').toLowerCase().includes(needle)))
  return (<>
    {f && <Card title={f.id ? 'Edit book' : 'New book'}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
        <Field label="Accession no. *"><input style={inputStyle} value={f.accession_no} onChange={set('accession_no')} /></Field>
        <Field label="Title *"><input style={inputStyle} value={f.title} onChange={set('title')} /></Field>
        <Field label="Author"><input style={inputStyle} value={f.author} onChange={set('author')} /></Field>
        <Field label="Category"><input style={inputStyle} value={f.category} onChange={set('category')} /></Field>
        <Field label="ISBN"><input style={inputStyle} value={f.isbn} onChange={set('isbn')} /></Field>
        <Field label="Shelf"><input style={inputStyle} value={f.shelf} onChange={set('shelf')} /></Field>
        <Field label="Copies *"><input style={inputStyle} type="number" min="1" value={f.copies} onChange={set('copies')} /></Field>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><Btn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save book'}</Btn><Btn kind="ghost" onClick={() => setF(null)}>Cancel</Btn></div>
    </Card>}
    <Card title="Books" right={<><input style={{ ...inputStyle, width: 200 }} placeholder="Search title, author, no." value={q} onChange={e => setQ(e.target.value)} />{canAdd && !f && <Btn onClick={() => setF({ ...emptyBook })}>+ New book</Btn>}</>}>
      <Table empty="No books yet." head={['Acc. no.', 'Title', 'Author', 'Category', 'Shelf', 'On shelf', '']} rows={rows.slice(0, 300).map(b => ({ key: b.id, cells: [b.accession_no, <b>{b.title}{b.active === false && <span style={{ color: PX.faint }}> (off)</span>}</b>, b.author || '—', b.category || '—', b.shelf || '—', `${available(b, issues)} / ${b.copies}`,
        <span style={{ display: 'flex', gap: 6 }}>{canEdit && <Btn kind="ghost" onClick={() => setF({ ...b })}>Edit</Btn>}{canEdit && <Btn kind="ghost" onClick={() => toggle(b)}>{b.active === false ? 'Turn on' : 'Turn off'}</Btn>}{canDel && <Btn kind="danger" onClick={() => del(b)}>Delete</Btn>}</span>] }))} />
      {rows.length > 300 && <div style={{ fontSize: 12, color: PX.faint, padding: 8 }}>Showing 300 of {rows.length}. Search to narrow.</div>}
    </Card>
  </>)
}

function IssueReturn({ books, issues, open, bookById, students, staff, canAdd, canEdit, toast, reload }) {
  const [type, setType] = useState('student'), [stu, setStu] = useState(null), [staffId, setStaffId] = useState(''), [bookId, setBookId] = useState(''), [busy, setBusy] = useState(false), [bq, setBq] = useState('')
  const person = type === 'student' ? (stu && { key: borrowerKeyOf('student', stu.gcc_no), name: stu.name }) : (staffId && { key: borrowerKeyOf('staff', staffId), name: staff.find(s => String(s.id) === String(staffId))?.name || '' })
  const book = bookById.get(String(bookId))
  const verdict = person && book ? canIssue(book, issues, person.key) : { ok: false, reason: '' }
  const issue = async () => {
    if (!person) return toast('Pick who is borrowing.', true)
    if (!verdict.ok) return toast(verdict.reason || 'Pick a book.', true)
    setBusy(true)
    const issued = today()
    const { error } = await supabase.from('library_issues').insert({ book_id: book.id, borrower_type: type, borrower_key: person.key, borrower_name: person.name, issued_on: issued, due_on: dueDateFor(issued) })
    setBusy(false)
    if (error) return toast(/library_issues_one_open/.test(error.message) ? 'This borrower already has this book.' : 'Not saved: ' + error.message, true)
    toast(`Issued "${book.title}" to ${person.name}. Due ${dueDateFor(issued)}.`); setBookId(''); setBq(''); reload()
  }
  const giveBack = async i => {
    const lateDays = daysLate(i.due_on, null), fine = fineFor(lateDays)
    if (fine > 0 && !window.confirm(`${lateDays} day(s) late. Fine ₹${fine}. Mark returned?`)) return
    const { error } = await supabase.from('library_issues').update({ returned_on: today(), fine }).eq('id', i.id)
    if (error) toast('Not saved: ' + error.message, true); else { toast(fine ? `Returned. Fine ₹${fine}.` : 'Returned.'); reload() }
  }
  const needle = bq.trim().toLowerCase()
  const choices = books.filter(b => b.active !== false && (!needle || [b.title, b.author, b.accession_no].some(x => String(x || '').toLowerCase().includes(needle)))).slice(0, 50)
  return (<>
    {canAdd && <Card title="Issue a book">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
        <Field label="Borrower"><span style={{ display: 'flex', gap: 6 }}><select style={{ ...inputStyle, width: 100 }} value={type} onChange={e => { setType(e.target.value); setStu(null); setStaffId('') }}><option value="student">Student</option><option value="staff">Staff</option></select>
          {type === 'student' ? <StudentPicker students={students} value={stu} onPick={setStu} /> : <select style={inputStyle} value={staffId} onChange={e => setStaffId(e.target.value)}><option value="">— staff —</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</span></Field>
        <Field label="Find book"><input style={inputStyle} placeholder="title, author or accession no." value={bq} onChange={e => setBq(e.target.value)} /></Field>
        <Field label="Book"><select style={inputStyle} value={bookId} onChange={e => setBookId(e.target.value)}><option value="">— pick —</option>{choices.map(b => <option key={b.id} value={b.id}>{b.title} ({available(b, issues)} on shelf)</option>)}</select></Field>
      </div>
      {person && book && !verdict.ok && <div style={{ marginTop: 8, fontSize: 12, color: PX.bad, fontWeight: 700 }}>{verdict.reason}</div>}
      <div style={{ marginTop: 10 }}><Btn onClick={issue} disabled={busy || !verdict.ok}>{busy ? 'Issuing…' : `Issue (due ${dueDateFor(today())})`}</Btn></div>
    </Card>}
    <Card title={`Currently issued (${open.length})`}>
      <Table empty="Nothing is issued." head={['Borrower', 'Book', 'Issued', 'Due', '']} rows={open.map(i => {
        const l = daysLate(i.due_on, null)
        return { key: i.id, cells: [<b>{i.borrower_name}</b>, bookById.get(String(i.book_id))?.title || '—', i.issued_on, <span style={{ color: l ? PX.bad : 'inherit', fontWeight: l ? 800 : 400 }}>{i.due_on}{l ? ` (${l}d late)` : ''}</span>, canEdit ? <Btn kind="ghost" onClick={() => giveBack(i)}>Return</Btn> : null] }
      })} /></Card>
  </>)
}

function Overdue({ late, bookById, canEdit, toast, reload }) {
  const giveBack = async i => {
    const fine = fineFor(i.late)
    if (!window.confirm(`${i.borrower_name} · ${i.late} day(s) late · fine ₹${fine}. Mark returned?`)) return
    const { error } = await supabase.from('library_issues').update({ returned_on: today(), fine }).eq('id', i.id)
    if (error) toast('Not saved: ' + error.message, true); else { toast(`Returned. Fine ₹${fine}.`); reload() }
  }
  return <Card title="Overdue books"><Table empty="Nothing is overdue 🎉" head={['Borrower', 'Book', 'Due', 'Days late', 'Fine so far', '']} rows={late.map(i => ({ key: i.id, cells: [<b>{i.borrower_name}</b>, bookById.get(String(i.book_id))?.title || '—', i.due_on, <b style={{ color: PX.bad }}>{i.late}</b>, '₹' + fineFor(i.late), canEdit ? <Btn kind="ghost" onClick={() => giveBack(i)}>Return</Btn> : null] }))} /></Card>
}

function History({ issues, bookById }) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const rows = issues.filter(i => !needle || String(i.borrower_name).toLowerCase().includes(needle) || String(bookById.get(String(i.book_id))?.title || '').toLowerCase().includes(needle)).slice(0, 300)
  return <Card title="Issue history" right={<input style={{ ...inputStyle, width: 220 }} placeholder="Search borrower or book" value={q} onChange={e => setQ(e.target.value)} />}>
    <Table empty="No history yet." head={['Borrower', 'Book', 'Issued', 'Returned', 'Fine']} rows={rows.map(i => ({ key: i.id, cells: [i.borrower_name, bookById.get(String(i.book_id))?.title || '—', i.issued_on, i.returned_on || <i style={{ color: PX.warn }}>out</i>, i.fine ? '₹' + i.fine : '—'] }))} /></Card>
}
