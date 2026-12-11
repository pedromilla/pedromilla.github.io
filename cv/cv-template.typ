// Pandoc template for the CV PDF (scripts/build_cv_pdf.py). Palette D: copper accent #A4521B,
// petrol emphasis #0E4A4C, text #102A2B, muted #46595A.
#set document(title: "$title$", author: "$author$", date: none)
#set page(paper: "a4", margin: (x: 1.7cm, y: 1.5cm))
#set text(font: ("Segoe UI", "Arial"), size: 9.4pt, fill: rgb("#102A2B"), lang: "$lang$")
#set par(leading: 0.5em, spacing: 0.6em)
#set list(indent: 0.4em, body-indent: 0.5em, spacing: 0.45em)
#show link: set text(fill: rgb("#0E4A4C"))
#show heading.where(level: 1): it => block(below: 0.35em, text(size: 21pt, weight: "bold", tracking: 0.04em, upper(it.body)))
#show heading.where(level: 2): it => block(above: 1.05em, below: 0.55em, width: 100%, stroke: (bottom: 0.7pt + rgb("#A4521B")), inset: (bottom: 0.25em),
  text(size: 9.6pt, weight: "bold", fill: rgb("#A4521B"), tracking: 0.12em, upper(it.body)))
#show heading.where(level: 3): it => block(above: 0.8em, below: 0.45em, text(size: 9.8pt, weight: "bold", it.body))

$body$
