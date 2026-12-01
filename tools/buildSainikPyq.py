"""Build public/sainik-pyq/ (pyq.json + img/) for Mission Sainik → Sainik PYQs from the GNSI chapter-wise PYQ booklet.
Usage: pandoc Booklet.docx -t markdown --wrap=none --extract-media=med -o b.md
       python3 tools/buildSainikPyq.py b.md med/media public/sainik-pyq
"""
import json, os, re, shutil, sys

src, media_dir, out_dir = sys.argv[1:4]
lines = open(src, encoding='utf-8').read().split('\n')

def clean(s):
    s = re.sub(r'\\(.)', r'\1', s)           # pandoc escapes
    s = s.replace('**', '').replace(' ', ' ')
    s = re.sub(r'(?<!\w)\*(?!\s)|(?<!\s)\*(?!\w)', '', s)  # italics markers
    s = s.replace('---', '—').replace('--', '–')
    s = re.sub(r'\s+', ' ', s).strip()
    return s

SMALL = {'at', 'and', 'of', 'the', 'in', 'on', 'with', 'a', 'an', 'to', 'for', 'or'}
def titled(s):
    out = []
    for i, x in enumerate(s.lower().split(' ')):
        pre = '(' if x.startswith('(') else ''
        core = x[len(pre):]
        if core.rstrip(')') in ('lcm', 'hcf', 'erp', 'gk'):
            core = core.upper()
        elif not (i and not pre and core in SMALL) and core[:1].isalpha():
            core = '/'.join(w[:1].upper() + w[1:] for w in core.split('/'))
        out.append(pre + core)
    return ' '.join(out).replace('ERP Ch-', 'ERP Ch-')

IMG = re.compile(r'!\[[^\]]*\]\(([^)]+)\)(\{[^}]*\})?')
SUBJECTS = {'1': ('maths', 'Mathematics'), '2': ('intelligence', 'Intelligence'),
            '3': ('language', 'Language (English)'), '4': ('gk', 'General Knowledge')}

os.makedirs(os.path.join(out_dir, 'img'), exist_ok=True)
used_imgs = {}

def take_imgs(text):
    out = []
    for m in IMG.finditer(text):
        name = os.path.basename(m.group(1))
        used_imgs[name] = True
        w = re.search(r'width="([\d.]+)in"', m.group(2) or '')
        out.append({'src': 'img/' + name, 'w': round(float(w.group(1)) * 96) if w else None})
    return out, IMG.sub('', text)

def split_opts(text, start='a'):
    # option labels must come in order (a)(b)(c)(d); "(a)" inside "Figure (a)" or "both (a) and (b)" stays text
    marks, want = [], start
    for m in re.finditer(r'\(([a-d])\)', text):
        if m.group(1) == want:
            marks.append(m); want = chr(ord(want) + 1)
    if not marks:
        return text.strip(), []
    lead = text[:marks[0].start()].strip()
    opts = [{'k': m.group(1), 't': text[m.end():(marks[i + 1].start() if i + 1 < len(marks) else len(text))].strip()} for i, m in enumerate(marks)]
    return lead, opts

subjects, subj, chap, year, q = [], None, None, None, None
in_answers = False
started = False

def new_q(no, text):
    imgs, text = take_imgs(text)
    return {'no': no, 't': clean(text), 'opts': [], 'img': imgs, 'extra': []}

