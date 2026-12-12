// Checks of the pricing rules (src/pricebook.js). Run: npm test
//
// The first part uses a small made-up price book, so it runs anywhere and holds no Pronorm prices.
// The second part runs only where the real yearly price books are present (PRICEBOOK_DIR, default
// ../est-data): it checks their shape, never a literal price, because this repository is public.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GROUPS, FIRST_PRICE_YEAR, decodePriceBook, pickBookFiles, yearForDate, findBookItem, materialsOf, materialPrice, chosenMaterial,
  unitPrice, areaOf, lineBaseTotal, specialPoints, lineSpecialTotal, sideHeights, sideDepths, sideOf, lineTotal,
  lineIssues, newLine, repriceRooms, clearRepriceMarks,
} from '../src/pricebook.js';
import { CATEGORIES, LINES } from '../src/data.js';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1; };

/* ── a made-up book ── */
const cat = (name) => CATEGORIES.indexOf(name);
const RAW = {
  format: 1, year: 2030, label: 'Test book 2030', valid_from: '2030-01-01', valid_to: '2030-12-31', built: '2030-01-01',
  groups: GROUPS, lines: LINES, cats: CATEGORIES,
  colsets: [['K', 'KS', 'LU/F1', 'L', 'H', 'H1', 'B', 'F', 'FE'], ['K', 'KS', 'LU', 'L'], ['L']],
  descs: ['Base unit, 1 door', 'Visible side, Carcase height 128 mm, Price per items', 'Panel material, Price per m², minimum calculation area = 0.45 m²', 'Fitting', 'Front material, Price per m²'],
  heads: ['Carcase height 768 mm', 'Visible sides', 'Panels'],
  items: [
    // sku, cat, width, lineMask, kind, colset, prices, desc, head, unit, minArea, flag, page
    ['U 60-76-01', cat('Base-Std'), 60, 4, 0, -1, [100, 110, 120, 130, 140, 150, 160, 170, 180, 200], 0, 0, '', 0, '', 101],
    ['UY 60-76-01', cat('Base-Std'), 60, 1, 0, -1, [10, 11, 12, 13, 14, null, 16, 17, 18, 20], 0, 0, '', 0, '', 201],
    ['SSE 12-56', cat('Visible-Side'), 1.6, 5, 1, 0, [0, 7, 5, 12, 6, 22, 5, 6, 10], 1, 1, '', 0, '', 615],
    ['SSE 12-71', cat('Visible-Side'), 1.6, 5, 1, 0, [0, 8, 6, null, 7, 25, 6, 8, 11], 1, 1, '', 0, 'shift', 615],
    ['WS 16-00-02', cat('Panel'), 1.6, 15, 1, 1, [100, 200, 300, 400], 2, 2, 'm2', 0.45, '', 636],
    ['WX 16-900-01', cat('Panel'), 1.6, 2, 1, 2, [55], 2, 2, '', 0, '', 640],
    ['Z 100', cat('Merchandise'), 0, 15, 2, -1, [42], 3, 2, '', 0, '', 700],
    ['FM 00-02', cat('Panel'), 120, 4, 0, -1, [50, 60, 70, 80, 90, 100, 110, 120, 130, 140], 4, 2, 'm2', 0.45, '', 649],
    ['TWO 10-10', cat('Panel'), 10, 4, 0, -1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0, 2, '', 0, '', 650],
    ['TWO 10-10', cat('Panel'), 10, 3, 0, -1, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 0, 2, '', 0, '', 690],
  ],
  special: [
    ['X-01-U', 'Increased depth of a carcase side', 2, [9], 'Base units', 'L/R', 15, { label: 'New side depth (mm)', placeholder: 'e.g. 700' }, 147],
    ['X-01-HFX', 'Depth increase of a tall unit front return panel', 0, [20, 21, 22, 23, 24, null, 26, 27, 28, 30], 'Panels', '', 2, null, 651],
  ],
};
const book = decodePriceBook(RAW);

