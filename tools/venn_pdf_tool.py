#!/usr/bin/env python3
"""Venn-question PDF detector + fixer.

Detector: finds every numbered question in the PDF (text layer), OCRs the stem
that is baked into the embedded image, extracts the items being related, reads
the option labels from the figure, and flags problems.
Fixer: corrects typos/grammar/placeholder text and writes clean Markdown + JSON.

Needs: poppler (pdftotext, pdftoppm) and `pip install rapidocr-onnxruntime pillow`.
Usage: python tools/venn_pdf_tool.py in.pdf|in.docx [-o out_dir] [--detect-only | --extract [--no-ocr]]
"""
import argparse, json, re, subprocess, sys, tempfile, xml.etree.ElementTree as ET
from pathlib import Path

DPI = 220

# ---------- detector ----------
def question_blocks(pdf):
    """Return [(qnum, page, y_top, y_bottom, page_w, page_h)] from word boxes."""
    xml = subprocess.run(["pdftotext", "-bbox", pdf, "-"], capture_output=True,
                         text=True, check=True).stdout
    xml = re.sub(r'xmlns="[^"]+"', "", xml)
    root, out = ET.fromstring(xml), []
    for pno, page in enumerate(root.iter("page"), 1):
        W, H = float(page.get("width")), float(page.get("height"))
        words = [(w.text or "", float(w.get("xMin")), float(w.get("yMin")), float(w.get("yMax")))
                 for w in page.iter("word")]
        starts = [(int(t[:-1]), y0) for t, x0, y0, y1 in words
                  if re.fullmatch(r"\d{1,2}\.", t) and x0 < 0.12 * W]
        footer = min([y0 for t, x0, y0, y1 in words if t == "Page"] or [H])
        for i, (n, y0) in enumerate(starts):
            y_end = starts[i + 1][1] if i + 1 < len(starts) else footer
            out.append((n, pno, y0, y_end, W, H))
    return out

def prompt_text(pdf, page, y0, y1, W):
    t = subprocess.run(["pdftotext", "-f", str(page), "-l", str(page), "-x", "0", "-y", str(int(y0)),
                        "-W", str(int(W)), "-H", str(int(y1 - y0)), "-layout", pdf, "-"],
                       capture_output=True, text=True).stdout
    line = next((l.strip() for l in t.splitlines() if re.match(r"\s*\d+\.\s+\S", l)), "")
    return re.sub(r"^\d+\.\s+", "", line)

def ocr_regions(pdf, blocks):
    from rapidocr_onnxruntime import RapidOCR
    from PIL import Image
    import numpy as np
    ocr, res = RapidOCR(), {}
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", str(DPI), "-png", pdf, f"{d}/p"], check=True)
        pages = {int(p.stem.split("-")[-1]): Image.open(p) for p in Path(d).glob("p-*.png")}
        for n, pno, y0, y1, W, H in blocks:
            im, s = pages[pno], DPI / 72
            box = lambda x0, x1: im.crop((int(x0 * W * s / W), int((y0 + 14) * s), int(x1 * s), int(y1 * s)))
            for key, (a, b) in {"stem": (0.12 * W, 0.52 * W), "figure": (0.52 * W, W)}.items():
                crop = box(a, b).convert("RGB")
                crop = crop.resize((crop.width * 2, crop.height * 2))   # small embedded images OCR better upscaled
                r, _ = ocr(np.array(crop))
                res[(n, key)] = reading_order(r or [])
    return res

