// Reading a Pronorm price book and pricing with it.
//
// A price book is one file per Pronorm sales year, built by tools/build_pricebook.py from the spec books and
// fetched after sign-in (PriceBookContext.jsx). This module has no React and no network in it, so the pricing
// rules can be tested with plain node (tests/pricebook.test.mjs).
//
// The rules, all taken from the books themselves:
//   * A unit is priced by price group. The book has ten group columns: 0 1 2 3 4 5 6 7 8 10. Where it prints no
//     price for a group (Y-line units have no group 5) the item cannot be ordered in that group: the price is
//     "not available", never 0 and never the neighbouring column.
//   * Panels, visible sides and similar parts are priced by material (K, KS, LU/F1, L, H, ...). A printed 0 is a
//     real price (no charge); a column the book leaves empty is not available.
//   * Variable-size material ("Price per m²") is charged by area with the book's minimum calculation area.
//   * Some special constructions (X-..) are priced by the price group of the unit they are added to.

import { CATEGORY_LABELS } from './data.js';

export const GROUPS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '10'];

// The material buttons the Estimator showed before prices came from a price book, by position. Saved orders
// store that position; it is translated to the material's code once, when the order is opened.
export const LEGACY_MATERIAL_CODES = ['N', 'K', 'KS', 'LU/F1', 'L', 'H', 'H1', 'H2/B', 'F', 'FE'];

// The books head the same material column differently from table to table.
const SAME_COLUMN = { 'LU/F1': ['LU/F1', 'LU'], LU: ['LU', 'LU/F1'], 'H2/B': ['H2/B', 'B'], B: ['B', 'H2/B'] };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const blank = (v) => v === null || v === undefined || v === '';

/* ── Which book ── */

// The first sales year the Estimator prices with. Pronorm USA quotes from the 2027 book only: the 2026 book is
// no longer used, although its file may still be in the store.
export const FIRST_PRICE_YEAR = 2027;

/**
 * File names in the price-book store look like 2027-1a2b3c4d.json; the newest upload of a year wins.
 * Books of years before FIRST_PRICE_YEAR are left out.
 */
export function pickBookFiles(listing, firstYear = FIRST_PRICE_YEAR) {
  const best = {};
  (listing || []).forEach((f) => {
    const m = /^(\d{4})-[0-9a-f]{8}\.json$/.exec(f.name || '');
    if (!m || Number(m[1]) < firstYear) return;
    const stamp = f.created_at || f.updated_at || '';
    if (!best[m[1]] || stamp > best[m[1]].stamp) best[m[1]] = { name: f.name, stamp };
  });
  const out = {};
  Object.keys(best).sort().forEach((y) => { out[Number(y)] = best[y].name; });
  return out;
}

/**
 * The sales year whose book applies on a date. Pronorm's book for a year applies to orders entered from
 * 1 January to 31 December of that year. Before the first book: the first. After the last: the last.
 */
export function yearForDate(years, date = new Date()) {
  const sorted = [...years].map(Number).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const y = date.getFullYear();
  if (sorted.includes(y)) return y;
  const earlier = sorted.filter((v) => v < y);
  return earlier.length ? earlier[earlier.length - 1] : sorted[0];
}

/** "orders entered 1 Jan – 31 Dec 2027" */
export function bookPeriod(year) {
  return `orders entered 1 Jan – 31 Dec ${year}`;
}

/* ── Decoding ── */

export function decodePriceBook(raw) {
  if (!raw || raw.format !== 1 || !Array.isArray(raw.items)) throw new Error('This price book cannot be read (unknown format).');
  if (raw.groups.join() !== GROUPS.join()) throw new Error('This price book has other price groups than the Estimator expects.');
  const lineNames = (mask) => raw.lines.filter((_, bit) => mask & (1 << bit));
  const items = raw.items.map((r) => {
    const [sku, catIdx, width, lineMask, k, colset, prices, d, h, unit, minArea, flag, page] = r;
    const cat = raw.cats[catIdx];
    const lines = lineNames(lineMask);
    return {
      key: `${sku}|${lineMask}`,
      sku,
      cat,
      catLabel: CATEGORY_LABELS[cat] || cat,
      width: width || null,
      lines,
      line: lines.join(' / '),
      kind: k === 0 ? 'pg' : k === 1 ? 'mat' : 'fix',
      prices,
      cols: k === 1 ? raw.colsets[colset] : null,
      desc: raw.descs[d] || '',
      head: raw.heads[h] || '',
      unit: unit || '',
      minArea: minArea || 0,
      flag: flag || '',
      page: page || 0,
      priceYear: raw.year,
    };
  });
  const bySku = new Map();
  items.forEach((it) => {
    const list = bySku.get(it.sku);
    if (list) list.push(it); else bySku.set(it.sku, [it]);
  });
  const special = raw.special.map(([code, description, k, prices, section, notes, lineMask, input, page]) => ({
    code,
    description,
    kind: k === 0 ? 'pg' : 'fix',
    prices,
    points: k === 0 ? null : prices[0],
    section: section || 'General',
    notes: notes || '',
    lines: lineNames(lineMask),
    input: input || null,
    page: page || 0,
    priceYear: raw.year,
  }));
  const specialByCode = new Map(special.map((s) => [s.code, s]));

  // Visible sides (finished ends): SSE <height code>-<depth code>, priced by material
  const sides = {};
  items.forEach((it) => {
    const m = /^SSE (\d+)-(\d+)$/.exec(it.sku);
    if (!m || it.kind !== 'mat') return;
    const h = Number(m[1]);
    const dCode = Number(m[2]);
    if (!sides[h]) sides[h] = { mm: null, depths: {} };
    if (!sides[h].depths[dCode]) sides[h].depths[dCode] = it;
    const mm = /Carcase heights? (\d{3,4}) mm/.exec(it.desc);
    if (mm && !sides[h].mm) sides[h].mm = Number(mm[1]);
  });

  return {
    year: raw.year,
    label: raw.label,
    validFrom: raw.valid_from,
    validTo: raw.valid_to,
    built: raw.built,
    lines: raw.lines,
    items,
    bySku,
    special,
    specialByCode,
    sides,
  };
}

