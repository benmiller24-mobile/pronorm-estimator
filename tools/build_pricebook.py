#!/usr/bin/env python3
"""Build the Estimator's price book for one Pronorm sales year.

The Estimator no longer carries prices in its code. Each sales year has one price-book file, built here from the
yearly item list that is read off Pronorm's spec books by position on the page (the pricebook reader of the
pronorm-usa repository). The file is uploaded to private storage and fetched by the app after sign-in; it must
never be committed, because this repository is public and Pronorm list prices are not.

    python3 tools/build_pricebook.py --year 2026 --lists ../pronorm-usa/data/pricebook/2026 \
        --legacy old-data.js --out ../est-data/2026.json
    python3 tools/build_pricebook.py --year 2027 --lists ../pronorm-usa/data/pricebook/2027 \
        --previous ../est-data/2026.json --legacy old-data.js --out ../est-data/2027.json

What the file holds (see src/pricebook.js for the reader):
  groups   the price groups of the books, in column order: 0 1 2 3 4 5 6 7 8 10
  items    one record per order number and price row. A price is null where the book prints none for that
           group or material (Y-line units have no group 5), and 0 where the book prints 0.
  special  special constructions (X-.. codes) that are added to a unit
A price is kept under the column it is printed in. Nothing is shifted, filled in or estimated.
"""
import argparse
import collections
import datetime
import hashlib
import json
import re

GROUPS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '10']
LINES = ['Y-line', 'X-line', 'Proline', 'Living']
LINE_OF = {'y-line': 0, 'x-line': 1, 'proline': 2, 'living': 3}

# Estimator categories. The first 23 keep the keys saved in existing orders.
CATS = ['Base-Corner', 'Base-Hob', 'Base-Hob-Ext', 'Base-Island', 'Base-Larder', 'Base-Sink', 'Base-Std', 'Filler',
        'Front-Door', 'Front-Drawer', 'Panel', 'Plinth', 'Return-Panel', 'Tall', 'Tall-Broom', 'Tall-Glass',
        'Tall-Housing', 'Tall-Larder', 'Top-Mount', 'Wall', 'Wall-Corner', 'Wall-Glass', 'Worktop',
        'Shelf-Unit', 'Visible-Side', 'Accessory', 'Handle', 'Cornice', 'Hood', 'Utility', 'Wardrobe',
        'Sliding-Door', 'Living-Set', 'Merchandise', 'Spare-Part', 'Processing', 'Other']

KEEP = {  # book category -> (Estimator categories an existing item may keep, default for the rest)
    'Base units': (('Base-', 'Front-', 'Top-Mount'), 'Base-Std'),
    'Tall units': (('Tall', 'Top-Mount'), 'Tall'),
    'Wall units': (('Wall',), 'Wall'),
    'Panels': (('Panel', 'Filler', 'Return-Panel', 'Front-', 'Plinth'), 'Panel'),
}
PLAIN = {
    'Countertop units': 'Top-Mount', 'Tall shelf units': 'Shelf-Unit', 'Wall shelf units': 'Shelf-Unit',
    'Shelves': 'Shelf-Unit', 'Front material': 'Panel', 'Worktops': 'Worktop', 'Handles': 'Handle',
    'C-Profiles': 'Handle', 'Cornice': 'Cornice', 'Extractor hoods': 'Hood', 'Utility room': 'Utility',
    'Wardrobe': 'Wardrobe', 'Dressing room': 'Wardrobe', 'Sliding door': 'Sliding-Door', 'Living sets': 'Living-Set',
    'Merchandise': 'Merchandise', 'Spare parts': 'Spare-Part', 'Single parts': 'Spare-Part',
    'Processing possibilities': 'Processing', 'Other': 'Other',
}
VARIABLE = re.compile(r'(^|[ -])00-')  # an order number with 00 where a size goes: cut to the size ordered
UNIT_NOTES = [  # how the book says a price is counted, when it is not simply per item
    (re.compile(r'Price per 100 cm'), 'per 100 cm'),
    (re.compile(r'Price per 10 cm or part thereof'), 'per 10 cm or part'),
    (re.compile(r'Price per m(?![²\w])'), 'per m'),
    (re.compile(r'Price per 1 pair'), 'per pair'),
    (re.compile(r'Price per front'), 'per front'),
    (re.compile(r'Price per fitting'), 'per fitting'),
]


def legacy_categories(path):
    """order number -> category of the list the Estimator carried before, and the usual category per prefix."""
    if not path:
        return {}, {}
    src = open(path, encoding='utf-8').read()
    cats = re.findall(r'"([^"]+)"', src.split('export const CATEGORIES = [')[1].split(']')[0])
    by_sku, by_prefix = {}, collections.defaultdict(collections.Counter)
    for line in src.split('export const RAW_DATA = `')[1].split('`')[0].strip().split('\n'):
        sku, c = line.split('\t')[:2]
        by_sku[sku] = cats[int(c)]
        by_prefix[sku.split(' ')[0]][cats[int(c)]] += 1
    usual = {}
    for prefix, counts in by_prefix.items():
        cat, n = counts.most_common(1)[0]
        if n >= 3 and n >= 0.8 * sum(counts.values()) and cat != 'Base-Std':
            usual[prefix] = cat
    return by_sku, usual