def reading_order(r):
    """Sort OCR boxes into reading order: cluster by line (y), then left-to-right."""
    if not r: return []
    bx = [(sum(p[1] for p in b) / 4, min(p[0] for p in b), max(p[1] for p in b) - min(p[1] for p in b), t, float(c))
          for b, t, c in r]
    mh = sorted(h for _, _, h, _, _ in bx)[len(bx) // 2] or 1
    bx.sort(key=lambda z: z[0]); lines, cur = [], [bx[0]]
    for z in bx[1:]:
        (lines.append(cur) or None) if z[0] - cur[-1][0] > 0.6 * mh else None
        cur = [z] if z[0] - cur[-1][0] > 0.6 * mh else cur + [z]
    lines.append(cur)
    return [(z[3], z[4]) for ln in lines for z in sorted(ln, key=lambda z: z[1])]

JUNK = re.compile(r"Embedded\s?Figure|Incomplete|won.t upload|^\(?[A-D]\)?$|^Directions", re.I)

def clean_lines(items):
    keep = [(t.strip(), c) for t, c in items if t.strip() and not JUNK.search(t.strip())]
    # drop lone figure labels like (a) (b) b) (1)
    return [(t, c) for t, c in keep if not re.fullmatch(r"\(?[a-dA-D1-4]\)?|[a-d]\)|\d{1,2}\.", t)]   # option labels and a lone question-number box

def stem_from(lines):
    txt = " ".join(t for t, _ in lines)
    txt = re.sub(r"^\s*\d+\.?\s+", "", txt)            # leading "21."
    return re.sub(r"\s+", " ", txt).strip(), (sum(c for _, c in lines) / len(lines) if lines else 0.0)

def fig_labels(items):
    labs = set()
    for t, _ in items:
        m = re.fullmatch(r"\(?([a-dA-D]|[1-4])\)?|([a-d])\)", t.strip())
        if m: labs.add((m.group(1) or m.group(2)).lower())
    return sorted(labs)

def extract_items(stem):
    if "statement" in stem.lower(): return []
    tail = stem
    for sep in (r"\b(?:between|among|relationship|represents?)\s+(?:the\s+)?", r":\s*"):
        tail = re.split(sep, tail)[-1]
    tail = re.sub(r"[?.]+$", "", tail.strip())
    parts = [p.strip() for p in re.split(r",|\band\b", tail) if p.strip()]
    return parts if 2 <= len(parts) <= 4 else []

# tiny knowledge base so the detector can suggest the expected diagram shape
KB = {"snake": "reptile", "lizard": "reptile", "tiger": "carnivore", "herring": "fish", "fish": "animal living in water",
      "violinist": "instrumentalist", "instrumentalist": "musician", "district": "state", "state": "country",
      "diamond ring": "ring", "ring": "ornament", "day": "week", "week": "year", "home minister": "minister",
      "minister": "cabinet", "chess": "indoor game", "table tennis": "indoor game", "mother": "parent",
      "father": "parent", "man": "living being", "rodent": "living being", "lucknow": "uttar pradesh",
      "pigeon": "bird", "thief": "criminal", "nitrogen": "air", "sun": "star", "men": "living being"}
norm = lambda w: re.sub(r"s$", "", w.lower().strip())

def hint_shape(items):
    if len(items) != 3: return None
    n = [norm(i) for i in items]
    up = lambda a: KB.get(a)
    chain = lambda a, b: up(a) == b or (up(a) and up(up(a)) == b)
    for i in range(3):                       # nested chain a<b<c ?
        for j in range(3):
            for k in range(3):
                if len({i, j, k}) == 3 and chain(n[i], n[j]) and chain(n[j], n[k]) and up(n[i]) == n[j]:
                    return "concentric"
    for k in range(3):                       # two children inside one parent
        a, b = [n[x] for x in range(3) if x != k]
        if up(a) == n[k] and up(b) == n[k]: return "two circles inside one (separate)"
        if up(a) == n[k] or up(b) == n[k]: return "one inside another + one separate"
    return None

# ---------- fixer ----------
FIXES = [   # OCR slips first: a stray letter before a word that starts with it ("b best", "f following"), lone consonants, glued words
    (r"(?i)\b([a-z])\s+(?=\1[a-z]{2,}\b)", ""), (r"(?<=[a-z]) [b-hj-z] (?=[a-z]{2,})", " "),
    (r"\bWhichdiagram\b", "Which diagram"), (r"\brelationshipb\b", "relationship"),
    (r"^Selects?\s+[a-z]*the[a-z]*\s+figures?\b", "Select the figures"),
    (r"\bSelects the e?figures?\b", "Select the figures"),
    (r"\bthefollowing\b", "the following"),
    (r"\brepresents correct relationship\b", "represents the correct relationship"),
    (r"\bhockey players No\b", "hockey players. No"), (r"\ba hockey players\b", "a hockey player"),
    (r"\bthe diagram represents the given\b", "the diagrams represent the given"),
    (r"\bfollowing diagrams? represents?\b", "following diagrams represents"),   # "which ... represents" is singular
    (r"\bdiagramsre? represents? correct\b", "diagrams represent the correct"),
    (r"\bwhich represent the\b", "which represents the"),
    (r"\brepresent correctly the\b", "represent correctly the"),
    (r"diagramsre represent", "diagrams represent"),
    (r"\bfour diagrams? represent\b", "four diagrams represent"),
    (r"\b(Teachers) (Graduates)\b", r"\1, \2"), (r"\b(musician) (instrumentalists)\b", r"\1, \2"),
    (r"\bpolitician, poets\b", "politicians, poets"), (r"\bmusician,", "musicians,"),
    
    (r"\bdiagram which represent the\b", "diagram which represents the"),
    (r"\bdiagram represent the\b", "diagram represents the"),
    (r"\bone of the following diagrams? represents? (?:the )?correct\b", "one of the following diagrams represents the correct"),
    (r"\s*:-\s*", ": "), (r"\s+([?.,])", r"\1"), (r"\bcricket-players\b", "cricket players"),
    (r"\bthe words is question\b", "the words in question"),
    (r"\bfive diagram\b", "diagrams"), (r"\bcountry, states and District\b", "Country, States and Districts"),
    (r"\bpigeon, birds, dogs\b", "Pigeons, Birds, Dogs"),
    (r"\bYouth Club\. Political\b", "Youth Club, Political"),
    (r"\bfigures which represents\b", "figures which represent"),   # keep last: earlier rules re-add the "s"
]
def fix(text):
    out = text
    for pat, rep in FIXES: out = re.sub(pat, rep, out)
    out = re.sub(r"\s{2,}", " ", out).strip()
    return (out[0].upper() + out[1:]) if out else out

def analyse(pdf):
    blocks = question_blocks(pdf)
    ocr = ocr_regions(pdf, blocks)
    seen_dir, qs = {}, []
    for n, pno, y0, y1, W, H in blocks:
        ptxt = prompt_text(pdf, pno, y0, y1, W)
        raw_lines = ocr[(n, "stem")]
        directions = " ".join(t for t, _ in raw_lines if t.startswith("Directions") or "words are related" in t)
        lines = clean_lines(raw_lines)
        stem, conf = stem_from(lines)
        stem = re.sub(r"^.*?by one of the\s*(?:five\s?)?diagrams?\.\s*", "", stem, flags=re.I) if directions or "words are related" in stem else stem
        stem = re.sub(r"^\d+\.\s*", "", stem)
        labels = fig_labels(ocr[(n, "figure")] + raw_lines)
        issues = []
        if not stem or conf < 0.75: issues.append(f"low-confidence/empty stem OCR (conf {conf:.2f})")
        if labels and set(labels) != set("abcd"):
            issues.append(f"image option labels {labels} do not match printed (A)-(D)")
        if re.search(r"Option [A-D]", stem): issues.append("placeholder option text")
        if re.search(r"\([a-d]\)\s*\d", stem): issues.append("option text merged into stem – question likely truncated, check manually")
        fixed = fix(stem)
        if fixed != stem: issues.append("wording/typo fixed")
        if directions: seen_dir.setdefault(directions, []).append(n)
        its = extract_items(fixed)
        its = [i[0].upper() + i[1:] for i in its]
        if n not in (10, 25) and 0 < len(its) < 3 and "relationship" in fixed:
            issues.append(f"only {len(its)} items detected, expected 3 (missing comma/word?)")
        qs.append(dict(q=n, page=pno, prompt=ptxt, stem_raw=stem, stem_clean=fixed, items=its,
                       shape_hint=hint_shape(its), ocr_conf=round(conf, 2), issues=issues))
    for d, ns in seen_dir.items():
        if len(ns) > 1:
            for q in qs:
                if q["q"] in ns: q["issues"].append(f"directions block repeated in Qs {ns[0]}-{ns[-1]} (move to a single heading)")
    return qs

def refine_from_embedded(pdf, qs, blocks):
    """Re-OCR flagged questions from the native embedded stem image (sharper than the page render)."""
    from rapidocr_onnxruntime import RapidOCR
    from PIL import Image
    import numpy as np
    lst = subprocess.run(["pdfimages", "-list", pdf], capture_output=True, text=True).stdout.splitlines()[2:]
    wide = {}                                    # page -> [image index] of full-width stem images, in order
    for i, l in enumerate(lst):
        f = l.split()
        if len(f) > 4 and int(f[3]) >= 500: wide.setdefault(int(f[0]), []).append(i)
    ocr = RapidOCR()
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdfimages", "-png", pdf, f"{d}/i"], check=True)
        per_page = {}
        for q in qs:
            idx = per_page.setdefault(q["page"], 0); per_page[q["page"]] += 1
            if not q["issues"] or all("repeated" in i or "typo" in i for i in q["issues"]): continue
            if idx >= len(wide.get(q["page"], [])): continue
            im = Image.open(f"{d}/i-{wide[q['page']][idx]:03d}.png").convert("RGB")
            r, _ = ocr(np.array(im.resize((im.width * 3, im.height * 3), Image.LANCZOS)))
            lines = clean_lines(reading_order(r or []))
            txt, conf = stem_from(lines)
            m = re.search(r"\(a\)\s*\S", txt)
            if m: q["options_ocr"] = txt[m.start():]; txt = txt[:m.start()].strip()
            if conf > q["ocr_conf"]:
                q.update(stem_raw=txt, stem_clean=fix(txt), ocr_conf=round(conf, 2))
                q["issues"] = [i for i in q["issues"] if not i.startswith(("low-conf", "option text merged"))]
    return qs

def apply_verified(qs, path):
    """Overlay questions that were checked by eye against the high-resolution images."""
    if not Path(path).exists(): return qs
    ver = json.loads(Path(path).read_text())
    for q in qs:
        v = ver.get(str(q["q"]))
        if v:
            q.update(stem_clean=v["stem"], verified=True, answer=v.get("answer"), note=v.get("note"),
                     options=v.get("options"), items=extract_items(v["stem"]))
            q["issues"] = [i for i in q["issues"] if i.startswith("directions")]
    return qs

def analyse_docx(path):
    """Same detector for a .docx whose questions are pictures: walk the document in order, start a question at each
    "N." paragraph, OCR the pictures that follow it, and take the picture with real sentence text as the stem."""
    import zipfile, numpy as np
    from PIL import Image, ImageOps
    from rapidocr_onnxruntime import RapidOCR
    import io
    z = zipfile.ZipFile(path)
    rels = dict(re.findall(r'Id="(rId\d+)"[^>]*?Target="([^"]+)"', z.read("word/_rels/document.xml.rels").decode()))
    rels.update({a: b for b, a in re.findall(r'Target="([^"]+)"[^>]*?Id="(rId\d+)"', z.read("word/_rels/document.xml.rels").decode())})
    xml = z.read("word/document.xml").decode("utf8")
    ocr, cache, qs, cur = RapidOCR(), {}, [], None
    for para in re.findall(r"<w:p[ >].*?</w:p>", xml, flags=re.S):
        text = "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", para)).strip()
        m = re.match(r"(\d{1,2})\.\s*(.*)", text)
        if m and not text.startswith("Topic"):
            cur = dict(q=int(m.group(1)), prompt=m.group(2), imgs=[]); qs.append(cur)
        if cur:
            cur["imgs"] += [rels[r] for r in re.findall(r'r:embed="(rId\d+)"', para) if r in rels]
    def read(target):
        if target not in cache:
            im = Image.open(io.BytesIO(z.read("word/" + target.lstrip("/").replace("word/", "")))).convert("RGB")
            if im.width < 60 or im.height < 20: cache[target] = []
            else:   # a tight crop can confuse the detector (a 700x75 stem read as garbage); try bare and bordered, keep the better read
                def go(img): r, _ = ocr(np.array(img.resize((img.width * 3, img.height * 3), Image.LANCZOS))); return reading_order(r or [])
                def score(ln):
                    c = clean_lines(ln); w = sum(len(t.split()) for t, _ in c)
                    return (w >= 4, sum(cf for _, cf in c) / len(c) if c else 0)
                cache[target] = max((go(im), go(ImageOps.expand(im, 40, "white"))), key=score)
        return cache[target]
    out, seen_dir = [], {}
    for q in qs:
        reads = [read(t) for t in q["imgs"]]
        # the stem is the picture with the most real sentence text; the rest are diagrams (labels only)
        words = lambda ln: sum(len(t.split()) for t, _ in clean_lines(ln))
        stem_ln = max(reads, key=words, default=[])
        raw_lines = stem_ln if words(stem_ln) >= 4 else []
        directions = " ".join(t for t, _ in raw_lines if t.startswith("Directions") or "words are related" in t)
        lines = clean_lines(raw_lines); stem, conf = stem_from(lines)
        stem = re.sub(r"^.*?by one of the\s*(?:five\s?)?diagrams?\.\s*", "", stem, flags=re.I) if directions or "words are related" in stem else stem
        stem = re.sub(r"^\d+\.\s*", "", stem)
        labels = sorted({l for ln in reads if ln is not stem_ln for l in fig_labels(ln)})
        issues = []
        if not stem or conf < 0.75: issues.append(f"low-confidence/empty stem OCR (conf {conf:.2f})")
        if labels and set(labels) != set("abcd"): issues.append(f"image option labels {labels} do not match printed (A)-(D)")
        if re.search(r"\([a-d]\)\s*\d", stem): issues.append("option text merged into stem – question likely truncated, check manually")
        fixed = fix(stem)
        if fixed != stem: issues.append("wording/typo fixed")
        if directions: seen_dir.setdefault(directions, []).append(q["q"])
        its = [i[0].upper() + i[1:] for i in extract_items(fixed)]
        if q["q"] not in (10, 25) and 0 < len(its) < 3 and "relationship" in fixed:
            issues.append(f"only {len(its)} items detected, expected 3 (missing comma/word?)")
        out.append(dict(q=q["q"], page=0, prompt=q["prompt"], stem_raw=stem, stem_clean=fixed, items=its, shape_hint=hint_shape(its),
                        ocr_conf=round(conf, 2), issues=issues, pictures=len(q["imgs"])))
    for d, ns in seen_dir.items():
        if len(ns) > 1:
            for q in out:
                if q["q"] in ns: q["issues"].append(f"directions block repeated in Qs {ns[0]}-{ns[-1]} (move to a single heading)")
    return out

