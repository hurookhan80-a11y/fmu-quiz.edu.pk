# FMU Past Papers Quiz

Free MCQ practice for 1st Year MBBS students of Faisalabad Medical University.
Built by Dr. Habib Ullah, Batch 30 FMU. Not affiliated with UHS or FMU.

## Run locally

Static site, no build step. Serve the folder and open `index.html`:

```bash
python3 -m http.server 8000
```

## Layout

- `index.html` — the quiz app shell (welcome, home, quiz, results, stats)
- `app.js` — quiz logic; progress (bookmarks, mistakes, stats) in localStorage
- `questions.js` — the MCQ bank (`MCQ_BANK` past papers, `PRACTICE_BANK`)
- `anatomy-mcqs/`, `physiology-mcqs/`, `biochemistry-mcqs/` — static chapter pages
- `about.html`, `privacy.html`, `corrections.html` — method, privacy, corrections log
- `tools/check-question-bank.mjs` — content guard (see below)

## Hosts

- Netlify `https://fmu-quiz.netlify.app/` — main/canonical copy
- GitHub Pages `https://hurookhan80-a11y.github.io/fmu-quiz.edu.pk/` — mirror
- Links inside pages are relative so both hosts work. Canonical tags point to Netlify.

## Before every push

1. If `questions.js` or `app.js` changed, bump its `?v=` string in `index.html`
   (returning visitors otherwise keep the old cached file).
2. Run the content guard and fix every ERROR:

```bash
node tools/check-question-bank.mjs
```

It checks answer indices, duplicate options/stems, root-absolute links,
canonical host, chapter-page vs bank answer agreement, and documented counts.
CI runs the same check on every push to `main`.