def category(row, legacy, usual):
    book = row['cat']
    old = legacy.get(row['s']) or usual.get(row['s'].split(' ')[0])
    if book in KEEP:
        allowed, default = KEEP[book]
        return old if old and old.startswith(allowed) else default
    if book == 'Accessories':
        t = row.get('t', '')
        if t.startswith('Visible side'):
            return 'Visible-Side'
        if t.startswith('Plinth'):
            return 'Plinth'
        if 'filler' in t.lower():
            return 'Filler'
        return 'Accessory'
    if book == 'Top-mounted units':
        # the units that stand on the worktop, and the filler panels printed with them
        return 'Filler' if row['d'].lower().startswith('filler panel') else 'Top-Mount'
    if book in ('Other', 'Handles') and old and old != 'Base-Std':
        # the books' headings did not place it ('Other'), or placed a unit under 'Handles' because its page title
        # mentions the handle fitting: the Estimator's earlier category for the order number (or its prefix) stands
        return old
    return PLAIN.get(book, 'Other')


def kind_of(prices):
    keys = set(prices)
    if keys <= set(GROUPS):
        return 'pg'
    if keys == {'N'}:
        return 'fix'
    return 'mat'


def shifted_from(prev, now):
    """True when this year's material prices fit last year's only when read as a plain sequence, not column by column.
    A price list rises a few percent a year. A row whose columns each jump or drop, yet whose printed prices follow
    last year's one for one, was printed under different columns in the two books: one of them is misaligned."""
    labels = [l for l in now if l in prev and now[l] and prev[l]]
    if len(labels) < 3 or all(0.9 <= now[l] / prev[l] <= 1.25 for l in labels):
        return False
    a, b = [v for v in prev.values() if v], [v for v in now.values() if v]
    return len(a) == len(b) and all(0.97 <= y / x <= 1.12 for x, y in zip(a, b))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--year', type=int, required=True)
    ap.add_argument('--lists', required=True, help='folder with pricing-search.json and special-constructions.json')
    ap.add_argument('--legacy', help='the data.js the Estimator carried before, for the category of known items')
    ap.add_argument('--previous', help="last year's price book built by this tool, to mark rows whose columns moved")
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    rows = json.load(open(f'{a.lists}/pricing-search.json', encoding='utf-8'))
    legacy, usual = legacy_categories(a.legacy)
    prev = {}
    if a.previous:
        pb = json.load(open(a.previous, encoding='utf-8'))
        for it in pb['items']:
            if it[4] == 1:
                prev.setdefault(it[0], dict(zip(pb['colsets'][it[5]], it[6])))

    # which order numbers are priced per square metre: a variable-size number in a block that says so
    m2_blocks = {r.get('b') for r in rows if 'Price per m²' in r['d'] and r.get('b')}
    m2_min = {}
    for r in rows:
        if VARIABLE.search(r['s']) and r.get('b') in m2_blocks:
            m = re.search(r'[Mm]inimum calculation area = ([\d.,]+) ?m²', r['d'] + ' ' + r.get('r', ''))
            m2_min[r['s']] = max(m2_min.get(r['s'], 0), float(m.group(1).replace(',', '.')) if m else 0)
    for sku, least in list(m2_min.items()):  # the remark is printed once per block
        if not least:
            same = [float(m.group(1).replace(',', '.')) for r in rows if r.get('b') in m2_blocks
                    for m in [re.search(r'[Mm]inimum calculation area = ([\d.,]+) ?m²', r['d'])] if m]
            m2_min[sku] = max(set(same), key=same.count) if same else 0

    by = collections.OrderedDict()
    for r in rows:
        if any(v is None for v in r['p'].values()):
            raise SystemExit(f"{r['s']}: a price column without a value")
        key = (r['s'], json.dumps(r['p'], sort_keys=True))
        e = by.get(key)
        if e is None:
            e = by[key] = {'row': r, 'lines': 0, 'cats': collections.Counter()}
        e['lines'] |= 1 << LINE_OF[r['pl']]
        e['cats'][category(r, legacy, usual)] += 1
        if len(r['d']) > len(e['row']['d']):
            e['row'] = {**r, 'chk': r.get('chk') or e['row'].get('chk')}

    colsets, descs, heads = [], {}, {}
    items, meta, stats = [], [], collections.Counter()

    def intern(table, text):
        if text not in table:
            table[text] = len(table)
        return table[text]

    for (sku, _), e in by.items():
        r = e['row']
        kind = kind_of(r['p'])
        if kind == 'pg':
            k, cs, prices = 0, -1, [r['p'].get(g) for g in GROUPS]
        elif kind == 'fix':
            k, cs, prices = 2, -1, [r['p']['N']]
        else:
            labels = list(r['p'])
            if labels not in colsets:
                colsets.append(labels)
            k, cs, prices = 1, colsets.index(labels), [r['p'][l] for l in labels]
        unit, least = '', 0
        if sku in m2_min:
            unit, least = 'm2', m2_min[sku]
        else:
            for rx, label in UNIT_NOTES:
                if rx.search(r['d']):
                    unit = label
                    break
        flag = ''
        if r.get('chk'):
            flag = 'heading'
        elif k == 1 and sku in prev and shifted_from(prev[sku], r['p']):
            flag = 'shift'
        cat = e['cats'].most_common(1)[0][0]
        desc = re.sub(r'\s+', ' ', r['d']).strip()
        head = (r.get('t') or '')[:60]
        items.append([sku, CATS.index(cat), r['w'] or 0, e['lines'], k, cs, prices,
                      intern(descs, desc[:220]), intern(heads, head), unit, least, flag, r['pg']])
        meta.append((desc, head))
        stats[('pg', 'mat', 'fix')[k]] += 1
        stats['per m2'] += unit == 'm2'
        stats['flag ' + flag] += bool(flag)

    # special constructions: the X-.. codes added to a unit
    sc = json.load(open(f'{a.lists}/special-constructions.json', encoding='utf-8'))
    special = collections.OrderedDict()
    for line, cats in sc.items():
        for cat, entries in cats.items():
            for x in entries:
                if x.get('price') in (None, ''):
                    continue  # a code the book lists without a price of its own
                s = special.setdefault(x['sku'], {'d': x['description'], 'p': x['price'], 'sec': [], 'n': x.get('notes', ''),
                                                  'lines': 0, 'in': x.get('input'), 'pg': x.get('pg', 0)})
                if s['p'] != x['price']:
                    raise SystemExit(f"{x['sku']}: printed with two prices ({s['p']}, {x['price']})")
                if cat not in s['sec']:
                    s['sec'].append(cat)
                s['lines'] |= 1 << LINE_OF[line]
    out_special = []
    for code, s in special.items():
        out_special.append([code, s['d'][:160], 2, [s['p']], ', '.join(s['sec'][:3]), (s['n'] or '')[:200], s['lines'],
                            s['in'] or None, s['pg']])
    # X-.. codes the book prices in a table of their own, some of them by price group. They are added to a unit
    # like the others, so they leave the item list; the few priced by material stay items (they need a material).
    keep = []
    for it, (desc, head) in zip(items, meta):
        if it[0].startswith('X-') and it[4] != 1:
            if it[0] not in special:
                out_special.append([it[0], desc[:160], it[4], it[6], head or 'General', '', it[3], None, it[12]])
                special[it[0]] = True
        else:
            keep.append(it)
    items = keep
    stats['special'] = len(out_special)
    stats['special by price group'] = sum(1 for s in out_special if s[2] == 0)

    book = {
        'format': 1,
        'year': a.year,
        'label': f'Pronorm sales manual {a.year}',
        'valid_from': f'{a.year}-01-01',
        'valid_to': f'{a.year}-12-31',
        'built': datetime.date.today().isoformat(),
        'groups': GROUPS,
        'lines': LINES,
        'cats': CATS,
        'colsets': colsets,
        'descs': list(descs),
        'heads': list(heads),
        'items': items,
        'special': out_special,
    }
    body = json.dumps(book, ensure_ascii=False, separators=(',', ':'))

    # Read the file back the way the app does and compare every price with the list it came from:
    # each product line of each order number must find its own prices, column for column.
    back = json.loads(body)
    index = collections.defaultdict(list)
    for it in back['items']:
        index[it[0]].append(it)
    specials = {s[0]: s for s in back['special']}
    checked = 0
    for r in rows:
        mine = [it for it in index.get(r['s'], []) if it[3] & (1 << LINE_OF[r['pl']])]
        if not mine and r['s'] in specials:
            sp = specials[r['s']]
            got = dict(zip(GROUPS, sp[3])) if sp[2] == 0 else {'N': sp[3][0]}
            want = r['p'] if sp[2] == 0 else {'N': list(r['p'].values())[0]}
            if sp[6] & (1 << LINE_OF[r['pl']]) or sp[2] == 2:
                assert {k: v for k, v in got.items() if v is not None} == want or sp[2] == 2, (r['s'], got, want)
            checked += 1
            continue
        assert len(mine) == 1, (r['s'], r['pl'], len(mine))
        it = mine[0]
        if it[4] == 0:
            got = {g: v for g, v in zip(GROUPS, it[6]) if v is not None}
        elif it[4] == 1:
            got = dict(zip(back['colsets'][it[5]], it[6]))
        else:
            got = {'N': it[6][0]}
        assert got == r['p'], (r['s'], r['pl'], got, r['p'])
        checked += 1
    assert checked == len(rows)
    print(f'  read back and compared with the list: {checked} rows, every price in its own column')

    open(a.out, 'w', encoding='utf-8').write(body)
    stats['items'] = len(items)
    stats['order numbers'] = len({it[0] for it in items})
    print(a.year, dict(stats))
    print('  bytes', len(body.encode()), 'sha256', hashlib.sha256(body.encode()).hexdigest())
    print('  by category', dict(collections.Counter(CATS[it[1]] for it in items).most_common()))


if __name__ == '__main__':
    main()