def write_md(qs, path):
    L = ["# Section: Reasoning – Venn Diagrams (auto-cleaned)\n",
         "Directions: Choose the Venn diagram that best represents the relationship.\n",
         "| Q | Question | Detected items | Expected shape | Answer | Flags |", "|---|---|---|---|---|---|"]
    for q in qs:
        L.append(f"| {q['q']} | {q['stem_clean'] or '*(not detected)*'} | {', '.join(q['items'])} | "
                 f"{q['shape_hint'] or ''} | {q.get('answer') or ''} | {'; '.join(q['issues'] + (['verified: ' + q['note']] if q.get('note') else []))} |")
    Path(path).write_text("\n".join(L) + "\n")

# ---------- generic text extractor ----------
def extract_pdf(pdf, ocr_pages=True, min_chars=25):
    """Every page's text: the PDF text layer, plus OCR of the pictures on it (stems baked into images, scanned pages).
    -> [{page, text, images: [OCR text per embedded picture in page order], source: 'text'|'ocr'|'text+images'|'empty'}]"""
    import numpy as np
    from PIL import Image
    n_pages = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
    lst = subprocess.run(["pdfimages", "-list", pdf], capture_output=True, text=True).stdout.splitlines()[2:]
    imgs = {}                                                   # page -> [(file index, width)]
    for i, l in enumerate(lst):
        f = l.split()
        if len(f) > 4 and int(f[3]) >= 100 and int(f[4]) >= 30: imgs.setdefault(int(f[0]), []).append(i)
    ocr = None
    out = []
    with tempfile.TemporaryDirectory() as d:
        if ocr_pages:
            from rapidocr_onnxruntime import RapidOCR
            ocr = RapidOCR()
            subprocess.run(["pdfimages", "-png", pdf, f"{d}/i"], check=True)
        read = lambda im: " ".join(t for t, _ in clean_lines(reading_order(ocr(np.array(im.resize((im.width * 3, im.height * 3), Image.LANCZOS)))[0] or [])))
        for pno in range(1, n_pages + 1):
            layer = subprocess.run(["pdftotext", "-f", str(pno), "-l", str(pno), "-layout", pdf, "-"], capture_output=True, text=True).stdout
            layer = "\n".join(l.rstrip() for l in layer.splitlines() if l.strip() and not JUNK.search(l.strip()) and not re.fullmatch(r"\s*(Section: Reasoning|Page \d+ of \d+)\s*", l))
            pics = []
            if ocr:
                for i in imgs.get(pno, []):
                    pics.append(read(Image.open(f"{d}/i-{i:03d}.png").convert("RGB")))
                if len(layer.replace(" ", "")) < min_chars and not pics:     # a scanned page with no separate pictures
                    subprocess.run(["pdftoppm", "-r", "200", "-f", str(pno), "-l", str(pno), "-png", pdf, f"{d}/pg"], check=True)
                    pg = next(Path(d).glob("pg-*.png"))
                    pics.append(read(Image.open(pg).convert("RGB"))); pg.unlink()
            pics = [p for p in pics if p]
            has_layer = len(layer.replace(" ", "")) >= min_chars
            out.append(dict(page=pno, text=layer, images=pics,
                            source=("text+images" if has_layer and pics else "text" if has_layer else "ocr" if pics else "empty")))
    return out

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf"); ap.add_argument("-o", "--out", default="venn_out")
    ap.add_argument("--detect-only", action="store_true", help="report issues, don't write cleaned files")
    ap.add_argument("--extract", action="store_true", help="just extract all text (text layer + OCR of pictures) to text.txt / pages.json")
    ap.add_argument("--no-ocr", action="store_true", help="with --extract: text layer only")
    a = ap.parse_args()
    if a.extract:
        pages = extract_pdf(a.pdf, ocr_pages=not a.no_ocr)
        out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
        (out / "pages.json").write_text(json.dumps(pages, indent=2, ensure_ascii=False))
        (out / "text.txt").write_text("\n\n".join(f"--- page {p['page']} ({p['source']}) ---\n" + "\n".join(filter(None, [p["text"]] + p["images"])) for p in pages) + "\n")
        for p in pages: print(f"page {p['page']}: {p['source']}, {len(p['text'])} chars, {len(p['images'])} pictures read")
        sys.exit(0)
    if a.pdf.lower().endswith(".docx"): qs = analyse_docx(a.pdf)
    else: qs = analyse(a.pdf); qs = refine_from_embedded(a.pdf, qs, None)
    qs = apply_verified(qs, Path(__file__).with_name('verified.json'))
    for q in qs:
        print(f"Q{q['q']:>2} [{q['ocr_conf']:.2f}] {q['stem_raw']!r}" + (f"\n      -> {q['stem_clean']!r}" if q['stem_clean'] != q['stem_raw'] else ""))
        for i in q["issues"]: print("      !", i)
    if not a.detect_only:
        out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
        (out / "questions.json").write_text(json.dumps(qs, indent=2, ensure_ascii=False))
        write_md(qs, out / "questions_clean.md")
        print(f"\nwrote {out}/questions.json and questions_clean.md")