/** The book's record for an order number. A few numbers are priced differently per product line. */
export function findBookItem(book, sku, lineHint) {
  const list = book.bySku.get(sku);
  if (!list) return null;
  if (list.length === 1 || !lineHint) return list[0];
  const hint = String(lineHint);
  return list.find((it) => it.lines.some((l) => hint.includes(l))) || list[0];
}

/* ── Materials ── */

/** Position of a material code among an item's columns, allowing for the two spellings of LU/F1 and H2/B. */
function columnOf(cols, code) {
  if (!cols || blank(code)) return -1;
  const names = SAME_COLUMN[code] || [code];
  for (const n of names) {
    const i = cols.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

/** The item's own heading of the column a material code means, or null when the item has no such column. */
export function materialColumn(item, code) {
  const i = columnOf(item && item.cols, code);
  return i >= 0 ? item.cols[i] : null;
}

/** Materials an item is offered in, with their prices: [{ code, price }]. */
export function materialsOf(item) {
  if (!item || item.kind !== 'mat' || !item.cols) return [];
  return item.cols.map((code, i) => ({ code, price: item.prices[i] })).filter((m) => isNum(m.price));
}

/** Price of an item in a material, or null when the book does not offer it in that material. */
export function materialPrice(item, code) {
  const i = columnOf(item && item.cols, code);
  if (i < 0) return null;
  const v = item.prices[i];
  return isNum(v) ? v : null;
}

/** The material chosen on an order line: its own code, or the old position translated, or nothing yet. */
export function chosenMaterial(line, key = 'matCode', legacyKey = 'panelMaterial') {
  if (!blank(line[key])) return line[key];
  const idx = line[legacyKey];
  if (isNum(idx) && idx >= 0 && idx < LEGACY_MATERIAL_CODES.length) return LEGACY_MATERIAL_CODES[idx];
  return null;
}

/* ── Pricing an order line ── */

export function groupIndexOf(line, orderPg) {
  return !blank(line.pgOverride) ? Number(line.pgOverride) : Number(orderPg);
}

/** Area ordered and area charged (the book's minimum calculation area applies), in m². */
export function areaOf(line) {
  const w = parseFloat(line.panelW) || 0;
  const h = parseFloat(line.panelH) || 0;
  const real = (w * h) / 1000000;
  const charged = real > 0 ? Math.max(real, line.minArea || 0) : 0;
  return { real, charged, minApplied: real > 0 && charged > real };
}

/**
 * The price of one unit of an order line: { value, why }.
 * value is null when there is no price to charge; why then says which of
 *   'group'     the book prints no price for this item in the price group
 *   'material'  no material chosen, or the item is not offered in the chosen one
 * Custom points and area are applied by lineTotal, not here.
 */
export function unitPrice(line, orderPg) {
  if (line.kind === 'fix') return { value: isNum(line.prices[0]) ? line.prices[0] : null, why: 'group' };
  if (line.kind === 'mat') {
    const v = materialPrice(line, chosenMaterial(line));
    return { value: v, why: v === null ? 'material' : '' };
  }
  // price group (also the shape of lines saved before price books: ten numbers by group)
  const v = line.prices ? line.prices[groupIndexOf(line, orderPg)] : null;
  if (!isNum(v)) return { value: null, why: 'group' };
  // Lines saved before price books used 0 for "no price"; a real unit never costs 0 points.
  if (v === 0 && !line.priceYear) return { value: null, why: 'group' };
  return { value: v, why: '' };
}

export const hasCustomPoints = (line) => !blank(line.customPts);

/** Points for the line itself (without special constructions and visible sides). */
export function lineBaseTotal(line, orderPg) {
  if (hasCustomPoints(line)) return Number(line.customPts) * line.qty;
  const { value } = unitPrice(line, orderPg);
  if (value === null) return 0;
  if (line.isSqm) return Math.round(value * areaOf(line).charged * line.qty);
  return value * line.qty;
}

/** Points of one attached special construction on a line. null when it has no price in the line's group. */
export function specialPoints(sc, line, orderPg) {
  if (sc.kind === 'pg' && Array.isArray(sc.prices)) {
    const v = sc.prices[groupIndexOf(line, orderPg)];
    return isNum(v) ? v : null;
  }
  return isNum(sc.points) ? sc.points : 0;
}

export function lineSpecialTotal(line, orderPg) {
  return (line.attachedSCs || []).reduce((s, sc) => s + (specialPoints(sc, line, orderPg) || 0) * sc.qty, 0);
}

/* ── Visible sides (finished ends) ── */

export function sideHeights(book) {
  return Object.keys(book.sides).map(Number).sort((a, b) => a - b)
    .map((code) => ({ code, label: book.sides[code].mm ? `${book.sides[code].mm} mm` : `height code ${code}` }));
}

export function sideDepths(book, heightCode) {
  const h = book.sides[heightCode];
  return h ? Object.keys(h.depths).map(Number).sort((a, b) => a - b) : [];
}

export function sideItem(book, heightCode, depthCode) {
  const h = book.sides[heightCode];
  return (h && h.depths[depthCode]) || null;
}

export function chosenSideMaterial(line) {
  return chosenMaterial(line, 'finEndMatCode', 'finEndMat');
}

/** { code, price, sides, total } of the visible side on a line; price null when not offered in the material. */
export function sideOf(book, line) {
  if (!line.finEnd || !line.finEndSSEH || !line.finEndSSED) return null;
  const item = sideItem(book, Number(line.finEndSSEH), Number(line.finEndSSED));
  if (!item) return { code: '', item: null, price: null, sides: 0, total: 0 };
  const price = materialPrice(item, chosenSideMaterial(line));
  const sides = line.finEnd === 'LR' ? 2 : 1;
  return { code: item.sku, item, price, sides, total: price === null ? 0 : price * sides * line.qty };
}

export function lineTotal(book, line, orderPg) {
  const side = sideOf(book, line);
  return lineBaseTotal(line, orderPg) + lineSpecialTotal(line, orderPg) + (side ? side.total : 0);
}

/* ── What needs attention on a line ── */

/**
 * Reasons a line's price cannot be relied on, in plain words. An order with any of these is incomplete:
 * its total leaves the line (or part of it) out.
 */
export function lineIssues(book, line, orderPg, groupNames = GROUPS.map((g) => `PG ${g}`)) {
  const issues = [];
  const custom = hasCustomPoints(line);
  if (line.notInBook) issues.push(`Not in the ${book.year} price book: this price is not checked`);
  if (!custom) {
    const { value, why } = unitPrice(line, orderPg);
    if (value === null && why === 'group') issues.push(`No price in ${groupNames[groupIndexOf(line, orderPg)]} for this item`);
    if (value === null && why === 'material') {
      issues.push(chosenMaterial(line) ? `Not offered in ${chosenMaterial(line)}: choose another material` : 'Choose a material');
    }
    if (value !== null && line.isSqm && areaOf(line).real <= 0) issues.push('Enter the size');
  }
  (line.attachedSCs || []).forEach((sc) => {
    if (sc.notInBook) issues.push(`${sc.code} is not in the ${book.year} price book`);
    else if (specialPoints(sc, line, orderPg) === null) issues.push(`${sc.code} has no price in ${groupNames[groupIndexOf(line, orderPg)]}`);
  });
  if (line.finEnd) {
    const side = sideOf(book, line);
    if (!side) issues.push('Visible side: choose height and depth');
    else if (!side.item) issues.push(`Visible side: this height and depth are not in the ${book.year} price book`);
    else if (side.price === null) issues.push(chosenSideMaterial(line) ? `Visible side is not offered in ${chosenSideMaterial(line)}` : 'Visible side: choose a material');
  }
  return issues;
}

/* ── Bringing an order's lines up to a price book ── */

const USER_FIELDS = ['id', 'qty', 'hinge', 'finEnd', 'finEndSSEH', 'finEndSSED', 'pgOverride', 'customPts', 'note', 'panelW', 'panelH'];

/** A fresh order line for a book item. */
export function newLine(item) {
  const line = {
    sku: item.sku, cat: item.cat, catLabel: item.catLabel, line: item.line, width: item.width,
    kind: item.kind, prices: item.prices, cols: item.cols, unit: item.unit, minArea: item.minArea,
    flag: item.flag, desc: item.desc, priceYear: item.priceYear, isSqm: item.unit === 'm2',
    qty: 1, id: Date.now() + Math.random(), attachedSCs: [], hinge: '', finEnd: '', finEndSSEH: '', finEndSSED: '',
    finEndMatCode: '', pgOverride: '', customPts: '', note: '', panelW: '', panelH: '', matCode: '',
  };
  if (item.kind === 'mat') {
    // Offered in one material only: that is the material. Otherwise the user chooses; nothing is assumed.
    const offered = materialsOf(item);
    line.matCode = offered.length === 1 ? offered[0].code : '';
  }
  return line;
}

/**
 * Re-prices every line of an order from a price book. The order keeps what the user entered (quantities, sizes,
 * hinge, notes, overrides, custom points); order numbers, product lines, prices and materials come from the book.
 * Lines whose price changes are marked with what they showed before, so nothing changes silently.
 *
 * Returns { rooms, changed, notFound } where changed counts lines whose unit price is no longer what was stored.
 */
export function repriceRooms(rooms, book, orderPg, { mark = true } = {}) {
  let changed = 0;
  let notFound = 0;
  const out = (Array.isArray(rooms) ? rooms : []).map((room) => ({
    ...room,
    items: (room.items || []).map((old) => {
      // What the line showed until now. Lines saved before price books kept ten numbers: by price group, or for
      // per-m² panels by the position of the material button.
      const legacyPanel = !old.kind && old.isSqm;
      const asSaved = legacyPanel
        ? { ...old, kind: 'mat', cols: LEGACY_MATERIAL_CODES, prices: (old.prices || []).map((v) => (v ? v : null)) }
        : { ...old, kind: old.kind || 'pg' };
      const before = hasCustomPoints(old) ? null : unitPrice(asSaved, orderPg).value;
      const item = findBookItem(book, old.sku, old.line);
      const special = book.specialByCode.get(old.sku);
      let line;
      if (!item) {
        // Not an item of this book (dropped by Pronorm, never in the books, or a special construction that was
        // added as a line of its own). The stored price stays so the total does not drop without a word.
        notFound += 1;
        line = {
          ...asSaved,
          matCode: legacyPanel ? (chosenMaterial(old) || '') : old.matCode,
          catLabel: old.catLabel || (special ? 'Modification' : CATEGORY_LABELS[old.cat] || old.cat || 'Item'),
          notInBook: !special || undefined,
          priceYear: old.priceYear || undefined,
        };
        if (special && special.kind === 'fix') {
          line = { ...line, kind: 'fix', prices: [special.points], priceYear: book.year, notInBook: undefined, desc: special.description };
        } else if (special) {
          line = { ...line, kind: 'pg', prices: special.prices, priceYear: book.year, notInBook: undefined, desc: special.description };
        }
        if (special) notFound -= 1;
      } else {
        line = { ...newLine(item) };
        USER_FIELDS.forEach((f) => { if (old[f] !== undefined) line[f] = old[f]; });
        line.attachedSCs = old.attachedSCs || [];
        if (item.kind === 'mat') {
          const wanted = chosenMaterial(old);
          // the material the user picked by name; if the book does not offer the item in it, the line says so
          if (wanted) line.matCode = columnOf(item.cols, wanted) >= 0 ? item.cols[columnOf(item.cols, wanted)] : wanted;
        }
        const sideWanted = chosenSideMaterial(old);
        line.finEndMatCode = sideWanted || '';
      }
      // special constructions attached to the line
      line.attachedSCs = (line.attachedSCs || []).map((sc) => {
        const s = book.specialByCode.get(sc.code);
        if (!s) return { ...sc, section: sc.section || 'Special', description: sc.description || sc.code, notInBook: true };
        return {
          ...sc, description: s.description, section: s.section, notes: s.notes, kind: s.kind, prices: s.prices,
          points: s.points, input: s.input, priceYear: book.year, notInBook: undefined,
        };
      });
      const after = hasCustomPoints(line) ? null : unitPrice(line, orderPg).value;
      if (!hasCustomPoints(line) && before !== after) {
        changed += 1;
        if (mark) line.repricedFrom = before;
      } else if (mark && old.repricedFrom !== undefined) {
        line.repricedFrom = old.repricedFrom;
      }
      if (!mark) delete line.repricedFrom;
      return line;
    }),
  }));
  return { rooms: out, changed, notFound };
}

/** Removes the "was ..." marks left by repriceRooms. */
export function clearRepriceMarks(rooms) {
  return rooms.map((r) => ({ ...r, items: (r.items || []).map(({ repricedFrom, ...rest }) => rest) }));
}