for raw in lines:
    line = raw.rstrip()
    body = line[1:].strip() if line.startswith('>') else line.strip()
    m = re.match(r'^\*\*PART (\d) · (.+?)\*\*$', line)
    if m:
        started = True
        sid, title = SUBJECTS[m.group(1)]
        subj = {'id': sid, 'title': title, 'intro': '', 'chapters': []}
        subjects.append(subj); chap = None; q = None; in_answers = False
        continue
    if not started:
        continue
    m = re.match(r'^\*\*CHAPTER (\d+) · (.+?)\*\*$', line)
    if m:
        chap = {'no': int(m.group(1)), 'title': titled(clean(m.group(2))), 'meta': {}, 'years': [], 'answers': {}}
        subj['chapters'].append(chap); year = None; q = None; in_answers = False
        continue
    if chap is None:
        if subj and line.startswith('*') and not subj['intro']:
            subj['intro'] = clean(line)
        elif subj and line.startswith('Most asked'):
            subj['most'] = clean(line)
        continue
    if line == '**Answers**':
        in_answers = True; q = None
        continue
    if in_answers:
        m = re.match(r'^(\d{4}):\s*(.+)$', clean(body))
        if m:
            for pair in m.group(2).split(','):
                pm = re.match(r'\s*(\d+)\s*-\s*(.+?)\s*$', pair)
                if pm:
                    chap['answers'].setdefault(m.group(1), {})[pm.group(1)] = pm.group(2)
        continue
    m = re.match(r'^\*\*(\d{4})\*\*$', line)
    if m:
        year = {'y': int(m.group(1)), 'items': []}
        chap['years'].append(year); q = None
        continue
    if year is None:
        mm = re.match(r'^\*\*(PYQs[^*]*|Style:|Level and logic:|Expert level:)\*\*\s*(.*)$', line)
        if mm:
            key = {'Style:': 'style', 'Level and logic:': 'level', 'Expert level:': 'expert'}.get(mm.group(1), 'count')
            chap['meta'][key] = clean(mm.group(2) if key != 'count' else mm.group(1))
        elif line.startswith('Types asked'):
            chap['meta']['types'] = clean(line)
        elif line.strip():
            chap['meta'].setdefault('other', []).append(clean(line))
        continue
    m = re.match(r'^\*\*(\d+)\.\*\*\s*(.*)$', line)
    if m:
        q = new_q(int(m.group(1)), m.group(2))
        year['items'].append({'q': q})
        continue
    if not body:
        continue
    if not line.startswith('>') and IMG.fullmatch(line.strip()):
        q = {'no': None, 't': '', 'opts': [], 'img': take_imgs(line)[0], 'extra': [], 'fig': True}
        year['items'].append({'q': q}); q = None
        continue
    if line.startswith('*') and not line.startswith('**') and q is None or (line.startswith('*') and not line.startswith('**') and not line.startswith('>')):
        # passage / directions note before questions
        imgs, t = take_imgs(line)
        year['items'].append({'note': clean(t), 'img': imgs}); q = None
        continue
    if q is None:
        imgs, t = take_imgs(body)
        if t.strip() or imgs:
            year['items'].append({'note': clean(t), 'img': imgs})
        continue
    imgs, t = take_imgs(body)
    q['img'] += imgs
    t = clean(t)
    if not t:
        continue
    nxt = chr(ord(q['opts'][-1]['k']) + 1) if q['opts'] else 'a'
    lead, opts = split_opts(t, nxt)
    if opts:
        if lead:
            q['extra'].append(lead)
        q['opts'] += opts
    else:
        q['extra'].append(t)

# attach answers
total = 0
for s in subjects:
    n = 0
    for c in s['chapters']:
        for y in c['years']:
            ans = c['answers'].get(str(y['y']), {})
            used = {str(it['q']['no']) for it in y['items'] if 'q' in it and it['q']['no'] is not None}
            spare = sorted((k for k in ans if k not in used), key=int)
            for it in y['items']:
                if 'q' in it and it['q']['no'] is None and spare:
                    it['q']['no'] = int(spare.pop(0))
            if spare: print('unmatched answers', s['id'], c['title'], y['y'], spare)
            for it in y['items']:
                if 'q' in it:
                    a = ans.get(str(it['q']['no']))
                    if a: it['q']['ans'] = a
                    if not it['q']['extra']: del it['q']['extra']
                    if not it['q']['img']: del it['q']['img']
                    n += 1
                elif not it.get('img'):
                    it.pop('img', None)
        for y in c['years']:
            if all('q' in it for it in y['items']):
                y['items'].sort(key=lambda it: it['q']['no'])
        c['count'] = sum(1 for y in c['years'] for it in y['items'] if 'q' in it)
        del c['answers']
    s['count'] = n; total += n

from PIL import Image
for name in used_imgs:
    im = Image.open(os.path.join(media_dir, name))
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
    im.save(os.path.join(out_dir, 'img', name.rsplit('.', 1)[0] + '.webp'), 'WEBP', quality=82, method=6)
for s in subjects:
    for c in s['chapters']:
        for y in c['years']:
            for it in y['items']:
                for im in (it['q'].get('img', []) if 'q' in it else it.get('img', [])):
                    im['src'] = im['src'].rsplit('.', 1)[0] + '.webp'
json.dump({'title': 'AISSEE Class VI · Chapter-wise PYQs 2018–2026', 'years': list(range(2018, 2027)),
           'total': total, 'subjects': subjects},
          open(os.path.join(out_dir, 'pyq.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('total', total, {s['id']: (s['count'], len(s['chapters'])) for s in subjects}, 'imgs', len(used_imgs))
