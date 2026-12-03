// MissionSainikInstBank.jsx — the Institute Question bank (ADMIN ONLY): every question a teacher uploaded beyond a practice set's limit, for all subjects.
// The database lets only admins read it; this screen is shown to admins only as well. Search, filter by subject and PYQ match, export, delete.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { BANK_TABLE, filterBank, subjectCounts, teacherCounts, liveToBank, withKey, bankToJson, bankCsv, markDuplicates, sortBank, SORTS, teacherSubjectMatrix, teacherReportCsv, questionText } from './lib/instBank'
import { downloadCsv } from './lib/missionSainikExport'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { Avatar } from './MissionSainikUI'
import MissionSainikBankPaper from './MissionSainikBankPaper'

const CSS = MATH_CSS + `
.ib{--navy:#0b1c36;--navy2:#14336a;--gold:#b8923a;--gold2:#e6c35e;--line:#e3e8f1;--ink:#14284a;--sub:#5d6b82;font-family:inherit;color:var(--ink)}
.ib *{box-sizing:border-box}
.ib button{font-family:inherit}
.ib-hero{position:relative;overflow:hidden;border-radius:18px;padding:22px 24px 20px;color:#fff;background:radial-gradient(120% 140% at 100% 0%,#1d4a96 0%,rgba(29,74,150,0) 55%),linear-gradient(135deg,#0b1c36,#14336a);box-shadow:0 22px 40px -24px rgba(11,28,54,.7)}
.ib-hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,#b8923a,#f1d98a,#b8923a)}
.ib-hero .kick{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#f1d98a}
.ib-hero .lock{padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.12);border:1px solid rgba(241,217,138,.45);letter-spacing:.06em;font-size:10.5px;color:#fff}
.ib-hero h2{margin:6px 0 4px;font-size:26px;line-height:1.15;font-weight:800;letter-spacing:.01em;font-family:Georgia,'Times New Roman',serif}
.ib-hero p{margin:0;max-width:640px;font-size:13px;line-height:1.5;color:#c9d6ee}
.ib-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:16px}
.ib-stat{all:unset;box-sizing:border-box;cursor:default;display:block;padding:11px 14px;border-radius:13px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px)}
.ib-stat.go{cursor:pointer;transition:transform .15s,background .15s}.ib-stat.go:hover{transform:translateY(-2px);background:rgba(255,255,255,.16)}.ib-stat.go:focus-visible{outline:2px solid #f1d98a}
.ib-stat b{display:block;font-size:24px;line-height:1.1;font-weight:800;font-variant-numeric:tabular-nums}
.ib-stat span{font-size:11.5px;letter-spacing:.04em;color:#c9d6ee}
.ib-stat.warn b{color:#ffd98a}.ib-stat.bad b{color:#ffb4a8}
.ib-top{--m1:#f1d98a;--m2:#d5dbe6;--m3:#e0a070;position:relative;isolation:isolate;overflow:hidden;margin-top:14px;padding:24px 26px 16px;border-radius:20px;color:#fff;background:radial-gradient(70% 90% at 50% 8%,rgba(120,175,255,.55) 0%,rgba(120,175,255,0) 62%),radial-gradient(60% 80% at 100% 100%,rgba(184,146,58,.25),rgba(184,146,58,0) 60%),linear-gradient(160deg,#071d52,#0b3a9c 55%,#082a74);box-shadow:0 28px 48px -26px rgba(7,29,82,.9),inset 0 1px 0 rgba(255,255,255,.18)}
.ib-top::before{content:'';position:absolute;inset:0;z-index:-1;opacity:.5;background-image:radial-gradient(rgba(255,255,255,.14) 1px,transparent 1.5px);background-size:18px 18px;-webkit-mask-image:linear-gradient(180deg,#000,transparent 80%);mask-image:linear-gradient(180deg,#000,transparent 80%)}
.ib-top::after{content:'';position:absolute;left:0;right:0;bottom:0;height:4px;background:linear-gradient(90deg,#b8923a,#f1d98a,#b8923a)}
.ib-top .hd{max-width:240px;font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.08;font-weight:800;letter-spacing:.04em;text-transform:uppercase;text-shadow:0 2px 14px rgba(0,0,0,.35)}
.ib-top .hd::before{content:'★ Hall of fame';display:block;margin-bottom:8px;font:800 10.5px/1 system-ui,sans-serif;letter-spacing:.22em;color:#f1d98a}
.ib-top .hd i{display:block;width:120px;height:4px;margin-top:11px;border-radius:4px;background:linear-gradient(90deg,#7fd64a,#c6f58f);box-shadow:0 0 14px rgba(127,214,74,.6)}
.ib-top .pod{display:grid;grid-template-columns:1fr 1.18fr 1fr;gap:12px;align-items:end;margin:4px auto 0;max-width:640px}
.ib-top .pc{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding-top:6px;transition:transform .2s;animation:ib-rise .6s cubic-bezier(.2,.8,.2,1) both}
.ib-top .pc:hover{transform:translateY(-4px)}.ib-top .pc:focus-visible{outline:2px solid #f1d98a;outline-offset:3px;border-radius:12px}
.ib-top .pc.r1{order:2;margin-bottom:26px;--m:var(--m1);animation-delay:.05s}.ib-top .pc.r2{order:1;--m:var(--m2);animation-delay:.2s}.ib-top .pc.r3{order:3;--m:var(--m3);animation-delay:.3s}
.ib-top .ph{position:relative;line-height:0;border-radius:50%;padding:4px;z-index:1;background:conic-gradient(from 200deg,var(--m),#fff 25%,var(--m) 50%,#8b6a1e 75%,var(--m));box-shadow:0 14px 26px -8px rgba(0,0,0,.55)}
.ib-top .pc.r1 .ph{box-shadow:0 0 0 7px rgba(241,217,138,.18),0 0 38px 4px rgba(241,217,138,.45),0 16px 28px -8px rgba(0,0,0,.55)}
.ib-top .ph>*:first-child{border:3px solid #0b2a6b;border-radius:50%}
.ib-top .crown{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:26px;line-height:1;filter:drop-shadow(0 4px 6px rgba(0,0,0,.4))}
.ib-top .medal{position:absolute;right:-4px;bottom:2px;z-index:2;display:grid;place-items:center;width:26px;height:26px;border-radius:50%;font:800 13px/1 system-ui,sans-serif;color:#2a1f05;background:var(--m);border:2px solid #fff;box-shadow:0 4px 10px rgba(0,0,0,.4)}
.ib-top .card{position:relative;width:100%;margin-top:-28px;padding:34px 8px 12px;background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.06));border:1px solid rgba(255,255,255,.34);border-top:3px solid var(--m);clip-path:polygon(0 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%);backdrop-filter:blur(6px)}
.ib-top .card::after{content:'';position:absolute;inset:0;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.22) 50%,transparent 60%);transform:translateX(-120%);animation:ib-shine 4.5s 1.2s infinite}
.ib-top .air{display:flex;align-items:baseline;justify-content:center;gap:5px;line-height:1}.ib-top .air small{font-size:10.5px;font-weight:800;letter-spacing:.18em;color:#cfe0ff}.ib-top .air b{font-size:38px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--m);text-shadow:0 2px 10px rgba(0,0,0,.3)}
.ib-top .pc.r1 .air b{font-size:50px}
.ib-top .qn{display:block;margin-top:4px;font-size:12px;color:#dbe7ff}.ib-top .qn::before{content:'';display:block;width:34px;height:2px;margin:6px auto;border-radius:2px;background:var(--m);opacity:.8}
.ib-top .nmx{display:block;font-size:13px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;overflow-wrap:anywhere}
.ib-top .sum{display:block;margin:16px auto 0;max-width:540px;padding:9px 18px;border-radius:10px;background:linear-gradient(180deg,#fff,#eef3fc);color:#0b1c36;text-align:center;font-size:13px;font-weight:800;box-shadow:0 10px 22px -12px rgba(0,0,0,.6),inset 0 -2px 0 #e6c35e}
@keyframes ib-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@keyframes ib-shine{0%,60%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
@media (max-width:760px){.ib-top{padding:18px 12px 14px}.ib-top .hd{font-size:19px;max-width:none}.ib-top .air b{font-size:28px}.ib-top .pc.r1 .air b{font-size:38px}.ib-top .nmx{font-size:11px}.ib-top .pod{gap:6px}}
@media (prefers-reduced-motion:reduce){.ib-top .pc,.ib-top .card::after{animation:none;transition:none}}
.ib-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 12px}
.ib-seg{display:inline-flex;padding:4px;border-radius:14px;background:#eef2f8;border:1px solid var(--line)}
.ib-seg button{all:unset;box-sizing:border-box;cursor:pointer;padding:8px 16px;border-radius:10px;font-size:13px;font-weight:800;color:var(--sub);transition:background .15s,color .15s,box-shadow .15s}
.ib-seg button[aria-pressed=true]{background:#fff;color:var(--navy);box-shadow:0 2px 8px rgba(11,28,54,.14)}
.ib-seg button:focus-visible{outline:2px solid var(--gold)}
.ib-act{display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:auto}
.ib-btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:11px;font-size:12.5px;font-weight:800;color:var(--navy);background:#fff;border:1.5px solid var(--line);transition:border-color .15s,background .15s,transform .1s}
.ib-btn:hover:not([disabled]){border-color:var(--gold);background:#fffaf0}.ib-btn:active:not([disabled]){transform:scale(.98)}.ib-btn[disabled]{opacity:.45;cursor:not-allowed}.ib-btn:focus-visible{outline:2px solid var(--gold)}
.ib-btn.gold{background:linear-gradient(135deg,#c9a24a,#a8812b);border-color:#a8812b;color:#fff}.ib-btn.danger{color:#b42318}.ib-btn.sm{padding:5px 10px;font-size:12px;border-radius:9px}
.ib-in{width:100%;min-height:38px;padding:8px 12px;border-radius:11px;border:1.5px solid var(--line);background:#fff;font:inherit;font-size:13px;color:var(--ink);outline:none;transition:border-color .15s,box-shadow .15s}
.ib-in:focus{border-color:var(--gold);box-shadow:0 0 0 3px rgba(184,146,58,.22)}
.ib-search{position:relative;flex:1 1 240px;max-width:380px}.ib-search svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);opacity:.5}.ib-search .ib-in{padding-left:34px}
.ib-alert{margin:0 0 12px;padding:10px 14px;border-radius:12px;background:#fff5f3;border:1px solid #f4c7c0;color:#b42318;font-size:13px}
.ib-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px}
.ib-f{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;gap:12px;padding:16px 16px 14px;border-radius:16px;background:#fff;border:1px solid var(--line);box-shadow:0 10px 24px -18px rgba(11,28,54,.55);transition:transform .18s,box-shadow .18s,border-color .18s;overflow:hidden}
.ib-f::before{content:'';position:absolute;left:0;top:0;right:0;height:5px;background:linear-gradient(90deg,#b8923a,#f1d98a)}
.ib-f:hover{transform:translateY(-3px);border-color:#e6d5a0;box-shadow:0 22px 34px -20px rgba(11,28,54,.6)}.ib-f:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.ib-f .top{display:flex;align-items:center;gap:13px}
.ib-f h3{margin:0;font-size:16px;line-height:1.25;font-weight:800;color:var(--navy)}
.ib-f .meta{font-size:12px;color:var(--sub)}
.ib-f .num{margin-left:auto;text-align:right;line-height:1}.ib-f .num b{display:block;font-size:26px;font-weight:800;color:var(--navy);font-variant-numeric:tabular-nums}.ib-f .num span{font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--sub)}
.ib-split{display:flex;height:8px;border-radius:99px;overflow:hidden;background:#eef2f8}.ib-split i{display:block;height:100%}
.ib-chips{display:flex;gap:5px;flex-wrap:wrap}
.ib-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:99px;font-size:11.5px;font-weight:700;background:#f4f1e8;color:var(--navy)}
.ib-chip i{width:7px;height:7px;border-radius:50%;display:inline-block}
.ib-flags{display:flex;gap:6px;flex-wrap:wrap;font-size:11.5px;font-weight:700}
.ib-flag{padding:2px 9px;border-radius:99px}.ib-flag.dup{background:#fff4dc;color:#8a5a00}.ib-flag.na{background:#fdecea;color:#b42318}.ib-flag.ok{background:#e6f5ec;color:#0f7a4c}
.ib-crumb{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 12px;padding:10px 14px;border-radius:14px;background:linear-gradient(90deg,#fffaf0,#fff);border:1px solid #ecdcae}
.ib-crumb b{font-size:15px;color:var(--navy)}
.ib-panel{margin:0 0 12px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid var(--line);box-shadow:0 6px 18px -16px rgba(11,28,54,.5)}
.ib-subjects{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.ib-pill{all:unset;box-sizing:border-box;cursor:pointer;padding:5px 13px;border-radius:99px;font-size:12.5px;font-weight:800;color:var(--navy);background:#fff;border:1.5px solid var(--line);transition:all .15s}
.ib-pill:hover{border-color:var(--gold)}.ib-pill[aria-pressed=true]{background:var(--navy);border-color:var(--navy);color:#fff}.ib-pill:focus-visible{outline:2px solid var(--gold)}
.ib-pill small{opacity:.7;font-weight:700;margin-left:3px}
.ib-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;align-items:end}
.ib-lab{display:grid;gap:4px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--sub)}
.ib-lab input[type=checkbox]{width:16px;height:16px;accent-color:#b8923a}.ib-chk{display:flex;align-items:center;gap:7px;min-height:38px;font-size:12.5px;font-weight:700;letter-spacing:0;text-transform:none;color:var(--ink)}
.ib-count{font-size:12.5px;color:var(--sub);font-weight:700}
.ib-list{border-radius:16px;background:#fff;border:1px solid var(--line);box-shadow:0 14px 30px -24px rgba(11,28,54,.55);overflow:hidden}
.ib-q{position:relative;padding:10px 14px 10px 18px;border-top:1px solid #edf0f6;transition:background .12s}.ib-q:first-child{border-top:0}
.ib-q::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--acc,#9aa7bd)}
.ib-q:hover{background:#f7faff}.ib-q.on{background:#fff9e8}
.ib-q .row{display:flex;gap:10px;align-items:flex-start}
.ib-q input[type=checkbox]{margin-top:7px;width:16px;height:16px;accent-color:#b8923a;flex:none}
.ib-q .qb{all:unset;box-sizing:border-box;cursor:pointer;flex:1;min-width:0;font-size:14px;line-height:1.5;color:var(--ink)}.ib-q .qb:focus-visible{outline:2px solid var(--gold);border-radius:6px}
.ib-q .no{display:inline-flex;align-items:center;justify-content:center;min-width:40px;margin-right:9px;padding:2px 8px;border-radius:8px;background:#e6edf9;color:#10305f;font-size:12px;font-weight:800}
.ib-q .tags{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;max-width:46%}
.ib-tag{font-size:11px;font-weight:800;padding:2px 9px;border-radius:99px;white-space:nowrap;background:#f1f3f7;color:var(--navy)}
.ib-tag.src{background:color-mix(in srgb,var(--acc) 14%,#fff);color:color-mix(in srgb,var(--acc) 70%,#000)}
.ib-tag.dup{background:#fff4dc;color:#8a5a00}.ib-tag.na{background:#fdecea;color:#b42318}.ib-tag.pyq{background:#e6f5ec;color:#0f7a4c}
.ib-by{font-size:11.5px;color:var(--sub);white-space:nowrap}
.ib-body{margin:8px 0 2px 50px;font-size:13.5px;line-height:1.6}
.ib-opts{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px}
.ib-opt{display:flex;gap:8px;padding:6px 10px;border-radius:10px;background:#f6f8fc;border:1px solid transparent}.ib-opt b{color:var(--sub);flex:none}
.ib-opt.right{background:#e8f5ee;border-color:#b7e0c8;color:#0f5c3a}.ib-opt.right b{color:#0f7a4c}
.ib-exp{margin-top:8px;padding:8px 12px;border-radius:10px;background:#faf6ea;border-left:3px solid var(--gold);font-size:12.5px;color:#4a3d12}
.ib-foot{margin-top:6px;font-size:11.5px;color:var(--sub)}
.ib-pass{margin:6px 0;padding:8px 12px;border-left:3px solid var(--gold);background:#faf6ea;border-radius:0 10px 10px 0;font-size:13px;line-height:1.55}
.ib-fig{max-width:100%;max-height:230px;border-radius:10px;border:1px solid var(--line);margin:6px 0}
.ib-more{display:flex;justify-content:center;padding:12px;border-top:1px solid #edf0f6;background:#fafbfe}
.ib-empty{padding:36px 16px;text-align:center;color:var(--sub);font-size:14px}.ib-empty b{display:block;font-size:34px;margin-bottom:6px}
.ib-sel{position:sticky;bottom:10px;z-index:5;display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding:10px 14px;border-radius:14px;color:#fff;background:linear-gradient(135deg,#0b1c36,#14336a);box-shadow:0 18px 34px -14px rgba(11,28,54,.7)}
.ib-sel b{font-size:13.5px}.ib-sel .ib-btn{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.25);color:#fff}.ib-sel .ib-btn:hover:not([disabled]){background:rgba(255,255,255,.2)}.ib-sel .ib-btn.danger{color:#ffb4a8}
.ib-table{width:100%;border-collapse:collapse;font-size:12.5px}.ib-table th{padding:8px 10px;text-align:center;background:#f3f6fb;color:var(--sub);font-size:11px;letter-spacing:.06em;text-transform:uppercase;border-bottom:1px solid var(--line)}.ib-table td{padding:7px 10px;border-bottom:1px solid #edf0f6;text-align:center}.ib-table th:first-child,.ib-table td:first-child{text-align:left}
.ib-skel{height:92px;border-radius:16px;background:linear-gradient(100deg,#eef2f8 30%,#f8fafd 50%,#eef2f8 70%);background-size:200% 100%;animation:ib-sh 1.2s infinite}
@keyframes ib-sh{to{background-position:-200% 0}}
@media (max-width:760px){.ib-hero{padding:18px 16px}.ib-hero h2{font-size:22px}.ib-q .tags{max-width:100%;justify-content:flex-start;margin-left:34px}.ib-body{margin-left:6px}.ib-opts{grid-template-columns:1fr}.ib-act{margin-left:0}}
@media (prefers-reduced-motion:reduce){.ib-f,.ib-stat.go,.ib-skel{transition:none;animation:none}}
`
const ACC = { 'Pre Mock': '#2563eb', 'Mega Mock': '#7c3aed', 'Daily practice': '#0d9488', 'Practice': '#16a34a', 'Extra (over the limit)': '#d97706' }
const accOf = r => ACC[r.source] || '#64748b'