// decoding
eq(book.year, 2030);
eq(book.items.length, 10);
eq(findBookItem(book, 'U 60-76-01').line, 'Proline');
eq(findBookItem(book, 'SSE 12-56').line, 'Y-line / Proline');
eq(findBookItem(book, 'WS 16-00-02').lines.length, 4);
eq(findBookItem(book, 'TWO 10-10', 'X-line').prices[0], 2, 'an order number priced differently per line: the line decides');
eq(findBookItem(book, 'TWO 10-10', 'Proline').prices[0], 1);
eq(findBookItem(book, 'NOPE 1'), null);
assert.throws(() => decodePriceBook({ format: 2 }));
assert.throws(() => decodePriceBook({ ...RAW, groups: ['0', '1'] }));
checks += 2;

// which book
const LISTING = [{ name: '2026-0a1b2c3d.json', created_at: '2026-12-01' }, { name: '2026-ffffffff.json', created_at: '2026-12-12' },
  { name: '2027-12345678.json', created_at: '2026-12-12' }, { name: '2027-00000000.json', created_at: '2026-12-11' }, { name: 'notes.txt' }, { name: '2027.json' }];
eq(pickBookFiles(LISTING, 2026), { 2026: '2026-ffffffff.json', 2027: '2027-12345678.json' }, 'the newest upload of each year');
eq(FIRST_PRICE_YEAR, 2027);
eq(pickBookFiles(LISTING), { 2027: '2027-12345678.json' }, 'the 2026 book is no longer used, even while its file is in the store');
eq(yearForDate(Object.keys(pickBookFiles(LISTING)), new Date(2026, 11, 12)), 2027, 'in December 2026 the Estimator already prices from 2027');
eq(yearForDate([2026, 2027], new Date(2026, 11, 31, 23, 59)), 2026, '31 Dec 2026 still uses the 2026 book');
eq(yearForDate([2026, 2027], new Date(2027, 0, 1, 0, 0)), 2027, '1 Jan 2027 uses the 2027 book');
eq(yearForDate([2026, 2027], new Date(2029, 5, 1)), 2027, 'after the last book: the last');
eq(yearForDate([2026, 2027], new Date(2025, 5, 1)), 2026, 'before the first book: the first');
eq(yearForDate([], new Date()), null);

// price groups: the price under the group's own column, never a neighbour's
const u = newLine(findBookItem(book, 'U 60-76-01'));
GROUPS.forEach((g, i) => eq(unitPrice(u, i).value, RAW.items[0][6][i], `PG ${g}`));
const uy = newLine(findBookItem(book, 'UY 60-76-01'));
eq(unitPrice(uy, 4).value, 14);
eq(unitPrice(uy, 5), { value: null, why: 'group' }, 'no group 5 for this unit: not available, not group 6');
eq(unitPrice(uy, 6).value, 16);
eq(unitPrice(uy, 9).value, 20, 'the tenth column is group 10');
eq(lineBaseTotal({ ...uy, qty: 3 }, 6), 48);
eq(lineBaseTotal({ ...uy, qty: 3 }, 5), 0, 'a line without a price adds nothing, and says so');
ok(lineIssues(book, uy, 5).some((t) => /No price in PG 5/.test(t)));
eq(lineIssues(book, uy, 4), []);
eq(unitPrice({ ...uy, pgOverride: 7 }, 5).value, 17, 'a line can override the order price group');
eq(lineBaseTotal({ ...uy, qty: 2, customPts: '99' }, 5), 198, 'custom points replace the book price');
eq(lineIssues(book, { ...uy, customPts: '99' }, 5), []);

