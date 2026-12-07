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
