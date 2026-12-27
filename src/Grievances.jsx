import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { getActiveStudents } from './studentQueries'
import { supabase } from './supabase';
import { receiptHeader, infoGrid, receiptSheet, receiptDocument, openReceiptWindow, esc } from './premiumReceipt';
import { feedbackSummary } from './lib/parentFeedback';
import { PremiumStyles, PremiumHero, PremiumCard, PIcon, PX } from './premiumUI';

// ============================================================
// Grievances.jsx
// Parent complaints against teachers (e.g. concerns about a
// student's academic weakness). Admin/staff can log grievances
// directly; parent-portal submissions land here with source
// tagged 'parent_portal' for triage.
//
// Design language: Ledger & Crest
//   navy  #0B1E3D   |   brass gold #b8923a   |   serif headers
// ============================================================

const NAVY = '#0B1E3D';
const GOLD = '#b8923a';
const CREAM = '#FBF8F1';

const STATUS_FLOW = ['Open', 'In Progress', 'Resolved', 'Closed'];
const CATEGORIES = [
  'Academic Weakness',
  'Behavioral',
  'Communication',
  'Attendance Handling',
  'Discipline',
  'Parent Feedback',
  'Other',
];

const STATUS_COLORS = {
  Open: { bg: '#FDEBEC', text: '#B3261E', border: '#F3C0C2' },
  'In Progress': { bg: '#FFF6E0', text: '#8A6100', border: '#F0DDA0' },
  Resolved: { bg: '#E7F5EC', text: '#1E7A43', border: '#B9E3C6' },
  Closed: { bg: '#EDEDED', text: '#555', border: '#D6D6D6' },
};

