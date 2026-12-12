// Pronorm list prices must not be in this repository or in what the browser downloads before sign-in.
// This repository is public, and the built app is served to anyone. Run: npm test (after a build, the
// built files in dist/ are checked too).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.netlify']);
const ALLOWED = new Set([
  '82,87,91,100,105,110,120,136,170,212', // the price-group factors shown on the group buttons (not prices)
]);
// Eight or more whole numbers in a row, most of them 150 or more, is what a price row looks like: ten price
// groups, or nine materials. (Lists of cabinet widths in cm stay well below that.)
const ROW = /(?:\b\d{2,5}\s*,\s*){7,}\d{2,5}\b/g;
const looksLikePrices = (run) => run.split(',').filter((v) => Number(v) >= 150).length >= 6;
// Order numbers as the price books print them, next to a run of numbers
const SKU_ROW = /[A-Z]{1,5} \d{2,3}-\d{2,3}(?:-\d{2,3})?[\t,"'` ]+(?:\d+[\t, ]+){3,}/g;
const MADE_UP = new Set(['tests/pricebook.test.mjs']); // its numbers are invented, and say so

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|jsx|mjs|ts|tsx|json|html|sql|md|py|txt|csv|toml)$/.test(name) && name !== 'package-lock.json') out.push(full);
  }
  return out;
}

const found = [];
for (const file of walk(root)) {
  const rel = path.relative(root, file);
  if (MADE_UP.has(rel)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.match(ROW) || []) {
    const run = m.replace(/\s+/g, '');
    if (!ALLOWED.has(run) && looksLikePrices(run)) found.push(`${rel}: ${m.slice(0, 60)}`);
  }
  for (const m of text.match(SKU_ROW) || []) found.push(`${rel}: ${m.slice(0, 60)}`);
  if (/^(src|dist|netlify)\//.test(rel) && /(?:const|let|var)\s+(?:RAW_DATA|SSE_DATA|SPECIAL_CONSTRUCTIONS_RAW)\b/.test(text)) found.push(`${rel}: a price table constant`);
}
if (found.length) {
  console.error('Price data found where it must not be:\n  ' + found.slice(0, 20).join('\n  ') + (found.length > 20 ? `\n  … and ${found.length - 20} more` : ''));
  process.exit(1);
}
const built = fs.existsSync(path.join(root, 'dist'));
console.log(`No price data in the repository${built ? ' or in the built app' : ' (dist/ not built, so only the sources were checked)'}.`);