// materials: by code, and a printed 0 is a price
const sse = findBookItem(book, 'SSE 12-56');
eq(materialsOf(sse).map((m) => m.code), ['K', 'KS', 'LU/F1', 'L', 'H', 'H1', 'B', 'F', 'FE']);
eq(materialPrice(sse, 'K'), 0, 'K is printed as 0: no charge, but offered');
eq(materialPrice(sse, 'KS'), 7);
eq(materialPrice(sse, 'H2/B'), 5, 'H2/B and B head the same column');
eq(materialPrice(sse, 'N'), null, 'nothing is printed under N');
eq(materialPrice(sse, 'G'), null);
eq(materialPrice(findBookItem(book, 'SSE 12-71'), 'L'), null, 'a dash in the book: not offered');
eq(materialPrice(findBookItem(book, 'WS 16-00-02'), 'LU/F1'), 300, 'LU/F1 and LU head the same column');
eq(chosenMaterial({ matCode: 'L' }), 'L');
eq(chosenMaterial({ panelMaterial: 3 }), 'LU/F1', 'an old order stores the button position: 3 was labelled LU/F1');
eq(chosenMaterial({}), null);
const one = newLine(findBookItem(book, 'WX 16-900-01'));
eq(one.matCode, 'L', 'offered in one material only: that is the material');
eq(unitPrice(one, 3).value, 55);
const fix = newLine(findBookItem(book, 'Z 100'));
eq(unitPrice(fix, 0).value, 42);
eq(unitPrice(fix, 9).value, 42, 'a single-price item costs the same in every group');

// per m²: nothing assumed, minimum calculation area applied
const ws = newLine(findBookItem(book, 'WS 16-00-02'));
eq(ws.matCode, '', 'several materials: the user chooses');
ok(ws.isSqm);
ok(lineIssues(book, ws, 3).includes('Choose a material'));
const wsL = { ...ws, matCode: 'L', panelW: '1000', panelH: '2000', qty: 1 };
eq(areaOf(wsL), { real: 2, charged: 2, minApplied: false });
eq(lineBaseTotal(wsL, 3), 800);
const small = { ...wsL, panelW: '500', panelH: '400' };
eq(areaOf(small), { real: 0.2, charged: 0.45, minApplied: true });
eq(lineBaseTotal(small, 3), 180, '0.2 m² is charged as the minimum 0.45 m²');
eq(lineBaseTotal({ ...small, qty: 2 }, 3), 360);
ok(lineIssues(book, { ...wsL, panelW: '', panelH: '' }, 3).includes('Enter the size'));
ok(lineIssues(book, { ...wsL, matCode: 'FE' }, 3).some((t) => /Not offered in FE/.test(t)));
const fm = { ...newLine(findBookItem(book, 'FM 00-02')), panelW: '1000', panelH: '1000' };
eq(lineBaseTotal(fm, 3), 80, 'front material: per m² at the price group');
eq(lineBaseTotal({ ...fm, panelW: '100', panelH: '100' }, 3), 36, 'minimum area with a price-group price');

// special constructions
const sFix = book.specialByCode.get('X-01-U');
const sPg = book.specialByCode.get('X-01-HFX');
eq(specialPoints(sFix, u, 3), 9);
eq(specialPoints(sPg, u, 3), 23, 'priced by the price group of the unit it is added to');
eq(specialPoints(sPg, u, 5), null);
eq(specialPoints(sPg, { ...u, pgOverride: 0 }, 5), 20);
eq(specialPoints({ code: 'OLD', points: 77, qty: 1 }, u, 3), 77, 'a saved special construction keeps its points');
const withSc = { ...u, qty: 2, attachedSCs: [{ ...sFix, qty: 2 }, { ...sPg, qty: 1 }] };
eq(lineSpecialTotal(withSc, 3), 41);
ok(lineIssues(book, withSc, 5).some((t) => /X-01-HFX has no price in PG 5/.test(t)));

// visible sides
eq(sideHeights(book), [{ code: 12, label: '128 mm' }]);
eq(sideDepths(book, 12), [56, 71]);
const fe = { ...u, qty: 2, finEnd: 'LR', finEndSSEH: '12', finEndSSED: '56', finEndMatCode: 'KS' };
eq(sideOf(book, fe).total, 28, 'two sides, two units');
eq(sideOf(book, { ...fe, finEndMatCode: 'K' }).price, 0);
eq(lineIssues(book, { ...fe, finEndMatCode: 'K' }, 3), [], 'a free visible side is not a problem');
eq(sideOf(book, { ...fe, finEndMatCode: '', finEndMat: 2 }).price, 7, 'old orders: position 2 was labelled KS');
ok(lineIssues(book, { ...fe, finEndMatCode: 'N' }, 3).some((t) => /not offered in N/.test(t)));
ok(lineIssues(book, { ...fe, finEndSSED: '' }, 3).some((t) => /choose height and depth/.test(t)));
ok(lineIssues(book, { ...fe, finEndSSEH: '99' }, 3).some((t) => /not in the 2030 price book/.test(t)));
eq(lineTotal(book, fe, 3), 2 * 130 + 28);