export default function Grievances({ currentStaff }) {
  const [grievances, setGrievances] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [filterStatus, setFilterStatus] = useState('All');
  const [filterSource, setFilterSource] = useState('All');
  const [filterCategory, setFilterCategory] = useState('All');
  const [search, setSearch] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [selected, setSelected] = useState(null); // for detail/resolution drawer

  const emptyForm = {
    student_id: '',
    teacher_id: '',
    category: 'Academic Weakness',
    description: '',
    filed_by_name: '',
    filed_by_contact: '',
    assigned_staff_id: '',
  };
  const [form, setForm] = useState(emptyForm);

  // ---------------- Data loading ----------------

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // `students` and `staff_profiles` store the person's name in `name`
      // (every other module reads that column); asking for a non-existent
      // `full_name` column made this whole page fail to load. Select only the
      // columns used and normalise to `full_name` so the rest of this file works either way.
      const withName = (r) => (r ? { ...r, full_name: r.full_name || r.name || '' } : r);
      const byName = (a, b) => String(a.full_name).localeCompare(String(b.full_name));
      const [gRes, sRes, stRes] = await Promise.all([
        supabase
          .from('grievances')
          .select(`
            *,
            student:student_id ( id, name, class_name ),
            teacher:teacher_id ( id, name ),
            assigned:assigned_staff_id ( id, name ),
            logger:logged_by_staff_id ( id, name )
          `)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false }),
        supabase.from('staff_profiles').select('id, name'),
        getActiveStudents('id, name, class_name').then(data => ({ data }), error => ({ data: null, error })),
      ]);

      if (gRes.error) throw gRes.error;
      if (sRes.error) throw sRes.error;
      if (stRes.error) throw stRes.error;

      setGrievances((gRes.data || []).map((g) => ({
        ...g,
        student: withName(g.student), teacher: withName(g.teacher),
        assigned: withName(g.assigned), logger: withName(g.logger),
      })));
      setStaffList((sRes.data || []).map(withName).sort(byName));
      setStudents((stRes.data || []).map(withName).sort(byName));
    } catch (err) {
      console.error('Grievances load error:', err);
      setError(err.message || 'Failed to load grievances.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ---------------- Derived / filtered list ----------------

  const filtered = useMemo(() => {
    return grievances.filter((g) => {
      if (filterStatus !== 'All' && g.status !== filterStatus) return false;
      if (filterSource !== 'All' && g.source !== filterSource) return false;
      if (filterCategory !== 'All' && g.category !== filterCategory) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          g.description,
          g.filed_by_name,
          g.student?.full_name,
          g.teacher?.full_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [grievances, filterStatus, filterSource, filterCategory, search]);

  const counts = useMemo(() => {
    const c = { Open: 0, 'In Progress': 0, Resolved: 0, Closed: 0 };
    grievances.forEach((g) => {
      if (c[g.status] !== undefined) c[g.status] += 1;
    });
    return c;
  }, [grievances]);

  // ---------------- Actions ----------------

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(false);
  };

  const handleSubmitNew = async (e) => {
    e.preventDefault();
    if (!form.description.trim()) {
      alert('Please describe the grievance.');
      return;
    }
    try {
      const payload = {
        student_id: form.student_id || null,
        teacher_id: form.teacher_id || null,
        subject: form.category,
        category: form.category,
        description: form.description.trim(),
        source: 'admin_logged',
        filed_by_name: form.filed_by_name || null,
        filed_by_contact: form.filed_by_contact || null,
        logged_by_staff_id: currentStaff?.id || null,
        assigned_staff_id: form.assigned_staff_id || null,
        status: 'Open',
      };
      const { error: insertError } = await supabase.from('grievances').insert(payload);
      if (insertError) throw insertError;
      resetForm();
      loadAll();
    } catch (err) {
      console.error('Insert grievance error:', err);
      alert('Failed to save grievance: ' + err.message);
    }
  };

  const updateStatus = async (id, status) => {
    try {
      const { error: updErr } = await supabase.from('grievances').update({ status }).eq('id', id);
      if (updErr) throw updErr;
      loadAll();
      if (selected?.id === id) setSelected((prev) => ({ ...prev, status }));
    } catch (err) {
      alert('Failed to update status: ' + err.message);
    }
  };

  const saveResolution = async (id, { assigned_staff_id, resolution_notes, follow_up_date, status }) => {
    try {
      const { error: updErr } = await supabase
        .from('grievances')
        .update({ assigned_staff_id, resolution_notes, follow_up_date, status })
        .eq('id', id);
      if (updErr) throw updErr;
      loadAll();
      setSelected(null);
    } catch (err) {
      alert('Failed to save resolution: ' + err.message);
    }
  };

  const softDelete = async (id) => {
    if (!window.confirm('Remove this grievance record? It will be archived, not permanently deleted.')) return;
    try {
      const { error: delErr } = await supabase.from('grievances').update({ is_deleted: true }).eq('id', id);
      if (delErr) throw delErr;
      loadAll();
      setSelected(null);
    } catch (err) {
      alert('Failed to remove: ' + err.message);
    }
  };

  // ---------------- Export ----------------

  const exportTSV = () => {
    const headers = [
      'Date', 'Student', 'Class', 'Teacher', 'Category', 'Description',
      'Filed By', 'Contact', 'Source', 'Status', 'Assigned To', 'Resolution Notes', 'Follow-up Date',
    ];
    const rows = filtered.map((g) => [
      new Date(g.created_at).toLocaleDateString('en-IN'),
      g.student?.full_name || '',
      g.student?.class_name || '',
      g.teacher?.full_name || '',
      g.category,
      (g.description || '').replace(/\t|\n/g, ' '),
      g.filed_by_name || '',
      g.filed_by_contact || '',
      g.source === 'parent_portal' ? 'Parent Portal' : 'Admin Logged',
      g.status,
      g.assigned?.full_name || '',
      (g.resolution_notes || '').replace(/\t|\n/g, ' '),
      g.follow_up_date || '',
    ]);
    const tsv = [headers, ...rows].map((r) => r.join('\t')).join('\n');
    const blob = new Blob([tsv], { type: 'text/tab-separated-values' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Grievances_${new Date().toISOString().slice(0, 10)}.tsv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printRecord = (g) => {
    const nl = (s) => esc(s).replace(/\n/g, '<br/>');
    const longDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
    const rid = `GRV-${String(g.id).padStart(5, '0')}`;
    const body = `
      <div class="wrap">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:12px">
          <div><div class="l">Record ID</div><div class="mono" style="font-size:17px;font-weight:700;color:#0B1E3D;margin-top:2px">${esc(rid)}</div></div>
          <div style="text-align:right"><div class="l">Date Filed</div><div style="font-size:13px;font-weight:700;margin-top:2px">${esc(longDate(g.created_at))}</div></div>
        </div>
        ${infoGrid([
          [['Category', esc(g.category), 2], ['Status', esc(g.status), 2]],
          [['Student Concerned', `${esc(g.student?.full_name || '—')} ${g.student?.class_name ? '(' + esc(g.student.class_name) + ')' : ''}`, 2], ['Teacher Concerned', esc(g.teacher?.full_name || '—'), 2]],
          [['Filed By', `${esc(g.filed_by_name || '—')} ${g.filed_by_contact ? '· ' + esc(g.filed_by_contact) : ''}`, 2], ['Assigned To', esc(g.assigned?.full_name || 'Not yet assigned'), 2]],
          [['Source', g.source === 'parent_portal' ? 'Parents Portal (Self-Service)' : 'Logged by Staff' + (g.logger?.full_name ? ' — ' + esc(g.logger.full_name) : ''), g.follow_up_date ? 2 : 4], ...(g.follow_up_date ? [['Follow-up Date', esc(new Date(g.follow_up_date).toLocaleDateString('en-IN')), 2]] : [])],
        ])}
        <div class="sect">Description of Grievance</div>
        <div class="words" style="margin-top:0;min-height:90px;border-style:solid;border-color:#DCE3EC;line-height:1.55">${nl(g.description || '')}</div>
        <div class="sect">Resolution Notes</div>
        <div class="words" style="margin-top:0;min-height:90px;border-style:solid;border-color:#DCE3EC;line-height:1.55">${nl(g.resolution_notes || 'Pending resolution.')}</div>
        <div class="foot" style="padding-top:50px">
          <div class="sig"><div class="line"></div><div class="l">Staff Signature</div></div>
          <div class="sig"><div class="line"></div><div class="l">Principal / Coordinator</div></div>
        </div>
      </div>`;
    const title = `Grievance Record - ${g.id}`;
    openReceiptWindow(title, receiptDocument(title, receiptSheet(receiptHeader('GRIEVANCE RECORD', 'CONFIDENTIAL') + body), {
      extraCss: '.sect{margin:12px 0 5px;font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#7A5A14}.foot .sig{min-width:200px}',
      printLabel: '🖨 Print record',
    }));
  };

  // ---------------- Render ----------------

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;

  if (loading) {
    return (
      <div className="px-root"><PremiumStyles />
        <div style={{ padding: 60, textAlign: 'center', color: PX.sub }}>Loading grievance records…</div>
      </div>
    );
  }

  const parentPortal = grievances.filter((g) => g.source === 'parent_portal' && (g.status === 'Open' || g.status === 'In Progress')).length;
  const toneFor = { Open: '#fca5a5', 'In Progress': '#fcd34d', Resolved: '#86efac', Closed: 'rgba(255,255,255,.75)' };

  return (
    <div className="px-root">
      <PremiumStyles />
      <div className="px-wrap">
        <PremiumHero
          isMobile={isMobile}
          icon={<PIcon.message size={isMobile ? 21 : 24} />}
          eyebrow="GNSI · Parent relations"
          title="Grievances"
          subtitle="Parent concerns about teaching — logged by staff or sent from the Parents Portal"
          actions={<>
            <button className="px-hbtn" onClick={exportTSV}><PIcon.download size={15} /> Export</button>
            <button className="px-hbtn gold" onClick={() => setShowForm(true)}><PIcon.plus size={15} /> Log grievance</button>
          </>}
          stats={[
            ...STATUS_FLOW.map((st) => ({
              label: st, value: counts[st], tone: counts[st] ? toneFor[st] : null,
              sub: filterStatus === st ? 'filter on · tap to clear' : 'tap to filter',
              active: filterStatus === st, onClick: () => setFilterStatus(filterStatus === st ? 'All' : st),
            })),
            ...(isMobile ? [] : [{ label: 'From parents', value: parentPortal, sub: 'open, via Parents Portal', tone: parentPortal ? PX.goldLt : null }]),
          ]}
        />

        {error && (
          <div style={{ background: PX.badBg, border: '1px solid #f3c0c2', color: PX.bad, padding: 12, borderRadius: 12, marginBottom: 16, fontSize: 13 }}>
            {error}
          </div>
        )}

        {(() => {
          const f = feedbackSummary(grievances);
          if (!f) return null;
          const most = f.topics[0]?.n || 1;
          return (
            <PremiumCard title="What parents are asking" subtitle={`${f.total} feedback form${f.total === 1 ? '' : 's'} · ${f.calls} waiting for a call`}>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: 20 }}>
                <div>
                  {f.topics.length === 0 && <div style={{ color: PX.sub, fontSize: 13 }}>No topics ticked yet.</div>}
                  {f.topics.map((t) => (
                    <div key={t.topic} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 6 }}>
                      <span style={{ width: isMobile ? 130 : 220 }}>{t.topic}</span>
                      <div style={{ flex: 1, height: 8, background: '#eef1f6', borderRadius: 99 }}><div style={{ width: `${(t.n / most) * 100}%`, height: 8, borderRadius: 99, background: PX.navy }} /></div>
                      <b style={{ width: 28, textAlign: 'right' }}>{t.n}</b>
                    </div>
                  ))}
                </div>
                <div>
                  {f.ratings.map((r) => (
                    <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                      <span>{r.label}</span><b style={{ color: r.average != null && r.average < 3 ? PX.bad : PX.navy }}>{r.average == null ? '—' : `${r.average} / 5`}</b>
                    </div>
                  ))}
                </div>
              </div>
              <button type="button" className="px-hbtn" style={{ marginTop: 8 }} onClick={() => setFilterCategory(filterCategory === 'Parent Feedback' ? 'All' : 'Parent Feedback')}>
                {filterCategory === 'Parent Feedback' ? 'Show all records' : 'Read the feedback'}
              </button>
            </PremiumCard>
          );
        })()}

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <input
            className="px-input"
            placeholder="Search description, student, teacher, parent…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: '1 1 260px', width: 'auto' }}
          />
          <select className="px-input" value={filterSource} onChange={(e) => setFilterSource(e.target.value)} style={{ width: 'auto' }}>
            <option value="All">All sources</option>
            <option value="admin_logged">Logged by staff</option>
            <option value="parent_portal">Parents Portal</option>
          </select>
          <select className="px-input" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} style={{ width: 'auto' }}>
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {/* Records */}
        <PremiumCard title="Grievance register" subtitle={`${filtered.length} of ${grievances.length} records`} bodyStyle={{ padding: 0 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: PX.faint, fontSize: 13 }}>No grievance records match the current filters.</div>
          ) : isMobile ? (
            <div>
              {filtered.map((g) => (
                <div key={g.id} style={{ padding: '14px 16px', borderBottom: `1px solid ${PX.line}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: PX.ink }}>{g.student?.full_name || 'Student not set'}</div>
                      <div style={{ fontSize: 12, color: PX.sub, marginTop: 2 }}>{g.category}{g.teacher?.full_name ? ` · ${g.teacher.full_name}` : ''}</div>
                    </div>
                    <span style={{ ...statusPill(g.status), border: `1px solid ${STATUS_COLORS[g.status]?.border}`, height: 'fit-content', whiteSpace: 'nowrap' }}>{g.status}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: PX.ink2, marginTop: 8, lineHeight: 1.5 }}>{(g.description || '').slice(0, 140)}{(g.description || '').length > 140 ? '…' : ''}</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button className="px-btn" style={{ padding: '7px 12px', fontSize: 12.5 }} onClick={() => setSelected(g)}>Open</button>
                    <button className="px-btn ghost" style={{ padding: '7px 12px', fontSize: 12.5 }} onClick={() => printRecord(g)}>Print</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="px-table">
                <thead>
                  <tr>
                    <th>Date</th><th>Student</th><th>Teacher</th><th>Category</th><th>Filed by</th><th>Source</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((g) => (
                    <tr key={g.id}>
                      <td style={{ whiteSpace: 'nowrap', color: PX.sub }}>{new Date(g.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</td>
                      <td style={{ fontWeight: 700, color: PX.ink }}>{g.student?.full_name || '—'}{g.student?.class_name ? <div style={{ fontSize: 11.5, color: PX.faint, fontWeight: 500 }}>{g.student.class_name}</div> : null}</td>
                      <td>{g.teacher?.full_name || '—'}</td>
                      <td>{g.category}</td>
                      <td>{g.filed_by_name || '—'}</td>
                      <td>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 99, whiteSpace: 'nowrap',
                          background: g.source === 'parent_portal' ? '#eef2f9' : PX.goldBg,
                          color: g.source === 'parent_portal' ? PX.navy2 : '#7a5b12',
                        }}>
                          {g.source === 'parent_portal' ? 'Parents Portal' : 'Staff'}
                        </span>
                      </td>
                      <td>
                        <select
                          value={g.status}
                          onChange={(e) => updateStatus(g.id, e.target.value)}
                          style={{ ...statusPill(g.status), border: `1px solid ${STATUS_COLORS[g.status]?.border}` }}
                        >
                          {STATUS_FLOW.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button onClick={() => setSelected(g)} style={linkBtn}>Open</button>
                        <button onClick={() => printRecord(g)} style={linkBtn}>Print</button>
                        <button onClick={() => softDelete(g.id)} style={{ ...linkBtn, color: PX.bad, borderColor: '#f3c0c2' }}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PremiumCard>
      </div>

      {/* New grievance form modal */}
      {showForm && (
        <Modal onClose={resetForm} title="Log New Grievance">
          <form onSubmit={handleSubmitNew} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="Student Concerned">
              <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} style={inputStyle}>
                <option value="">— Select student —</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} {s.class_name ? `(${s.class_name})` : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Teacher Concerned">
              <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })} style={inputStyle}>
                <option value="">— Select teacher —</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name}</option>
                ))}
              </select>
            </Field>
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={inputStyle}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Description">
              <textarea
                required
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Parent expressed concern that their daughter is falling behind in Mathematics and feels the teacher has not addressed it despite raising it earlier…"
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </Field>
            <div style={{ display: 'flex', gap: 12 }}>
              <Field label="Parent / Guardian Name" style={{ flex: 1 }}>
                <input value={form.filed_by_name} onChange={(e) => setForm({ ...form, filed_by_name: e.target.value })} style={inputStyle} />
              </Field>
              <Field label="Contact (Phone/Email)" style={{ flex: 1 }}>
                <input value={form.filed_by_contact} onChange={(e) => setForm({ ...form, filed_by_contact: e.target.value })} style={inputStyle} />
              </Field>
            </div>
            <Field label="Assign To (optional)">
              <select value={form.assigned_staff_id} onChange={(e) => setForm({ ...form, assigned_staff_id: e.target.value })} style={inputStyle}>
                <option value="">— Unassigned —</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name}</option>
                ))}
              </select>
            </Field>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <button type="button" onClick={resetForm} style={btnSecondary}>Cancel</button>
              <button type="submit" style={btnPrimary}>Save Grievance</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Detail / resolution drawer */}
      {selected && (
        <ResolutionModal
          grievance={selected}
          staffList={staffList}
          onClose={() => setSelected(null)}
          onSave={saveResolution}
        />
      )}
    </div>
  );
}

// ============================================================
// Sub-components
// ============================================================

function Field({ label, children, style }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub, ...style }}>
      {label}
      {children}
    </label>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div style={overlayStyle} onClick={onClose}>
      <div style={{ ...modalStyle, maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div style={modalHeader}>
          <h3 style={{ margin: 0, fontFamily: PX.serif, fontWeight: 600, fontSize: 19, color: PX.ink }}>{title}</h3>
          <button onClick={onClose} style={closeBtn}>×</button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}

function ResolutionModal({ grievance, staffList, onClose, onSave }) {
  const [assigned, setAssigned] = useState(grievance.assigned_staff_id || '');
  const [notes, setNotes] = useState(grievance.resolution_notes || '');
  const [followUp, setFollowUp] = useState(grievance.follow_up_date || '');
  const [status, setStatus] = useState(grievance.status);

  return (
    <div style={overlayStyle} onClick={onClose}>
      <div style={{ ...modalStyle, maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={modalHeader}>
          <h3 style={{ margin: 0, fontFamily: PX.serif, fontWeight: 600, fontSize: 19, color: PX.ink }}>Grievance GRV-{String(grievance.id).padStart(5, '0')}</h3>
          <button onClick={onClose} style={closeBtn}>×</button>
        </div>
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: '#555' }}>
            <strong>{grievance.student?.full_name || 'Unknown student'}</strong>
            {grievance.teacher?.full_name && <> · Teacher: {grievance.teacher.full_name}</>}
            {' · '}{grievance.category}
          </div>
          <div style={{ background: '#F8F5EC', border: '1px solid #eee2c4', borderRadius: 6, padding: 12, fontSize: 13 }}>
            {grievance.description}
          </div>
          {grievance.filed_by_name && (
            <div style={{ fontSize: 12, color: '#777' }}>
              Filed by {grievance.filed_by_name}{grievance.filed_by_contact ? ` · ${grievance.filed_by_contact}` : ''}
              {' · '}{grievance.source === 'parent_portal' ? 'Parents Portal' : 'Admin Logged'}
            </div>
          )}

          <Field label="Assign To">
            <select value={assigned} onChange={(e) => setAssigned(e.target.value)} style={inputStyle}>
              <option value="">— Unassigned —</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={inputStyle}>
              {STATUS_FLOW.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Resolution Notes">
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Action taken, teacher's response, plan going forward…"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </Field>
          <Field label="Follow-up Date (optional)">
            <input type="date" value={followUp || ''} onChange={(e) => setFollowUp(e.target.value)} style={inputStyle} />
          </Field>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
            <button onClick={onClose} style={btnSecondary}>Cancel</button>
            <button
              onClick={() =>
                onSave(grievance.id, {
                  assigned_staff_id: assigned || null,
                  resolution_notes: notes || null,
                  follow_up_date: followUp || null,
                  status,
                })
              }
              style={btnPrimary}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Styles
// ============================================================

const btnPrimary = {
  background: `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})`, color: '#fff', border: 'none', borderRadius: 11,
  padding: '10px 18px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', boxShadow: '0 6px 14px -8px rgba(19,42,79,.7)',
};
const btnSecondary = {
  background: '#fff', color: PX.ink2, border: `1px solid ${PX.line2}`, borderRadius: 11,
  padding: '10px 18px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer',
};
const inputStyle = {
  padding: '10px 13px', border: `1px solid ${PX.line}`, borderRadius: 11, fontSize: 13.5,
  fontFamily: 'inherit', background: '#fff', color: PX.ink, textTransform: 'none', letterSpacing: 0, fontWeight: 500,
};
const linkBtn = {
  background: '#fff', border: `1px solid ${PX.line2}`, color: PX.navy2, borderRadius: 8,
  cursor: 'pointer', fontSize: 12, fontWeight: 700, marginLeft: 6, padding: '5px 10px',
};
const overlayStyle = {
  position: 'fixed', inset: 0, background: 'rgba(11,30,61,0.5)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 14,
};
const modalStyle = {
  background: '#fff', borderRadius: 18, width: '100%', maxHeight: '88vh', overflowY: 'auto',
  boxShadow: '0 30px 80px -30px rgba(11,30,61,.6)', fontFamily: PX.sans, color: PX.ink,
};
const modalHeader = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  padding: '16px 20px', borderBottom: `1px solid ${PX.line}`, background: 'linear-gradient(180deg,#fff,#fcfbf7)',
  boxShadow: `inset 0 -2px 0 ${PX.gold}`,
};
const closeBtn = { background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: PX.faint };

function statusPill(status) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.Closed;
  return {
    background: c.bg, color: c.text, borderRadius: 99, padding: '4px 10px',
    fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
  };
}