export default function MissionSainikInstBank({ isAdmin, photoOf = n => n, staffDir = [], institute, setMsg, audit = () => {} }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState('')
  // remembered between visits (per browser): the filters, the sort and the compact view
  const saved = (() => { try { return JSON.parse(localStorage.getItem('ms-instbank-view') || '{}') } catch { return {} } })()
  const [sort, setSort] = useState(saved.sort || 'new'), [difficulty, setDifficulty] = useState(saved.difficulty || ''), [from, setFrom] = useState(saved.from || ''), [to, setTo] = useState(saved.to || '')
  const [noAnswer, setNoAnswer] = useState(!!saved.noAnswer), [dupOnly, setDupOnly] = useState(!!saved.dupOnly), [compact, setCompact] = useState(saved.compact !== false), [openIds, setOpenIds] = useState(() => new Set()), [view, setView] = useState(saved.view || 'folders'), [summary, setSummary] = useState(false), [paper, setPaper] = useState(false)
  useEffect(() => { try { localStorage.setItem('ms-instbank-view', JSON.stringify({ sort, difficulty, from, to, noAnswer, dupOnly, compact, view })) } catch { /* private mode */ } }, [sort, difficulty, from, to, noAnswer, dupOnly, compact, view])
  const [subject, setSubject] = useState(''), [teacher, setTeacher] = useState(''), [source, setSource] = useState(''), [q, setQ] = useState(''), [minPyq, setMinPyq] = useState(0), [picked, setPicked] = useState(() => new Set()), [lim, setLim] = useState(40)
  const load = useCallback(async () => {
    // every question each teacher uploaded (live table) + the extras kept in the bank table; the extras table may not exist yet, the live one is what matters
    const [live, extra] = await Promise.all([
      fetchAll(() => supabase.from('mission_sainik_questions').select('*').order('id', { ascending: false })),
      fetchAll(() => supabase.from(BANK_TABLE).select('*').order('id', { ascending: false })),
    ])
    if (live.error) { setErr(live.error.message); setRows([]); return }
    setErr(extra.error ? 'The extra-questions table could not be read (' + extra.error.message + ') — showing the uploaded questions only.' : '')
    setRows(markDuplicates([...liveToBank(live.data), ...withKey(extra.error ? [] : extra.data)]))
  }, [])
  useEffect(() => { if (isAdmin) load() }, [isAdmin, load])
  const counts = useMemo(() => subjectCounts(rows), [rows])
  const teachers = useMemo(() => teacherCounts(rows), [rows])
  const sources = useMemo(() => [...new Set((rows || []).map(r => r.source))], [rows])
  const shown = useMemo(() => sortBank(filterBank(rows, { subject, q, minPyq, teacher, source, difficulty, from, to, noAnswer, dupOnly }), sort), [rows, subject, q, minPyq, teacher, source, difficulty, from, to, noAnswer, dupOnly, sort])
  // one folder per teacher: photo, name, how many questions and from which series / subjects
  const folders = useMemo(() => {
    const m = new Map()
    ;(rows || []).forEach(r => {
      const t = r.uploaded_by || '—', f = m.get(t) || { teacher: t, total: 0, subjects: {}, sources: {}, dups: 0, noAns: 0, last: '' }
      f.total++; f.subjects[r.subject] = (f.subjects[r.subject] || 0) + 1; f.sources[r.source] = (f.sources[r.source] || 0) + 1
      if (r.dup) f.dups++; if (!/^[ABCD]$/.test(r.answer || '')) f.noAns++
      const d = String(r.created_at || '').slice(0, 10); if (d > f.last) f.last = d
      m.set(t, f)
    })
    const needle = q.trim().toLowerCase()
    return [...m.values()].filter(f => !needle || f.teacher.toLowerCase().includes(needle)).sort((a, b) => b.total - a.total || a.teacher.localeCompare(b.teacher))
  }, [rows, q])
  // the three teachers who have uploaded the most questions (ignores the folder search box)
  const top = useMemo(() => {
    const m = new Map()
    ;(rows || []).forEach(r => { const t = r.uploaded_by; if (t) m.set(t, (m.get(t) || 0) + 1) })
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    return sorted.length ? { list: sorted.slice(0, 3).map(([teacher, total], i) => ({ teacher, total, rank: i + 1 })), teachers: sorted.length, all: rows.length } : null
  }, [rows])
  const openFolder = t => { setTeacher(t); setSubject(''); setSource(''); setLim(40); setPicked(new Set()); setView('list') }
  const matrix = useMemo(() => teacherSubjectMatrix(rows), [rows])
  const dupCount = useMemo(() => (rows || []).filter(r => r.dup).length, [rows])
  const noAnswerCount = useMemo(() => (rows || []).filter(r => !/^[ABCD]$/.test(r.answer || '')).length, [rows])
  const copyQ = r => navigator.clipboard?.writeText(questionText(r)).then(() => setMsg?.('✅ Question copied'), () => setMsg?.('❌ Copy failed'))
  if (!isAdmin) return <PremiumCard title="Institute bank"><div style={{ color: PX.sub }}>🔒 The Institute Question bank is for admins only.</div></PremiumCard>
  const ticked = shown.filter(r => picked.has(r.key))
  const ids = ticked.filter(r => !r.live).map(r => r.id)   // only the extra questions can be deleted here; uploaded ones belong to their papers
  const toggle = id => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const exportRows = ticked.length ? ticked : shown
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(bankToJson(exportRows, { institute: institute?.name || '' }), null, 1)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `Institute_bank_${subject || 'all'}.json`.replace(/\s+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000)
    audit('inst_bank_export', subject || 'all', { count: exportRows.length })
  }
  const del = async () => {
    if (!ids.length || !window.confirm(`Delete ${ids.length} question${ids.length === 1 ? '' : 's'} from the Institute Question bank? This cannot be undone.`)) return
    const { error } = await supabase.from(BANK_TABLE).delete().in('id', ids)
    if (error) return setMsg?.('❌ ' + error.message)
    audit('inst_bank_delete', subject || 'all', { count: ids.length }); setPicked(new Set()); setMsg?.(`🗑 ${ids.length} deleted`); load()
  }
  const subjectOpts = counts
  const total = rows ? rows.length : 0
  const SRC_ORDER = Object.keys(ACC)
  return (
    <div className="ib">
      <style>{CSS}</style>
      <section className="ib-hero" aria-label="Institute Question bank">
        <div className="kick">🏛 Institute <span className="lock">🔒 Admin only</span></div>
        <h2>Question Bank</h2>
        <p>Every question each teacher has uploaded — Pre, Mega, Daily and Practice — plus the extras kept over a practice limit, for every subject.</p>
        <div className="ib-stats">
          <div className="ib-stat"><b>{rows ? total : '–'}</b><span>Questions</span></div>
          <div className="ib-stat"><b>{rows ? teachers.length : '–'}</b><span>Teachers</span></div>
          <div className="ib-stat"><b>{rows ? counts.length : '–'}</b><span>Subjects</span></div>
          <button type="button" className={'ib-stat go' + (dupCount ? ' warn' : '')} onClick={() => { setView('list'); setDupOnly(true); setNoAnswer(false); setTeacher('') }} title="Show the questions typed more than once"><b>{rows ? dupCount : '–'}</b><span>Duplicates</span></button>
          <button type="button" className={'ib-stat go' + (noAnswerCount ? ' bad' : '')} onClick={() => { setView('list'); setNoAnswer(true); setDupOnly(false); setTeacher('') }} title="Show the questions with no answer key"><b>{rows ? noAnswerCount : '–'}</b><span>No answer key</span></button>
        </div>
      </section>

      {top && (
        <section className="ib-top" aria-label="Top contributors">
          <div className="hd">Top contributors<i /></div>
          <div className="pod">
            {top.list.map(t => (
              <button key={t.teacher} type="button" className={'pc r' + t.rank} onClick={() => openFolder(t.teacher)} aria-label={`Rank ${t.rank}: ${t.teacher}, ${t.total} questions. Open folder`}>
                <span className="ph"><Avatar name={t.teacher} photoName={photoOf(t.teacher)} size={t.rank === 1 ? 112 : 88} />{t.rank === 1 && <span className="crown" aria-hidden="true">👑</span>}<span className="medal" aria-hidden="true">{t.rank}</span></span>
                <span className="card"><span className="air"><small>RANK</small><b>{t.rank}</b></span><span className="qn">{t.total} question{t.total === 1 ? '' : 's'}</span><span className="nmx">{t.teacher}</span></span>
              </button>))}
          </div>
          <span className="sum">{top.all} questions uploaded by {top.teachers} teacher{top.teachers === 1 ? '' : 's'}</span>
        </section>)}

      <div className="ib-bar">
        <div className="ib-seg" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'folders'} onClick={() => { setTeacher(''); setView('folders') }}>📁 Teacher folders</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>☰ All questions</button>
        </div>
        {view === 'folders' && <label className="ib-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><input className="ib-in" placeholder="Find a teacher…" aria-label="Find a teacher folder" value={q} onChange={e => setQ(e.target.value)} /></label>}
        <span className="ib-act">
          <button type="button" className="ib-btn" disabled={!exportRows.length} onClick={exportJson} title="The builders' bank file: import it into any test and section">⬇ Bank file</button>
          <button type="button" className="ib-btn" disabled={!exportRows.length} onClick={() => downloadCsv(`Institute_bank_${subject || 'all'}.csv`.replace(/\s+/g, '_'), bankCsv(exportRows))}>⬇ CSV</button>
          <button type="button" className="ib-btn" disabled={!rows?.length} onClick={() => downloadCsv('Teacher_upload_report.csv', teacherReportCsv(rows))} title="How many questions each teacher uploaded, per subject">⬇ Teacher report</button>
        </span>
      </div>

      {err && <div role="alert" className="ib-alert">❌ {err}{/relation|does not exist|schema cache/i.test(err) ? ' — run supabase/migrations/20270109_institute_question_bank.sql in Supabase.' : ''}</div>}

      {view === 'folders' && (rows === null ? (
        <div className="ib-folders" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="ib-skel" />)}</div>
      ) : !folders.length ? <div className="ib-empty"><b>📁</b>No teacher folder yet.</div> : (
        <div className="ib-folders">
          {folders.map(f => {
            const subs = Object.entries(f.subjects).sort((a, b) => b[1] - a[1]), srcs = Object.entries(f.sources).sort((a, b) => SRC_ORDER.indexOf(a[0]) - SRC_ORDER.indexOf(b[0]))
            return (
              <button key={f.teacher} type="button" className="ib-f" onClick={() => openFolder(f.teacher)} aria-label={`Open ${f.teacher}'s folder, ${f.total} questions`}>
                <span className="top">
                  <Avatar name={f.teacher} photoName={photoOf(f.teacher)} size={60} />
                  <span style={{ minWidth: 0 }}><h3>{f.teacher}</h3><span className="meta">{f.last ? `Last upload ${f.last}` : 'No uploads yet'}</span></span>
                  <span className="num"><b>{f.total}</b><span>question{f.total === 1 ? '' : 's'}</span></span>
                </span>
                <span className="ib-split" role="img" aria-label={srcs.map(([s, n]) => `${s} ${n}`).join(', ')}>{srcs.map(([s, n]) => <i key={s} title={`${s}: ${n}`} style={{ width: `${(n / f.total) * 100}%`, background: ACC[s] || '#64748b' }} />)}</span>
                <span className="ib-chips">{srcs.map(([s, n]) => <span key={s} className="ib-chip"><i style={{ background: ACC[s] || '#64748b' }} />{s} {n}</span>)}</span>
                <span className="ib-chips">{subs.slice(0, 6).map(([s, n]) => <span key={s} className="ib-chip" style={{ background: '#eef2f8' }}>{s} <b>{n}</b></span>)}{subs.length > 6 && <span className="ib-chip">+{subs.length - 6}</span>}</span>
                <span className="ib-flags">{f.dups ? <span className="ib-flag dup">⚠ {f.dups} duplicate</span> : null}{f.noAns ? <span className="ib-flag na">{f.noAns} no answer</span> : null}{!f.dups && !f.noAns ? <span className="ib-flag ok">✓ All clean</span> : null}</span>
              </button>)
          })}
        </div>))}

      {view === 'list' && (
        <>
          {teacher && (
            <div className="ib-crumb">📂 <Avatar name={teacher} photoName={photoOf(teacher)} size={34} /><b>{teacher}'s folder</b><span className="ib-count">{shown.length} question{shown.length === 1 ? '' : 's'} shown</span>
              <button type="button" className="ib-btn gold sm" style={{ marginLeft: 'auto' }} disabled={!shown.length} onClick={() => setPaper(true)} title="See everything this teacher uploaded as a question paper">📄 Preview as question paper</button>
              <button type="button" className="ib-btn sm" onClick={() => { setTeacher(''); setView('folders') }}>← All folders</button></div>)}
          <div className="ib-panel">
            <div className="ib-subjects" role="group" aria-label="Subject">
              <button type="button" className="ib-pill" aria-pressed={!subject} onClick={() => setSubject('')}>All<small>{rows ? rows.length : ''}</small></button>
              {subjectOpts.map(([s, n]) => <button key={s} type="button" className="ib-pill" aria-pressed={subject === s} onClick={() => setSubject(subject === s ? '' : s)}>{s}<small>{n}</small></button>)}
            </div>
            <div className="ib-grid">
              <label className="ib-lab">Search<input className="ib-in" placeholder="Question, option, topic, teacher…" aria-label="Search the Institute bank" value={q} onChange={e => { setQ(e.target.value); setLim(40) }} /></label>
              <label className="ib-lab">Teacher<select className="ib-in" value={teacher} onChange={e => { setTeacher(e.target.value); setLim(40) }}><option value="">All teachers</option>{teachers.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</select></label>
              <label className="ib-lab">From<select className="ib-in" value={source} onChange={e => { setSource(e.target.value); setLim(40) }}><option value="">Everywhere</option>{sources.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
              <label className="ib-lab">Sort<select className="ib-in" value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="ib-lab">Level<select className="ib-in" value={difficulty} onChange={e => setDifficulty(e.target.value)}><option value="">Any</option><option>Easy</option><option>Medium</option><option>Hard</option><option value="none">Not set</option></select></label>
              <label className="ib-lab">PYQ match<select className="ib-in" value={minPyq} onChange={e => setMinPyq(Number(e.target.value))}><option value={0}>Any</option><option value={35}>35%+ (close)</option><option value={60}>60%+ (strong)</option></select></label>
              <label className="ib-lab">Uploaded from<input type="date" className="ib-in" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} aria-label="From date" /></label>
              <label className="ib-lab">Uploaded to<input type="date" className="ib-in" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} aria-label="To date" /></label>
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
              <label className="ib-chk"><input type="checkbox" checked={noAnswer} onChange={e => setNoAnswer(e.target.checked)} style={{ accentColor: '#b8923a' }} />No answer key</label>
              <label className="ib-chk"><input type="checkbox" checked={dupOnly} onChange={e => setDupOnly(e.target.checked)} style={{ accentColor: '#b8923a' }} />Duplicates only ({dupCount})</label>
              <label className="ib-chk"><input type="checkbox" checked={compact} onChange={e => setCompact(e.target.checked)} style={{ accentColor: '#b8923a' }} />Collapsed rows</label>
              <button type="button" className="ib-btn sm" onClick={() => setSummary(v => !v)}>{summary ? 'Hide' : 'Show'} teacher summary</button>
              <button type="button" className="ib-btn sm" onClick={() => { setSubject(''); setTeacher(''); setSource(''); setQ(''); setMinPyq(0); setDifficulty(''); setFrom(''); setTo(''); setNoAnswer(false); setDupOnly(false); setLim(40) }}>Clear filters</button>
              <span className="ib-count" style={{ marginLeft: 'auto' }}>{shown.length} shown{ticked.length ? ` · ${ticked.length} ticked` : ''}</span>
              {shown.length > 0 && <button type="button" className="ib-btn sm" onClick={() => setPaper(true)} title="Show the questions below (or the ticked ones) as a question paper">📄 Paper preview</button>}
              {shown.length > 0 && <button type="button" className="ib-btn sm" onClick={() => setPicked(ticked.length === shown.length ? new Set() : new Set(shown.map(r => r.key)))}>{ticked.length === shown.length ? 'Untick all' : 'Tick all shown'}</button>}
            </div>
          </div>
          {summary && rows && (
            <div className="ib-panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="ib-table">
                <thead><tr><th>Teacher</th>{matrix.subjects.map(s => <th key={s}>{s}</th>)}<th>Total</th></tr></thead>
                <tbody>{matrix.teachers.map(t => (
                  <tr key={t.teacher}><td><button type="button" className="ib-btn sm" onClick={() => { setTeacher(t.teacher); setLim(40) }}>{t.teacher}</button></td>{matrix.subjects.map(s => <td key={s}>{t.by[s] || ''}</td>)}<td style={{ fontWeight: 800 }}>{t.total}</td></tr>))}</tbody>
              </table>
            </div>)}

          {rows === null ? <div className="ib-folders" aria-busy="true">{[0, 1, 2].map(i => <div key={i} className="ib-skel" />)}</div>
            : !shown.length ? <div className="ib-list"><div className="ib-empty"><b>🔎</b>{rows.length ? 'No question matches these filters.' : 'The bank is empty. Teachers’ uploads appear here.'}</div></div> : (
              <div className="ib-list">
                {shown.slice(0, lim).map((r, i) => {
                  const isOpen = !compact || openIds.has(r.key), no = i + 1, fig = r.image_data || ''
                  return (
                    <div key={r.key} className={'ib-q' + (picked.has(r.key) ? ' on' : '')} style={{ '--acc': accOf(r) }}>
                      <div className="row">
                        <input type="checkbox" checked={picked.has(r.key)} onChange={() => toggle(r.key)} aria-label={`Select question ${no}`} />
                        <button type="button" className="qb" aria-expanded={isOpen} onClick={() => setOpenIds(o => { const n = new Set(o); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n })}>
                          <span className="no">Q{no}</span>{r.passage ? <span title="Has a reading passage">📖 </span> : null}{fig ? <span title="Has a figure">🖼 </span> : null}
                          <span dangerouslySetInnerHTML={{ __html: mathToHtml(r.question) }} />
                        </button>
                        <span className="tags">
                          {r.uploaded_by && <span className="ib-by" title={`Set by ${r.uploaded_by}`}>{r.uploaded_by}</span>}
                          <span className="ib-tag">{r.subject}</span>
                          <span className="ib-tag src">{r.source}{r.test_no ? ` · ${r.series === 'mega' ? 'MMT' : r.series === 'pre' ? 'PMT' : 'Set'}-${String(r.test_no).padStart(2, '0')}` : ''}</span>
                          {r.difficulty && <span className="ib-by">{r.difficulty}</span>}
                          {r.pyq_score != null && <span className="ib-tag pyq">PYQ {r.pyq_score}%</span>}
                          {r.dup ? <span className="ib-tag dup">duplicate ×{r.dup}</span> : null}
                          {!/^[ABCD]$/.test(r.answer || '') && <span className="ib-tag na">no answer</span>}
                          <button type="button" className="ib-btn sm" onClick={() => copyQ(r)} aria-label="Copy question" title="Copy this question">⧉</button>
                        </span>
                      </div>
                      {isOpen && (
                        <div className="ib-body">
                          {r.passage && <div className="ib-pass" dangerouslySetInnerHTML={{ __html: mathToHtml(r.passage) }} />}
                          {fig && <img className="ib-fig" src={fig} alt="Figure" loading="lazy" />}
                          <div className="ib-opts">{['A', 'B', 'C', 'D'].map(k => <div key={k} className={'ib-opt' + (r.answer === k ? ' right' : '')}><b>({k})</b><span dangerouslySetInnerHTML={{ __html: mathToHtml(r['option_' + k.toLowerCase()]) }} />{r.answer === k ? <span style={{ marginLeft: 'auto' }}>✓</span> : null}</div>)}</div>
                          {r.explanation && <div className="ib-exp"><b>Explanation:</b> <span dangerouslySetInnerHTML={{ __html: mathToHtml(r.explanation) }} /></div>}
                          <div className="ib-foot">{[r.topic, r.uploaded_by, String(r.created_at || '').slice(0, 10), r.pyq_ref].filter(Boolean).join(' · ')}</div>
                        </div>)}
                    </div>)
                })}
                {shown.length > lim && <div className="ib-more"><button type="button" className="ib-btn" onClick={() => setLim(l => l + 40)}>Show more ({shown.length - lim} left)</button></div>}
              </div>)}

          {ticked.length > 0 && (
            <div className="ib-sel" role="region" aria-label="Selected questions">
              <b>{ticked.length} ticked</b>
              <button type="button" className="ib-btn sm" onClick={() => setPaper(true)}>📄 Paper preview</button>
              <button type="button" className="ib-btn sm" onClick={exportJson}>⬇ Bank file</button>
              <button type="button" className="ib-btn sm" onClick={() => downloadCsv(`Institute_bank_${subject || 'all'}.csv`.replace(/\s+/g, '_'), bankCsv(exportRows))}>⬇ CSV</button>
              <button type="button" className="ib-btn sm danger" disabled={!ids.length} onClick={del} title={ids.length ? '' : 'Uploaded questions belong to their papers and cannot be deleted here'}>🗑 Delete {ids.length || ''}</button>
              <button type="button" className="ib-btn sm" style={{ marginLeft: 'auto' }} onClick={() => setPicked(new Set())}>Clear</button>
            </div>)}
        </>
      )}
      {paper && <MissionSainikBankPaper rows={ticked.length ? ticked : shown} who={teacher}  photoName={teacher ? photoOf(teacher) : ''} role={(() => { const f = teacher ? staffDir.find(x => x.name === photoOf(teacher)) : null; return f ? [f.designation, f.department].filter(Boolean).join(' · ') : '' })()} institute={institute?.name || ''} onClose={() => setPaper(false)} />}
    </div>
  )
}