// an order saved before price books is brought to the book
const legacy = [{ id: 1, name: 'Kitchen', items: [
  // the old list had Y-line prices one group too far left from PG 5 on, and 0 for "no price"
  { id: 11, sku: 'UY 60-76-01', cat: 'Base-Std', line: 'Y-line', qty: 2, prices: [10, 11, 12, 13, 14, 16, 17, 18, 20, 20], pgOverride: '', customPts: '', finEndMat: 0, attachedSCs: [{ code: 'X-01-U', qty: 1, points: 5, id: 7 }, { code: 'X-GONE', qty: 1, points: 3, id: 8 }] },
  { id: 12, sku: 'WS 16-00-02', cat: 'Panel', line: 'Proline', qty: 1, isSqm: true, panelMaterial: 3, panelW: '1000', panelH: '1000', prices: [100, 200, 300, 400, 0, 0, 0, 0, 0, 0] },
  { id: 13, sku: 'GONE 1-2-3', cat: 'Base-Std', catLabel: 'Base Unit', line: 'Proline', qty: 1, prices: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14] },
  { id: 14, sku: 'U 60-76-01', cat: 'Base-Std', line: 'Proline', qty: 1, prices: [100, 110, 120, 130, 140, 150, 160, 170, 180, 200], customPts: '', note: 'keep me', hinge: 'L' },
  { id: 15, sku: 'X-01-U', cat: 'Special', qty: 1, prices: [9, 9, 9, 9, 9, 9, 9, 9, 9, 9] },
] }];
const r6 = repriceRooms(legacy, book, 6);
const [ly, lws, lgone, lu, lx] = r6.rooms[0].items;
eq(unitPrice(ly, 6).value, 16, 'PG 6 now shows the book price for group 6');
eq(ly.repricedFrom, 17, '... and says it showed 17 before');
eq(ly.id, 11); eq(ly.qty, 2);
eq(ly.attachedSCs[0].points, 9, 'the special construction is priced from the book');
ok(ly.attachedSCs[1].notInBook && ly.attachedSCs[1].points === 3);
eq(lws.matCode, 'LU', 'the material the user picked by name (this table heads the LU/F1 column LU)');
eq(unitPrice(lws, 6).value, 300, 'LU/F1 costs what the book prints under LU, not what stood at position 3');
eq(lws.repricedFrom, 400);
eq(lws.minArea, 0.45);
ok(lgone.notInBook, 'an item the book does not list is kept and flagged');
eq(unitPrice(lgone, 6).value, 11);
ok(lineIssues(book, lgone, 6).some((t) => /Not in the 2030 price book/.test(t)));
eq(lu.repricedFrom, undefined, 'a line whose price is right is not marked');
eq([lu.note, lu.hinge, lu.id], ['keep me', 'L', 14], 'what the user entered is kept');
eq([lx.kind, unitPrice(lx, 6).value, lx.notInBook], ['fix', 9, undefined], 'a special construction saved as a line of its own');
eq([r6.changed, r6.notFound], [2, 1]);
const r5 = repriceRooms(legacy, book, 5);
eq(unitPrice(r5.rooms[0].items[0], 5).value, null, 'PG 5 for a Y-line unit: no price (the old list showed the group 6 price)');
eq(r5.rooms[0].items[0].repricedFrom, 16);
// opening the corrected order again changes nothing more
const again = repriceRooms(r6.rooms, book, 6);
eq(again.changed, 0);
eq(again.rooms[0].items[0].repricedFrom, 17, 'the mark stays until dismissed');
eq(clearRepriceMarks(again.rooms)[0].items[0].repricedFrom, undefined);
// switching price book on purpose does not mark every line
const next = decodePriceBook({ ...RAW, year: 2031, items: RAW.items.map((it) => [...it.slice(0, 6), it[6].map((v) => (v === null ? null : v * 2)), ...it.slice(7)]) });
const sw = repriceRooms(again.rooms, next, 6, { mark: false });
eq(unitPrice(sw.rooms[0].items[0], 6).value, 32);
eq(sw.rooms[0].items[0].repricedFrom, undefined);
eq(sw.rooms[0].items[0].priceYear, 2031);
ok(sw.changed >= 3);

