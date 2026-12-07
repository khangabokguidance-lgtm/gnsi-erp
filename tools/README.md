# venn_pdf_tool

Detector + fixer for question PDFs whose question text is baked into images.

```bash
python3 -m venv .venv && .venv/bin/pip install rapidocr-onnxruntime pillow   # needs poppler-utils
.venv/bin/python tools/venn_pdf_tool.py exam.pdf -o venn_out          # detect + fix, writes JSON/Markdown
.venv/bin/python tools/venn_pdf_tool.py exam.pdf --detect-only        # report only
```

**Detector** – finds each numbered question from the text layer, OCRs the stem (reading-order sorted),
pulls out the items being related, reads the option labels from the figure, and flags: low OCR confidence,
option labels not matching (A)-(D), placeholder options, truncated stems, item lists that look short,
and directions repeated across questions. A small knowledge base suggests the expected diagram shape.

**Fixer** – applies the typo/grammar rules in `FIXES` and writes `questions.json` + `questions_clean.md`.
Extend `FIXES` / `KB` for new content. OCR text should still be proofread; figures themselves are not analysed.

## Text extractor

```bash
.venv/bin/python tools/venn_pdf_tool.py exam.pdf --extract -o out     # out/text.txt + out/pages.json
.venv/bin/python tools/venn_pdf_tool.py exam.pdf --extract --no-ocr   # text layer only (fast)
```

Per page: the PDF text layer, plus OCR of every picture on the page (stems baked into images, scanned pages).
Each page is labelled `text`, `text+images`, `ocr` or `empty`.

In the app, the same idea is `src/lib/textExtract.js` (PDF text via pdf.js; picture pages via the existing `/api/gemini`
page-image reader), reached from Question Bank → Bulk Paste → "Read text from PDF / photo".

## Word (.docx) input

`python tools/venn_pdf_tool.py exam.docx -o out` runs the same detector on a Word file whose questions are pictures
(e.g. an export from the ERP's PDF import): it walks the document in order, starts a question at each "N." paragraph,
OCRs the pictures after it (bare and with a white border, keeping the better read) and takes the picture with sentence
text as the stem.
