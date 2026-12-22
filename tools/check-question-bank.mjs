// FMU Quiz content guard — run before every push: node tools/check-question-bank.mjs
// Errors fail the build; warnings are known content debt to fix in the bank.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_URL = "https://fmu-quiz.netlify.app";
let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log("ERROR  " + m); };
const warn = (m) => { warnings++; console.log("WARN   " + m); };

const src = readFileSync(join(root, "questions.js"), "utf8");
const { MCQ_BANK, PRACTICE_BANK } = new Function(src + ";return {MCQ_BANK, PRACTICE_BANK};")();
const bank = [...MCQ_BANK.map((q, i) => ({ q, ref: "m:" + i })),
              ...PRACTICE_BANK.map((q, i) => ({ q, ref: "p:" + i }))];
console.log(`bank: ${MCQ_BANK.length} past-paper + ${PRACTICE_BANK.length} practice = ${bank.length}`);

const norm = (t) => String(t || "").toLowerCase().replace(/<[^>]+>/g, " ")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/[^a-z0-9]+/g, " ").trim();

const stems = new Map();
const seenIds = new Map();
for (const { q, ref } of bank) {
  // Permanent IDs (22 Dec 2026): present on every question, fmu-XXXXXX,
  // unique, never reused (a deleted question retires its number).
  if (!q.id || !/^fmu-\d{6}$/.test(q.id)) err(`${ref} missing/invalid permanent id "${q.id}"`);
  else if (seenIds.has(q.id)) err(`${ref} duplicate permanent id ${q.id} (also ${seenIds.get(q.id)})`);
  else seenIds.set(q.id, ref);
  if (!q.q || !String(q.q).trim()) err(`${ref} empty stem`);
  if (!Array.isArray(q.options) || q.options.length < 2) err(`${ref} fewer than 2 options`);
  else if (q.options.length < 4) warn(`${ref} only ${q.options.length} options`);
  if (typeof q.answer !== "number" || q.answer < 0 || q.answer >= (q.options || []).length)
    err(`${ref} answer index out of range`);
  const seen = new Set();
  (q.options || []).forEach((o) => {
    const n = norm(o);
    if (!n) err(`${ref} empty option`);
    if (seen.has(n)) warn(`${ref} duplicate option "${o}"`);
    seen.add(n);
    if (o !== String(o).trim()) warn(`${ref} option has stray whitespace "${o}"`);
  });
  if (!q.explanation || !String(q.explanation).trim()) warn(`${ref} missing explanation`);
  if (!q.source || !String(q.source).trim()) warn(`${ref} missing source`);
  const key = norm(q.q);
  if (stems.has(key)) warn(`${ref} duplicate stem of ${stems.get(key)}`);
  else stems.set(key, ref);
}

// index.html: cache-buster present, canonical host, no duplicate body
const index = readFileSync(join(root, "index.html"), "utf8");
if (!/questions\.js\?v=[^"]+/.test(index)) err("index.html questions.js has no ?v= cache-buster");
if (!/app\.js\?v=[^"]+/.test(index)) err("index.html app.js has no ?v= cache-buster");
if ((index.match(/<body[\s>]/g) || []).length !== 1) err("index.html does not have exactly one <body>");
if (!index.includes(`rel="canonical" href="${SITE_URL}/"`)) err("index.html canonical is not " + SITE_URL);

// all html: no root-absolute links (break on GitHub Pages sub-path), canonical host
function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? htmlFiles(p) : (name.endsWith(".html") ? [p] : []);
  });
}
const bankByStem = new Map(bank.map(({ q, ref }) => [norm(q.q), { q, ref }]));
let pageChecked = 0, pageConflicts = 0;
for (const file of htmlFiles(root)) {
  const rel = file.slice(root.length + 1);
  const html = readFileSync(file, "utf8");
  const rootLinks = (html.match(/href="\/(?!\/)/g) || []).length;
  if (rootLinks) err(`${rel} has ${rootLinks} root-absolute href="/..." links`);
  const canon = html.match(/rel="canonical" href="([^"]+)"/);
  if (canon && !canon[1].startsWith(SITE_URL)) err(`${rel} canonical host mismatch: ${canon[1]}`);
  // chapter page vs bank answer agreement
  const items = html.split(/<li>\s*<p>/).slice(1);
  for (const item of items) {
    const stem = item.split("</p>")[0];
    const ans = item.match(/class="ans">Answer: [A-E]\. ([^<]+)</);
    if (!ans) continue;
    const hit = bankByStem.get(norm(stem));
    if (!hit) continue;
    pageChecked++;
    if (norm(ans[1]) !== norm(hit.q.options[hit.q.answer])) {
      pageConflicts++;
      err(`${rel} page answer "${ans[1]}" != bank ${hit.ref} "${hit.q.options[hit.q.answer]}" :: ${stem.slice(0, 70)}`);
    }
  }
}
console.log(`chapter pages: ${pageChecked} page MCQs matched to bank, ${pageConflicts} conflicts`);

// documented counts
for (const f of ["about.html", "llms.txt"]) {
  const text = readFileSync(join(root, f), "utf8");
  const m = text.match(/([\d,]+) questions/);
  if (m && Number(m[1].replace(/,/g, "")) !== bank.length)
    warn(`${f} says ${m[1]} questions, bank has ${bank.length}`);
}

console.log(`\nerrors: ${errors}   warnings: ${warnings}`);
process.exit(errors ? 1 : 0);