/* ── the real books, where present ── */
const dir = process.env.PRICEBOOK_DIR || path.resolve(import.meta.dirname, '../../est-data');
const real = {};
for (const y of [2026, 2027]) {
  const f = path.join(dir, `${y}.json`);
  if (fs.existsSync(f)) real[y] = decodePriceBook(JSON.parse(fs.readFileSync(f, 'utf8')));
}
if (!Object.keys(real).length) {
  console.log(`Pricing rules: ${checks} checks passed. (Yearly price books not present in ${dir}: their checks were skipped.)`);
} else {
  for (const [y, b] of Object.entries(real)) {
    ok(b.items.length > 12000, `${y}: item count`);
    ok(b.items.every((it) => it.prices.some((v) => typeof v === 'number')), `${y}: every item has a price`);
    ok(b.items.every((it) => it.prices.every((v) => v === null || (Number.isInteger(v) && v >= 0))), `${y}: prices are whole points`);
    ok(b.items.every((it) => it.kind !== 'pg' || it.prices.length === 10), `${y}: ten group columns`);
    ok(b.items.every((it) => it.kind !== 'mat' || (it.cols && it.cols.length === it.prices.length)), `${y}: one price per material column`);
    ok(b.items.every((it) => it.lines.length >= 1 && it.catLabel), `${y}: line and category`);
    const yUnits = b.items.filter((it) => it.line === 'Y-line' && it.kind === 'pg' && /^(Base|Tall|Wall)/.test(it.cat) && it.prices.filter((v) => v !== null).length >= 8);
    ok(yUnits.length > 1500, `${y}: Y-line units`);
    const noFive = yUnits.filter((it) => it.prices[5] === null).length;
    ok(noFive / yUnits.length > 0.97, `${y}: Y-line units have no price group 5 (${noFive} of ${yUnits.length})`);
    const rising = yUnits.filter((it) => { const p = it.prices.filter((v) => v !== null); return p.every((v, i) => i === 0 || v >= p[i - 1]); }).length;
    ok(rising / yUnits.length > 0.97, `${y}: prices rise with the price group`);
    const m2 = b.items.filter((it) => it.unit === 'm2');
    ok(m2.length >= 30 && m2.every((it) => it.minArea === 0.45 && /(^|[ -])00-/.test(it.sku)), `${y}: per-m² items are variable-size and carry the minimum area`);
    ok(sideHeights(b).length >= 15 && sideHeights(b).every((h) => /mm$/.test(h.label)), `${y}: visible-side heights`);
    ok(!b.items.some((it) => /^SSE (13|39|90|145|157|196)-/.test(it.sku)), `${y}: classicline-only visible sides are left out`);
    ok(b.special.length > 100 && b.special.some((s) => s.kind === 'pg'), `${y}: special constructions`);
    const dup = b.items.length - b.bySku.size;
    ok(dup <= 5, `${y}: order numbers priced per line (${dup})`);
  }
  if (real[2026] && real[2027]) {
    const ratios = [];
    real[2027].items.forEach((it) => {
      const old = findBookItem(real[2026], it.sku, it.line);
      if (!old || old.kind !== 'pg' || it.kind !== 'pg') return;
      it.prices.forEach((v, i) => { if (v && old.prices[i]) ratios.push(v / old.prices[i]); });
    });
    ratios.sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)];
    ok(median > 1.02 && median < 1.06, `2027 over 2026: median ${median.toFixed(4)}`);
    ok(real[2027].items.filter((it) => it.flag === 'shift').every((it) => it.sku.startsWith('SSE ')), 'rows printed in other columns than last year are marked');
    ok(real[2027].items.some((it) => it.flag === 'heading'), 'rows to confirm with Pronorm are marked');
  }
  console.log(`Pricing rules and yearly price books: ${checks} checks passed (${Object.keys(real).join(', ')}).`);
}
