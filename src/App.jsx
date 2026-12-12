import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { CATEGORY_LABELS, CATEGORY_GROUPS, LINES, PG_NAMES, PG_MULTIPLIERS } from './data.js';
import { useAuth } from './AuthContext.jsx';
import { useAutoSave } from './useAutoSave.js';
import { usePriceBooks } from './PriceBookContext.jsx';
import {
  materialsOf, materialPrice, materialColumn, chosenMaterial, chosenSideMaterial, groupIndexOf, areaOf, unitPrice, hasCustomPoints,
  lineBaseTotal, lineSpecialTotal, specialPoints, sideHeights, sideDepths, sideItem, sideOf, lineIssues,
  newLine, repriceRooms, clearRepriceMarks, bookPeriod,
} from './pricebook.js';

// Inject responsive styles
if (typeof document !== 'undefined' && !document.getElementById('app-responsive-style')) {
  const style = document.createElement('style');
  style.id = 'app-responsive-style';
  style.textContent = `
    @media(max-width:767px){
      .app-layout{flex-direction:column!important}
      .sidebar-panel{width:100%!important;min-width:auto!important;border-right:none!important;border-bottom:1px solid #e4e1dc!important;max-height:50vh;overflow-y:auto!important}
      .main-panel{flex:1!important}
      /* The order table becomes one block per line, so nothing runs off the side of a phone. */
      .items-table-wrap{overflow-x:visible!important;padding:10px!important}
      .items-table,.items-table tbody{display:block!important;width:100%!important}
      .items-table thead{display:none!important}
      .items-table tr{display:flex!important;flex-wrap:wrap;align-items:center;gap:2px 10px;padding:0 2px}
      .items-table td{display:block;min-width:0;padding-top:4px!important;padding-bottom:4px!important}
      .items-table td:empty,.items-table td.sc-kind{display:none!important}
      .items-table tr.it-wide>td{flex:1 1 100%;padding-left:6px!important;padding-right:2px!important;overflow-wrap:anywhere}
      .items-table tr.it-row{padding-top:8px}
      .items-table td.it-sku{order:10;flex:1 1 0;font-size:15px!important;overflow-wrap:anywhere}
      .items-table td.it-del{order:20;flex:0 0 auto}
      .items-table td.it-type{order:30;flex:1 1 100%;padding-left:6px!important}
      .items-table td.it-hinge{order:40;padding-left:6px!important}
      .items-table td.it-fe{order:50}
      .items-table td.it-qty{order:60}
      /* unit, total and cost always share a line of their own under the controls */
      .items-table tr.it-row::before{content:'';order:65;flex:0 0 100%;height:0}
      .items-table td.it-unit{order:70;flex:1 1 0;min-width:0;text-align:right!important}
      .items-table td.it-total{order:80;text-align:right!important;min-width:76px}
      .items-table td.it-cost{order:90;text-align:right!important;min-width:76px}
      .items-table tr.sc-row td.it-sku{flex:1 1 calc(100% - 90px);font-size:13px!important}
      .items-table tr.sc-row td.it-qty{padding-left:16px!important}
      .items-table tr.sc-row td.it-total,.items-table tr.sc-row td.it-cost{min-width:58px}
      .items-table td.it-hinge::before,.items-table td.it-fe::before,.items-table tr.it-row td.it-unit::before,.items-table tr.it-row td.it-total::before,.items-table tr.it-row td.it-cost::before{display:block;font-size:9px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#8a8580;text-align:inherit}
      .items-table td.it-hinge::before{content:'Hinge';text-align:left}
      .items-table td.it-fe::before{content:'Fin end';text-align:left}
      .items-table tr.it-row td.it-unit::before{content:'Unit'}
      .items-table tr.it-row td.it-total::before{content:'Total'}
      .items-table tr.it-row td.it-cost::before{content:'Cost'}
      .items-table select{width:auto!important;max-width:100%;min-height:34px;padding:4px 26px 4px 8px!important}
      .items-table input{min-height:34px;min-width:0}
      .items-table button{min-width:34px;min-height:34px;font-size:16px!important}
      /* 16px keeps a phone from zooming the page when a field is tapped */
      .main-panel input,.main-panel select,.main-panel textarea,.sidebar-panel input,.sidebar-panel select{font-size:16px!important}
      .order-header-row{flex-wrap:wrap!important}
      .mobile-catalog-toggle{display:inline-block!important}
    }
  `;
  document.head.appendChild(style);
}

/* ── Theme ── */
const C = {
  bg: '#f7f6f3', card: '#fff', dark: '#191919', gold: '#b08d4c',
  goldMuted: 'rgba(176,141,76,.12)', border: '#e4e1dc', borderLight: '#eceae6',
  textPri: '#191919', textSec: '#8a8580', textTer: '#b5b0aa',
  success: '#3d7a4f', danger: '#c24040', accent: '#4a6fa5',
};
const FONT = "'DM Sans',system-ui,sans-serif";
const SERIF = "'Cormorant Garamond','Georgia',serif";

/* ── Dimension-based special construction codes ── */
const DIMENSION_SC = {
  'X-01-H':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 620' },
  'X-01-O':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 620' },
  'X-01-U':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 520' },
  'X-01-HFX':{ dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 620' },
  'X-06-H':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 370' },
  'X-06-O':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 370' },
  'X-06-U':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 270' },
  'X-02-H':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 620' },
  'X-02-O':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 620' },
  'X-02-U':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 520' },
  'X-07-H':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 370' },
  'X-07-U':  { dim: 'depth', label: 'Depth (mm)', placeholder: 'e.g. 270' },
  'X-03-H':  { dim: 'width', label: 'Width (mm)', placeholder: 'e.g. 450' },
  'X-03-O':  { dim: 'width', label: 'Width (mm)', placeholder: 'e.g. 450' },
  'X-03-U':  { dim: 'width', label: 'Width (mm)', placeholder: 'e.g. 350' },
  'X-15-U':  { dim: 'width', label: 'Width (mm)', placeholder: 'e.g. 350' },
  'X-04-H':  { dim: 'height', label: 'Height (mm)', placeholder: 'e.g. 780' },
  'X-04-O':  { dim: 'height', label: 'Height (mm)', placeholder: 'e.g. 780' },
  'X-04-U':  { dim: 'height', label: 'Height (mm)', placeholder: 'e.g. 680' },
  'X-35-FV': { dim: 'front', label: 'Front size (mm)', placeholder: 'e.g. 600' },
  'X-35-FV2204':{ dim: 'front', label: 'Front size (mm)', placeholder: 'e.g. 600' },
  'X-35-FVO':{ dim: 'front', label: 'Front size (mm)', placeholder: 'e.g. 600' },
  'X-35-FWV':{ dim: 'front', label: 'Front size (mm)', placeholder: 'e.g. 600' },
  'X-35-F':  { dim: 'front', label: 'Front size (mm)', placeholder: 'e.g. 600' },
  'X-13-O':  { dim: 'side', label: 'Side dim (mm)', placeholder: 'e.g. 400' },
  'X-12-O':  { dim: 'front', label: 'Front dim (mm)', placeholder: 'e.g. 400' },
};

/* ── Finished End (SSE) helpers ── */
const HINGE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'L', label: 'Left' },
  { value: 'R', label: 'Right' },
];
const FE_OPTIONS = [
  { value: '', label: 'None' },
  { value: 'L', label: 'Left' },
  { value: 'R', label: 'Right' },
  { value: 'LR', label: 'Both' },
];

// Depth code labels
const SSE_DEPTH_LABELS = { 10:'100mm', 35:'351mm', 46:'465mm', 47:'475mm', 56:'565mm', 57:'575mm', 71:'715mm', 120:'1200mm' };

/* ── Format helpers ── */
const fmtPts = n => (n === null || n === undefined ? '—' : Number(n).toLocaleString() + ' pts');
const fmtCost = (pts, cf) => '$' + (pts * cf).toFixed(2);

/* ── Main App ── */
export default function App({ order, onBack, book: firstBook }) {
  const { user, profile, signOut } = useAuth();
  const { years, todayYear, loadBook } = usePriceBooks();
  const orderId = order?.id;

  // The price book the order is priced with. Every line is brought up to it when the order opens: order numbers,
  // product lines, prices and materials come from the book; quantities, sizes and notes stay as entered.
  const [book, setBook] = useState(firstBook);
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState('');
  const opened = useMemo(() => {
    const raw = Array.isArray(order?.rooms) && order.rooms.length > 0 ? order.rooms : [{ id: Date.now(), name: 'Kitchen', items: [] }];
    return repriceRooms(raw, firstBook, order?.pg ?? 3);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const initRooms = opened.rooms;

  const items = book.items;
  const specialItems = book.special;
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [lineFilter, setLineFilter] = useState('all');
  const [pg, setPg] = useState(order?.pg ?? 3);
  const [cfInput, setCfInput] = useState(order?.cf ? String(order.cf) : '');
  const [cf, setCf] = useState(order?.cf ?? 35);
  const [projectName, setProjectName] = useState(order?.project_name || 'New Kitchen Project');
  const [rooms, setRooms] = useState(initRooms);
  const [activeRoom, setActiveRoom] = useState(initRooms[0]?.id || 1);
  const [showCost, setShowCost] = useState(order?.show_cost ?? false);
  // Parse notes field: may be JSON (new format with client info) or plain text (legacy)
  const parsedNotes = (() => {
    try {
      const n = order?.notes;
      if (!n) return {};
      const parsed = JSON.parse(n);
      if (typeof parsed === 'object' && parsed !== null) return parsed;
      return { text: n };
    } catch { return { text: order?.notes || '' }; }
  })();
  const [orderNotes, setOrderNotes] = useState(parsedNotes.text || '');
  const [clientName, setClientName] = useState(parsedNotes.clientName || '');
  const [clientEmail, setClientEmail] = useState(parsedNotes.clientEmail || '');
  const [clientPhone, setClientPhone] = useState(parsedNotes.clientPhone || '');
  const [clientAddress, setClientAddress] = useState(parsedNotes.clientAddress || '');
  const [orderRef, setOrderRef] = useState(parsedNotes.orderRef || '');
  const [projectDetailsOpen, setProjectDetailsOpen] = useState(false);
  const [showSpecial, setShowSpecial] = useState(false);
  const [scSearch, setScSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [showCatalog, setShowCatalog] = useState(true);
  const listRef = useRef(null);
  const dragIndexRef = useRef(null);
  const touchYRef = useRef(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  // Auto-save hook
  const { save, saveStatus, lastSaved } = useAutoSave(user?.id, orderId);

  // Trigger auto-save whenever order-relevant state changes
  const saveVersion = useRef(0);
  useEffect(() => {
    // Skip initial mount
    if (saveVersion.current === 0) { saveVersion.current = 1; return; }
    save({ projectName, rooms, pg, cf, showCost, orderNotes, clientName, clientEmail, clientPhone, clientAddress, orderRef, priceYear: book.year });
  }, [projectName, rooms, pg, cf, showCost, orderNotes, clientName, clientEmail, clientPhone, clientAddress, orderRef, book.year, save]);

  /* ── Changing the price book of the order ── */
  const changeBook = async (year) => {
    if (Number(year) === book.year || bookBusy) return;
    setBookBusy(true);
    setBookError('');
    try {
      const next = await loadBook(Number(year));
      setRooms(rs => repriceRooms(rs, next, pg, { mark: false }).rooms);
      setBook(next);
    } catch (e) {
      setBookError(e.message || String(e));
    }
    setBookBusy(false);
  };
  const repricedCount = useMemo(() => rooms.reduce((n, r) => n + (r.items || []).filter(i => i.repricedFrom !== undefined).length, 0), [rooms]);
  const dismissRepriced = () => setRooms(rs => clearRepriceMarks(rs));

  /* ── Filtered catalog ── */
  const filtered = useMemo(() => {
    let h = items;
    if (catFilter !== 'all') h = h.filter(i => i.cat === catFilter);
    if (lineFilter !== 'all') h = h.filter(i => i.lines.includes(lineFilter));
    if (search.trim()) {
      const words = search.toLowerCase().split(/\s+/).filter(Boolean);
      h = h.filter(i => {
        const haystack = (i.sku + ' ' + i.catLabel + ' ' + i.line + ' ' + (i.width ? i.width + 'cm' : '') + ' ' + i.desc + ' ' + i.head).toLowerCase();
        // Also create a normalized haystack without spaces in SKU prefix (e.g. "WS 16" → "WS16")
        const haystackNoSpace = haystack.replace(/^([a-z]+)\s+(\d)/, '$1$2');
        return words.every(w => haystack.includes(w) || haystackNoSpace.includes(w));
      });
    }
    return h.slice(0, 200);
  }, [items, search, catFilter, lineFilter]);

  /* ── Filtered special constructions ── */
  const filteredSC = useMemo(() => {
    if (!scSearch.trim()) return specialItems;
    const words = scSearch.toLowerCase().split(/\s+/);
    return specialItems.filter(sc => {
      const haystack = (sc.code + ' ' + sc.description + ' ' + sc.section + ' ' + sc.notes).toLowerCase();
      return words.every(w => haystack.includes(w));
    });
  }, [specialItems, scSearch]);

  /* ── Category counts ── */
  const catCounts = useMemo(() => {
    const counts = {};
    let total = 0;
    items.forEach(i => {
      counts[i.cat] = (counts[i.cat] || 0) + 1;
      total++;
    });
    counts._total = total;
    return counts;
  }, [items]);

  /* ── Room operations ── */
  const room = rooms.find(r => r.id === activeRoom) || rooms[0];

  const addToRoom = useCallback((item) => {
    // Always a new line, so each can have its own hinge, material, size and visible side
    const line = newLine(item);
    setRooms(rs => rs.map(r => (r.id !== activeRoom ? r : { ...r, items: [...r.items, line] })));
    setSelectedItemId(line.id);
  }, [activeRoom]);

  /* ── Attach SC to selected cabinet item ── */
  const addSCToRoom = useCallback((sc) => {
    if (!selectedItemId) return; // no item selected
    const isDimensionBased = !!(DIMENSION_SC[sc.code] || sc.input);
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      return {
        ...r,
        items: r.items.map(item => {
          if (item.id !== selectedItemId) return item;
          const scs = item.attachedSCs || [];
          // Dimension-based SCs always get a new row
          if (isDimensionBased) {
            return { ...item, attachedSCs: [...scs, { ...sc, qty: 1, customSize: '', id: Date.now() + Math.random() }] };
          }
          // Otherwise increment qty if already attached
          const existing = scs.find(x => x.code === sc.code);
          if (existing) {
            return { ...item, attachedSCs: scs.map(x => x.code === sc.code ? { ...x, qty: x.qty + 1 } : x) };
          }
          return { ...item, attachedSCs: [...scs, { ...sc, qty: 1, id: Date.now() + Math.random() }] };
        }),
      };
    }));
  }, [activeRoom, selectedItemId]);

  const updateQty = (itemId, qty, isSqmItem = false) => {
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      if (isSqmItem) {
        if (qty <= 0) {
          if (selectedItemId === itemId) setSelectedItemId(null);
          return { ...r, items: r.items.filter(x => x.id !== itemId) };
        }
        return { ...r, items: r.items.map(x => x.id === itemId ? { ...x, qty } : x) };
      }
      if (qty <= 0) {
        const removing = r.items.find(x => x.id === itemId || x.sku === itemId);
        if (removing && selectedItemId === removing.id) setSelectedItemId(null);
        return { ...r, items: r.items.filter(x => x.id !== itemId && x.sku !== itemId) };
      }
      return { ...r, items: r.items.map(x => (x.id === itemId || x.sku === itemId) ? { ...x, qty } : x) };
    }));
  };

  const updatePanelDims = (itemId, field, value) => {
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      return { ...r, items: r.items.map(x => x.id === itemId ? { ...x, [field]: value } : x) };
    }));
  };

  /* ── Update item property (hinge, finished end, etc.) ── */
  const updateItemProp = (itemId, field, value) => {
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      return { ...r, items: r.items.map(x => {
        if (x.id !== itemId) return x;
        const updated = { ...x, [field]: value };
        // When changing finished end to 'none', clear the visible-side settings
        if (field === 'finEnd' && !value) {
          updated.finEndSSEH = '';
          updated.finEndSSED = '';
          updated.finEndMatCode = '';
          delete updated.finEndMat;
        }
        // A material is kept while the chosen visible side is offered in it. It is assumed only when the
        // book offers a single material; otherwise the line asks for one.
        const settleSideMaterial = () => {
          const side = sideItem(book, Number(updated.finEndSSEH), Number(updated.finEndSSED));
          const offered = side ? materialsOf(side) : [];
          const wanted = chosenSideMaterial(updated);
          const keep = wanted && side && materialPrice(side, wanted) !== null;
          updated.finEndMatCode = keep ? wanted : (offered.length === 1 ? offered[0].code : '');
          delete updated.finEndMat;
        };
        if (field === 'finEndSSEH' && value) {
          const depths = sideDepths(book, Number(value));
          if (!depths.includes(Number(updated.finEndSSED))) updated.finEndSSED = depths.length === 1 ? String(depths[0]) : '';
          settleSideMaterial();
        }
        if (field === 'finEndSSED' && value && updated.finEndSSEH) settleSideMaterial();
        return updated;
      }) };
    }));
  };

  /* ── SC quantity and custom size on attached SCs ── */
  const updateAttachedSCQty = (parentItemId, scId, qty) => {
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      return {
        ...r,
        items: r.items.map(item => {
          if (item.id !== parentItemId) return item;
          if (qty <= 0) {
            return { ...item, attachedSCs: (item.attachedSCs || []).filter(x => x.id !== scId) };
          }
          return { ...item, attachedSCs: (item.attachedSCs || []).map(x => x.id === scId ? { ...x, qty } : x) };
        }),
      };
    }));
  };

  const updateAttachedSCCustomSize = (parentItemId, scId, customSize) => {
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      return {
        ...r,
        items: r.items.map(item => {
          if (item.id !== parentItemId) return item;
          return { ...item, attachedSCs: (item.attachedSCs || []).map(x => x.id === scId ? { ...x, customSize } : x) };
        }),
      };
    }));
  };

  const addRoom = () => {
    const id = Date.now();
    setRooms(rs => [...rs, { id, name: `Room ${rs.length + 1}`, items: [] }]);
    setActiveRoom(id);
    setSelectedItemId(null);
  };

  const removeRoom = (id) => {
    if (rooms.length <= 1) return;
    setRooms(rs => rs.filter(r => r.id !== id));
    if (activeRoom === id) {
      setActiveRoom(rooms.find(r => r.id !== id)?.id);
      setSelectedItemId(null);
    }
  };

  const renameRoom = (id, name) => {
    setRooms(rs => rs.map(r => r.id === id ? { ...r, name } : r));
  };

  /* ── Drag-and-drop item reordering (desktop + mobile touch) ── */
  const reorderItems = (fromIndex, toIndex) => {
    if (fromIndex === null || fromIndex === toIndex) return;
    setRooms(rs => rs.map(r => {
      if (r.id !== activeRoom) return r;
      const newItems = [...r.items];
      const [draggedItem] = newItems.splice(fromIndex, 1);
      newItems.splice(toIndex, 0, draggedItem);
      return { ...r, items: newItems };
    }));
  };

  // Desktop HTML5 drag
  const handleDragStart = (e, index) => {
    dragIndexRef.current = index;
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIndex(index);
  };
  const handleDrop = (e, dropIndex) => {
    e.preventDefault();
    reorderItems(dragIndexRef.current, dropIndex);
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };
  const handleDragEnd = () => {
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };

  // Mobile touch drag (on the grip handle only)
  // We store dragOverIndex in a ref too so the touchend handler always sees current value
  const dragOverRef = useRef(null);
  const setDragOver = (idx) => { dragOverRef.current = idx; setDragOverIndex(idx); };

  const gripRef = useCallback((node) => {
    if (!node) return;
    // Attach non-passive touchmove so preventDefault works on mobile
    const onMove = (e) => {
      if (dragIndexRef.current === null) return;
      e.preventDefault();
      const touch = e.touches[0];
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      if (el) {
        const row = el.closest('tr[data-item-index]');
        if (row) {
          const overIdx = parseInt(row.dataset.itemIndex, 10);
          if (!isNaN(overIdx)) setDragOver(overIdx);
        }
      }
    };
    node.addEventListener('touchmove', onMove, { passive: false });
    node._cleanupTouchMove = () => node.removeEventListener('touchmove', onMove);
  }, []);

  const handleTouchStart = (index) => {
    dragIndexRef.current = index;
    setDragOver(null);
  };
  const handleTouchEnd = () => {
    if (dragIndexRef.current !== null && dragOverRef.current !== null) {
      reorderItems(dragIndexRef.current, dragOverRef.current);
    }
    dragIndexRef.current = null;
    touchYRef.current = null;
    setDragOver(null);
  };

  /* ── Pricing (rules in pricebook.js) ── */
  const getItemPG = (item) => groupIndexOf(item, pg);
  const itemBaseTotal = (item) => lineBaseTotal(item, pg);
  const itemSCTotal = (item) => lineSpecialTotal(item, pg);
  const itemSide = (item) => sideOf(book, item);
  const itemFinEndTotal = (item) => { const side = itemSide(item); return side ? side.total : 0; };
  const itemFullTotal = (item) => itemBaseTotal(item) + itemSCTotal(item) + itemFinEndTotal(item);
  const itemIssues = (item) => lineIssues(book, item, pg, PG_NAMES);
  // What one unit of a line costs, as shown in the Unit column
  const unitLabel = (item) => {
    if (hasCustomPoints(item)) return fmtPts(Number(item.customPts));
    const { value } = unitPrice(item, pg);
    if (value === null) return 'no price';
    return item.isSqm ? fmtPts(value) + '/m²' : fmtPts(value);
  };

  /* ── Totals ── */
  const roomTotal = (r) => (r.items || []).reduce((s, i) => s + itemFullTotal(i), 0);
  const roomItemCount = (r) => {
    let count = 0;
    (r.items || []).forEach(i => {
      count += i.qty;
      (i.attachedSCs || []).forEach(sc => { count += sc.qty; });
    });
    return count;
  };
  const grandTotal = rooms.reduce((s, r) => s + roomTotal(r), 0);
  const grandCount = rooms.reduce((s, r) => s + roomItemCount(r), 0);
  // Lines whose price cannot be relied on. While there are any, the total is incomplete and says so.
  const openLines = rooms.reduce((n, r) => n + (r.items || []).filter(i => itemIssues(i).length > 0).length, 0);

  /* ── Get selected item info for SC panel ── */
  const selectedItem = room.items.find(i => i.id === selectedItemId);

  /* ── PDF export ── */
  const exportPDF = () => {
    const pWin = window.open('', '_blank');
    const costTh = showCost ? '<th class="r">Cost</th>' : '';
    const costTd = (pts) => showCost ? '<td class="r">' + fmtCost(pts, cf / 100) + '</td>' : '';

    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cols = showCost ? 8 : 7;

    function buildItemRows(i) {
      const area = i.isSqm ? areaOf(i) : null;
      const mat = i.kind === 'mat' ? chosenMaterial(i) : null;
      const bits = [];
      if (mat) bits.push(esc(mat));
      if (area) bits.push(area.real.toFixed(4) + ' m²' + (area.minApplied ? ', charged as ' + area.charged.toFixed(2) + ' m² (minimum)' : ''));
      const detail = bits.length ? ' <span style="color:#4a6fa5;font-size:11px">[' + bits.join(' · ') + ']</span>' : '';
      const unit = unitLabel(i) + (hasCustomPoints(i) ? '*' : '');
      const hingeLabel = i.hinge === 'L' ? 'Left' : i.hinge === 'R' ? 'Right' : '—';
      const feLabel = i.finEnd === 'L' ? 'Left' : i.finEnd === 'R' ? 'Right' : i.finEnd === 'LR' ? 'Both' : '—';
      const side = itemSide(i);
      const feCode = side && side.code ? side.code : '';
      const total = itemFullTotal(i);
      let html = '<tr><td>' + esc(i.sku) + detail + '</td><td>' + esc(i.catLabel || '') + '</td><td>' + hingeLabel + '</td><td>' + feLabel + (feCode ? ' (' + feCode + ')' : '') + '</td><td class="r">' + i.qty + '</td><td class="r">' + unit + '</td><td class="r">' + fmtPts(total) + '</td>' + costTd(total) + '</tr>';
      itemIssues(i).forEach(issue => {
        html += '<tr class="warn"><td colspan="' + cols + '" style="padding-left:24px">⚠ ' + esc(issue) + '</td></tr>';
      });
      if (i.note && i.note.trim()) {
        html += '<tr class="note"><td colspan="' + cols + '" style="padding-left:24px;font-size:11px;color:#5c544a;font-style:italic;background:#faf8f3">↳ Note: ' + esc(i.note) + '</td></tr>';
      }
      if (side && side.item && side.price !== null) {
        html += '<tr class="sc"><td style="padding-left:24px">&nbsp;&nbsp;↳ ' + feCode + '</td><td>Visible side · ' + esc(chosenSideMaterial(i)) + '</td><td></td><td></td><td class="r">' + side.sides * i.qty + '</td><td class="r">' + fmtPts(side.price) + '</td><td class="r">' + fmtPts(side.total) + '</td>' + costTd(side.total) + '</tr>';
      }
      (i.attachedSCs || []).forEach(sc => {
        const sizeNote = sc.customSize ? ' [' + esc(sc.customSize) + 'mm]' : '';
        const pts = specialPoints(sc, i, pg);
        html += '<tr class="sc"><td style="padding-left:24px">&nbsp;&nbsp;↳ ' + esc(sc.code) + sizeNote + '</td><td>Modification</td><td></td><td></td><td class="r">' + sc.qty + '</td><td class="r">' + fmtPts(pts) + '</td><td class="r">' + fmtPts((pts || 0) * sc.qty) + '</td>' + costTd((pts || 0) * sc.qty) + '</tr>';
      });
      return html;
    }

    const roomsHtml = rooms.map(r => {
      const rTotal = roomTotal(r);
      // Group items by catLabel
      const grouped = {};
      (r.items || []).forEach(item => {
        const label = item.catLabel || 'Other';
        if (!grouped[label]) grouped[label] = [];
        grouped[label].push(item);
      });

      // Build table with group headers
      let tableHtml = '<table><tr><th>SKU</th><th>Type</th><th>Hinge</th><th>Fin End</th><th class="r">Qty</th><th class="r">Unit Pts</th><th class="r">Total Pts</th>' + costTh + '</tr>';
      Object.keys(grouped).sort().forEach(catLabel => {
        tableHtml += '<tr class="group-header"><td colspan="' + (showCost ? 8 : 7) + '" style="background:#f7f6f3;font-weight:600;color:#b08d4c;padding:8px 10px;font-size:12px">' + esc(catLabel) + '</td></tr>';
        grouped[catLabel].forEach(item => {
          tableHtml += buildItemRows(item);
        });
      });
      tableHtml += '<tr class="total"><td colspan="' + (showCost ? 6 : 6) + '">Room Total</td><td class="r">' + fmtPts(rTotal) + '</td>' + costTd(rTotal) + '</tr></table>';

      return '<h2>' + esc(r.name) + '</h2>' + tableHtml;
    }).join('');

    const notesHtml = orderNotes.trim() ? '<div style="margin-top:20px;padding:12px;background:#f7f6f3;border-left:3px solid #b08d4c"><div style="font-weight:600;color:#191919;margin-bottom:6px">Notes</div><div style="font-size:12px;color:#191919;white-space:pre-wrap">' + orderNotes.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</div></div>' : '';

    // Build client info section for PDF
    const clientInfoLines = [];
    if (clientName || clientEmail || clientPhone) {
      const parts = [];
      if (clientName) parts.push(clientName);
      if (clientEmail) parts.push(clientEmail);
      if (clientPhone) parts.push(clientPhone);
      clientInfoLines.push(parts.join(' · '));
    }
    if (clientAddress) {
      clientInfoLines.push('Address: ' + clientAddress);
    }
    if (orderRef) {
      clientInfoLines.push('Ref: ' + orderRef);
    }
    const clientHtml = clientInfoLines.length > 0 ? '<div style="font-size:12px;color:#8a8580;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #e4e1dc">' + clientInfoLines.map(line => '<div>' + esc(line) + '</div>').join('') + '</div>' : '';

    const html = '<!DOCTYPE html><html><head><title>' + esc(projectName) + ' - Order</title>' +
      '<style>body{font-family:' + FONT + ';margin:40px;color:#191919}' +
      'h1{font-family:' + SERIF + ';font-weight:400;font-size:28px;margin-bottom:4px}' +
      'h2{font-size:16px;margin-top:24px;border-bottom:1px solid #e4e1dc;padding-bottom:6px}' +
      'table{width:100%;border-collapse:collapse;margin:12px 0}' +
      'th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #eceae6;font-size:13px}' +
      'th{background:#f7f6f3;font-weight:600}' +
      '.r{text-align:right}.footer{margin-top:30px;font-size:11px;color:#8a8580}' +
      '.sc{color:#4a6fa5;font-size:12px}' +
      '.warn td{color:#c24040;font-size:12px;font-weight:600;background:#fdf3f3}' +
      '.total{font-weight:700;font-size:15px;border-top:2px solid #191919}' +
      '.group-header{background:#faf9f7}</style></head><body>' +
      '<div style="display:flex;align-items:center;gap:12px;margin-bottom:16px"><div style="font-family:' + SERIF + ';font-size:24px;font-weight:400;color:#b08d4c">pronorm</div><div style="font-size:11px;font-weight:600;color:#b08d4c;background:rgba(176,141,76,.12);padding:3px 10px;border-radius:10px">Dealer Estimator</div></div>' +
      '<h1>' + esc(projectName) + '</h1>' +
      clientHtml +
      '<div style="font-size:12px;color:#8a8580;margin-bottom:12px">' + PG_NAMES[pg] + ' · Price book ' + book.year + ' (' + bookPeriod(book.year) + ') · ' + new Date().toLocaleDateString() + '</div>' +
      (openLines > 0 ? '<div style="margin-bottom:12px;padding:10px 12px;border:1px solid #c24040;background:#fdf3f3;color:#c24040;font-size:13px;font-weight:600">This estimate is incomplete: ' + openLines + ' line' + (openLines === 1 ? ' has' : 's have') + ' no reliable price (marked ⚠ below). The total leaves ' + (openLines === 1 ? 'it' : 'them') + ' out or shows an unchecked price.</div>' : '') +
      roomsHtml +
      notesHtml +
      '<div style="margin-top:20px;padding-top:12px;border-top:2px solid #191919;font-size:16px;font-weight:700">' +
      'Grand Total: ' + fmtPts(grandTotal) + (showCost ? ' · ' + fmtCost(grandTotal, cf / 100) : '') + (openLines > 0 ? ' <span style="color:#c24040;font-size:13px">(incomplete)</span>' : '') +
      '</div>' +
      '<div class="footer">Pronorm Dealer Estimator · ' + book.label + ' · ' + grandCount + ' items · ' + rooms.length + ' room(s)</div>' +
      '<script>window.print()</' + 'script></body></html>';
    pWin.document.write(html);
    pWin.document.close();
  };

  /* ── Styles ── */
  const s = {
    app: { display: 'flex', minHeight: '100vh', fontFamily: FONT, background: C.bg, color: C.textPri },
    sidebar: { width: 420, minWidth: 420, borderRight: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', background: C.card },
    main: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
    header: { padding: '16px 24px', borderBottom: `1px solid ${C.border}`, background: C.card, display: 'flex', alignItems: 'center', gap: 12 },
    logo: { fontFamily: SERIF, fontSize: 22, fontWeight: 400, letterSpacing: '-0.02em', color: C.dark },
    badge: { fontSize: 11, fontWeight: 600, color: C.gold, background: C.goldMuted, padding: '2px 8px', borderRadius: 10 },
    select: { appearance: 'none', WebkitAppearance: 'none', border: `1px solid ${C.border}`, borderRadius: 6, padding: '7px 28px 7px 10px', fontSize: 13, fontFamily: FONT, background: `${C.card} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%238a8580'/%3E%3C/svg%3E") right 10px center/10px no-repeat`, cursor: 'pointer', color: C.textPri },
    input: { border: `1px solid ${C.border}`, borderRadius: 6, padding: '7px 10px', fontSize: 13, fontFamily: FONT, color: C.textPri, outline: 'none' },
    btn: { border: `1px solid ${C.border}`, borderRadius: 6, padding: '7px 14px', fontSize: 12, fontWeight: 600, fontFamily: FONT, cursor: 'pointer', background: C.card, color: C.textPri },
    btnGold: { border: 'none', borderRadius: 6, padding: '7px 14px', fontSize: 12, fontWeight: 600, fontFamily: FONT, cursor: 'pointer', background: C.gold, color: '#fff' },
    searchWrap: { padding: '12px 16px', borderBottom: `1px solid ${C.border}` },
    searchInput: { width: '100%', border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 12px', fontSize: 13, fontFamily: FONT, color: C.textPri, outline: 'none', boxSizing: 'border-box' },
    catalogList: { flex: 1, overflow: 'auto', padding: 0 },
    row: { display: 'flex', alignItems: 'center', padding: '8px 16px', borderBottom: `1px solid ${C.borderLight}`, cursor: 'pointer', transition: 'background .15s' },
    roomPanel: { flex: 1, overflow: 'auto', padding: '16px 24px' },
    roomCard: { background: C.card, borderRadius: 10, border: `1px solid ${C.border}`, padding: 16, marginBottom: 16 },
    tab: (active) => ({ padding: '6px 14px', fontSize: 12, fontWeight: active ? 600 : 400, borderRadius: 6, cursor: 'pointer', background: active ? C.goldMuted : 'transparent', color: active ? C.gold : C.textSec, border: 'none', fontFamily: FONT }),
    toggleBtn: (active) => ({ padding: '6px 12px', fontSize: 12, fontWeight: 600, borderRadius: 6, cursor: 'pointer', border: `1px solid ${active ? C.accent : C.border}`, background: active ? C.accent : C.card, color: active ? '#fff' : C.textSec, fontFamily: FONT }),
  };

  return (
    <div style={s.app} className="app-layout">
      {/* ── Left Sidebar: Catalog ── */}
      <div style={{ ...s.sidebar, display: showCatalog ? 'flex' : 'none' }} className="sidebar-panel">
        {/* Header */}
        <div style={{ padding: '16px', borderBottom: `1px solid ${C.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={s.logo}>pronorm</span>
            <span style={s.badge}>{catCounts._total || 0} SKUs</span>
          </div>
          {/* PG selector */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {PG_NAMES.map((name, idx) => (
              <button key={idx} style={s.tab(pg === idx)} onClick={() => setPg(idx)}>
                {name} (×{(PG_MULTIPLIERS[idx] / 100).toFixed(2)})
              </button>
            ))}
          </div>
          {/* CF + Cost + PDF */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input style={{ ...s.input, width: 60 }} placeholder="CF $" value={cfInput}
              onChange={e => { setCfInput(e.target.value); const n = parseFloat(e.target.value); if (n > 0) setCf(n); }} />
            <button style={s.toggleBtn(showCost)} onClick={() => setShowCost(!showCost)}>COST</button>
            <button style={s.btn} onClick={exportPDF}>PDF ORDER</button>
          </div>
          {/* Price book of this order */}
          <div style={{ marginTop: 8, fontSize: 11, color: C.textSec }} data-testid="price-book">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontWeight: 600 }}>Price book</span>
              {years.length > 1 ? (
                <select style={{ ...s.select, fontSize: 11, padding: '3px 22px 3px 6px' }} value={book.year} disabled={bookBusy}
                  onChange={e => changeBook(e.target.value)} aria-label="Price book">
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              ) : <span style={{ fontWeight: 600, color: C.dark }}>{book.year}</span>}
              {bookBusy && <span>loading…</span>}
            </div>
            <div style={{ marginTop: 3 }}>For {bookPeriod(book.year)}.</div>
            {new Date().getFullYear() < book.year && (
              <div style={{ marginTop: 3, color: C.accent, fontWeight: 600 }} data-testid="early-book-note">
                These are {book.year} prices. An order entered with Pronorm before 1 Jan {book.year} is invoiced at {book.year - 1} prices, which the Estimator no longer carries.
              </div>
            )}
            {book.year !== todayYear && (
              <div style={{ marginTop: 3, color: book.year < todayYear ? C.danger : C.accent, fontWeight: 600 }}>
                {book.year < todayYear
                  ? `Orders entered today are priced from the ${todayYear} book.`
                  : `Orders entered today are still priced from the ${todayYear} book.`}
              </div>
            )}
            {bookError && <div style={{ marginTop: 3, color: C.danger }}>{bookError}</div>}
          </div>
        </div>

        {/* Line + Category filters */}
        <div style={{ padding: '8px 16px', display: 'flex', gap: 6, borderBottom: `1px solid ${C.border}` }}>
          <select style={{ ...s.select, flex: 1 }} value={lineFilter} onChange={e => setLineFilter(e.target.value)}>
            <option value="all">All Lines</option>
            {LINES.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <select style={{ ...s.select, flex: 1 }} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
            <option value="all">All Types ({catCounts._total || 0})</option>
            {CATEGORY_GROUPS.map(g => (
              <React.Fragment key={g.label}>
                <option disabled>── {g.label} ──</option>
                {g.cats.map(c => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]} ({catCounts[c] || 0})</option>
                ))}
              </React.Fragment>
            ))}
          </select>
        </div>

        {/* Toggle: Catalog / Special Constructions */}
        <div style={{ padding: '8px 16px', display: 'flex', gap: 6, borderBottom: `1px solid ${C.border}` }}>
          <button style={s.toggleBtn(!showSpecial)} onClick={() => setShowSpecial(false)}>Catalog</button>
          <button style={s.toggleBtn(showSpecial)} onClick={() => setShowSpecial(true)}>
            Special Constructions ({specialItems.length})
          </button>
        </div>

        {/* SC attachment target indicator */}
        {showSpecial && (
          <div style={{ padding: '6px 16px', background: selectedItem ? 'rgba(74,111,165,0.08)' : 'rgba(194,64,64,0.06)', borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
            {selectedItem ? (
              <span><span style={{ fontWeight: 600, color: C.accent }}>Attaching to:</span> {selectedItem.sku} <span style={{ color: C.textSec }}>({selectedItem.catLabel})</span></span>
            ) : (
              <span style={{ color: C.danger, fontWeight: 600 }}>Select a cabinet in the room first</span>
            )}
          </div>
        )}

        {/* Search */}
        <div style={s.searchWrap}>
          {showSpecial ? (
            <input style={s.searchInput} placeholder="Search special construction code or description..."
              value={scSearch} onChange={e => setScSearch(e.target.value)} />
          ) : (
            <input style={s.searchInput} placeholder="Search SKU, type, or keyword..."
              value={search} onChange={e => setSearch(e.target.value)} />
          )}
        </div>

        {/* Catalog / Special Constructions List */}
        <div style={s.catalogList} ref={listRef}>
          {showSpecial ? (
            filteredSC.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: C.textTer, fontSize: 13 }}>No special constructions found</div>
            ) : filteredSC.map((sc, idx) => (
              <div key={sc.code + idx} style={{ ...s.row, opacity: selectedItem ? 1 : 0.4 }}
                onMouseEnter={e => { if (selectedItem) e.currentTarget.style.background = C.goldMuted; }}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                onClick={() => addSCToRoom(sc)}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{sc.code}</div>
                  <div style={{ fontSize: 11, color: C.textSec, marginTop: 2 }}>
                    {sc.description} · <span style={{ color: C.accent }}>{sc.section}</span>
                  </div>
                  {sc.notes && <div style={{ fontSize: 10, color: C.textTer, marginTop: 1 }}>{sc.notes.substring(0, 80)}</div>}
                </div>
                <div style={{ textAlign: 'right', fontSize: 13, fontWeight: 600, color: C.gold, minWidth: 60 }}>
                  {sc.kind === 'pg' ? (
                    <>
                      {sc.prices[selectedItem ? getItemPG(selectedItem) : pg] === null ? <span style={{ color: C.danger }}>no price</span> : fmtPts(sc.prices[selectedItem ? getItemPG(selectedItem) : pg])}
                      <div style={{ fontSize: 9, fontWeight: 400, color: C.textSec }}>by price group</div>
                    </>
                  ) : fmtPts(sc.points)}
                </div>
              </div>
            ))
          ) : (
            filtered.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: C.textTer, fontSize: 13 }}>No items match your search</div>
            ) : (
              <>
                {filtered.map(item => {
                  const offered = item.kind === 'mat' ? materialsOf(item) : [];
                  const groupPrice = item.kind === 'pg' ? item.prices[pg] : item.kind === 'fix' ? item.prices[0] : null;
                  const note = item.unit === 'm2' ? 'per m²' : item.unit;
                  return (
                  <div key={item.key} style={s.row} data-sku={item.sku}
                    onMouseEnter={e => e.currentTarget.style.background = C.goldMuted}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    onClick={() => addToRoom(item)}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {item.sku}
                        {item.flag && <span title="Confirm this row with Pronorm before quoting" style={{ marginLeft: 6, fontSize: 9, fontWeight: 700, color: C.danger, border: `1px solid ${C.danger}`, borderRadius: 3, padding: '0 4px' }}>CONFIRM</span>}
                      </div>
                      <div style={{ fontSize: 11, color: C.textSec, marginTop: 2 }}>
                        {item.catLabel} · {item.line}{item.width ? ` · ${item.width}cm` : ''}
                      </div>
                      {(item.desc || item.head) && (
                        <div style={{ fontSize: 10, color: C.textTer, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.desc || item.head}>
                          {item.desc || item.head}
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: 'right', marginLeft: 8, maxWidth: '48%' }}>
                      {item.kind === 'mat' ? (
                        <>
                          <div style={{ fontSize: 12, fontWeight: 600, color: C.gold }}>by material{note ? ` · ${note}` : ''}</div>
                          <div style={{ fontSize: 10, color: C.textSec, marginTop: 1 }}>
                            {offered.map(m => `${m.code}: ${m.price}`).join(' · ')}
                          </div>
                        </>
                      ) : groupPrice === null ? (
                        <div style={{ fontSize: 11, fontWeight: 600, color: C.danger }}>not in {PG_NAMES[pg]}</div>
                      ) : (
                        <>
                          <div style={{ fontSize: 13, fontWeight: 600, color: C.gold }}>{fmtPts(groupPrice)}{note ? <span style={{ fontSize: 10, fontWeight: 400 }}> {note}</span> : null}</div>
                          {showCost && (
                            <div style={{ fontSize: 11, color: C.success, marginTop: 2 }}>
                              {fmtCost(groupPrice, cf / 100)}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  );
                })}
                {filtered.length >= 200 && (
                  <div style={{ padding: 12, textAlign: 'center', fontSize: 11, color: C.textTer }}>
                    Showing 200 of many — refine your search
                  </div>
                )}
              </>
            )
          )}
        </div>
      </div>

      {/* ── Right Side: Room Builder ── */}
      <div style={s.main} className="main-panel">
        {/* Top bar */}
        <div style={s.header} className="order-header-row">
          {onBack && (
            <button style={{ ...s.btn, marginRight: 4 }} onClick={onBack}>← Orders</button>
          )}
          <button style={{ ...s.btn, marginRight: 4, display: 'none' }} className="mobile-catalog-toggle" onClick={() => setShowCatalog(!showCatalog)} id="catalog-toggle-btn">
            {showCatalog ? '✕ Catalog' : '☰ Catalog'}
          </button>
          <input style={{ ...s.input, fontFamily: SERIF, fontSize: 18, fontWeight: 400, border: 'none', padding: '4px 0', flex: 1 }}
            value={projectName} onChange={e => setProjectName(e.target.value)} />
          {/* Save status indicator */}
          <div style={{ fontSize: 11, color: saveStatus === 'error' ? C.danger : saveStatus === 'saving' ? C.accent : saveStatus === 'saved' ? C.success : C.textTer, marginRight: 8 }}>
            {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'saved' ? 'Saved' : saveStatus === 'error' ? 'Save error' : lastSaved ? `Saved ${lastSaved.toLocaleTimeString()}` : ''}
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.gold }}>
            {fmtPts(grandTotal)}
            {showCost && <span style={{ color: C.success, marginLeft: 8 }}>{fmtCost(grandTotal, cf / 100)}</span>}
            {openLines > 0 && <span style={{ color: C.danger, marginLeft: 8, fontSize: 11 }}>incomplete</span>}
          </div>
          {/* User info + sign out */}
          <div style={{ marginLeft: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: C.textSec }}>{profile?.company_name || profile?.email}</span>
            <button style={{ ...s.btn, fontSize: 10, padding: '4px 8px' }} onClick={signOut}>Sign Out</button>
          </div>
        </div>

        {/* Room tabs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 24px', borderBottom: `1px solid ${C.border}`, background: C.card, flexWrap: 'wrap' }}>
          {rooms.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button style={s.tab(activeRoom === r.id)} onClick={() => { setActiveRoom(r.id); setSelectedItemId(null); }}>
                {r.name} ({roomItemCount(r)})
              </button>
              {rooms.length > 1 && (
                <button style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: C.textTer, padding: '2px 4px' }}
                  onClick={() => removeRoom(r.id)}>×</button>
              )}
            </div>
          ))}
          <button style={{ ...s.btn, fontSize: 11, padding: '4px 10px' }} onClick={addRoom}>+ Room</button>
        </div>

        {/* Room content */}
        <div style={s.roomPanel}>
          {/* What changed, and what still needs attention */}
          {repricedCount > 0 && (
            <div data-testid="repriced-banner" style={{ marginBottom: 12, padding: '10px 12px', border: `1px solid ${C.accent}`, background: 'rgba(74,111,165,0.06)', borderRadius: 6, fontSize: 12, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <strong>{repricedCount} line{repricedCount === 1 ? '' : 's'} now show{repricedCount === 1 ? 's' : ''} a different price.</strong>{' '}
                This order was saved before prices came from the Pronorm price book. Every line has been priced again from the {book.year} book;
                the lines that changed say what they showed before.
              </div>
              <button style={{ ...s.btn, fontSize: 11, padding: '4px 10px', whiteSpace: 'nowrap' }} onClick={dismissRepriced}>Got it</button>
            </div>
          )}
          {openLines > 0 && (
            <div data-testid="open-lines-banner" style={{ marginBottom: 12, padding: '10px 12px', border: `1px solid ${C.danger}`, background: 'rgba(194,64,64,0.06)', borderRadius: 6, fontSize: 12, color: C.danger }}>
              <strong>This estimate is incomplete.</strong>{' '}
              {openLines} line{openLines === 1 ? ' has' : 's have'} no reliable price (marked ⚠). The total leaves {openLines === 1 ? 'it' : 'them'} out or shows a price that is not checked.
            </div>
          )}

          {/* Room name edit */}
          <div style={{ marginBottom: 12 }}>
            <input style={{ ...s.input, fontWeight: 600, fontSize: 14, width: 200 }}
              value={room.name} onChange={e => renameRoom(room.id, e.target.value)} />
          </div>

          {/* Project Details (collapsible) */}
          <div style={{ marginBottom: 16, border: `1px solid ${C.border}`, borderRadius: 6, overflow: 'hidden' }}>
            <button
              style={{
                width: '100%',
                padding: 12,
                background: C.bg,
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                fontWeight: 600,
                color: C.textSec,
              }}
              onClick={() => setProjectDetailsOpen(!projectDetailsOpen)}
            >
              <span>Project Details</span>
              <span>{projectDetailsOpen ? '▼' : '▶'}</span>
            </button>
            {!projectDetailsOpen && (
              <div style={{ padding: '8px 12px', fontSize: 12, color: C.textSec, background: C.card }}>
                {clientName || orderRef ? (
                  <span>
                    {clientName && `Client: ${clientName}`}
                    {clientName && orderRef && ' · '}
                    {orderRef && `Ref: ${orderRef}`}
                  </span>
                ) : (
                  <span style={{ color: C.textTer }}>No details</span>
                )}
              </div>
            )}
            {projectDetailsOpen && (
              <div style={{ padding: 12, background: C.card, borderTop: `1px solid ${C.border}` }}>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 4 }}>Client Name</label>
                  <input style={s.input} placeholder="e.g., John Smith" value={clientName} onChange={e => setClientName(e.target.value)} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 4 }}>Email</label>
                  <input style={s.input} placeholder="e.g., john@example.com" value={clientEmail} onChange={e => setClientEmail(e.target.value)} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 4 }}>Phone</label>
                  <input style={s.input} placeholder="e.g., +44 123 456 7890" value={clientPhone} onChange={e => setClientPhone(e.target.value)} />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 4 }}>Address</label>
                  <input style={s.input} placeholder="e.g., 123 High Street, London" value={clientAddress} onChange={e => setClientAddress(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 4 }}>Order Reference</label>
                  <input style={s.input} placeholder="e.g., KIT-2024-001" value={orderRef} onChange={e => setOrderRef(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          {/* Order notes textarea (shown above items) */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: C.textSec, display: 'block', marginBottom: 6 }}>Order Notes</label>
            <textarea style={{ ...s.input, width: '100%', minHeight: 60, fontFamily: FONT, padding: '10px', boxSizing: 'border-box', resize: 'vertical' }}
              placeholder="Add notes about this order (optional)..."
              value={orderNotes}
              onChange={e => setOrderNotes(e.target.value)} />
          </div>

          {/* Items */}
          {room.items.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 48, color: C.textTer }}>
              <div style={{ fontSize: 14, marginBottom: 4 }}>Empty Room</div>
              <div style={{ fontSize: 12 }}>Click items in the catalog to add them here</div>
            </div>
          ) : (
            <div style={s.roomCard} className="items-table-wrap">
              <table className="items-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${C.border}` }}>
                    <th style={{ textAlign: 'left', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec }}>Item</th>
                    <th style={{ textAlign: 'left', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec }}>Type</th>
                    <th style={{ textAlign: 'center', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 50 }}>Hinge</th>
                    <th style={{ textAlign: 'center', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 60 }}>Fin End</th>
                    <th style={{ textAlign: 'center', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 80 }}>Qty</th>
                    <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 90 }}>Unit</th>
                    <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 90 }}>Total</th>
                    {showCost && <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 12, fontWeight: 600, color: C.textSec, width: 90 }}>Cost</th>}
                    <th style={{ width: 30 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {(room.items || []).map((item, itemIndex) => {
                    const isSelected = item.id === selectedItemId;
                    const area = item.isSqm ? areaOf(item) : null;
                    const baseTotal = itemBaseTotal(item);
                    const scTotal = itemSCTotal(item);
                    const feTotal = itemFinEndTotal(item);
                    const fullTotal = baseTotal + scTotal + feTotal;
                    const byMaterial = item.kind === 'mat';
                    const offeredMats = byMaterial ? materialsOf(item) : [];
                    const matCode = byMaterial ? chosenMaterial(item) : null;
                    const matKnown = byMaterial && materialPrice(item, matCode) !== null;
                    const sizeRow = item.isSqm || byMaterial;
                    const issues = itemIssues(item);
                    const custom = hasCustomPoints(item);
                    const attachedSCs = item.attachedSCs || [];
                    const selBorder = isSelected ? `2px solid ${C.accent}` : 'none';

                    return (
                    <React.Fragment key={item.id}>
                    {/* ── Cabinet row (clickable to select, draggable) ── */}
                    <tr
                      className="it-row"
                      data-item-index={itemIndex}
                      draggable
                      onDragStart={(e) => handleDragStart(e, itemIndex)}
                      onDragOver={(e) => handleDragOver(e, itemIndex)}
                      onDrop={(e) => handleDrop(e, itemIndex)}
                      onDragEnd={handleDragEnd}
                      style={{
                        borderBottom: (sizeRow || item.finEnd || attachedSCs.length > 0) ? 'none' : `1px solid ${C.borderLight}`,
                        background: dragOverIndex === itemIndex && dragIndexRef.current !== null && dragIndexRef.current !== itemIndex
                          ? 'rgba(176,141,76,0.12)' : isSelected ? 'rgba(74,111,165,0.06)' : 'transparent',
                        cursor: 'pointer',
                        borderLeft: selBorder,
                        opacity: dragIndexRef.current === itemIndex ? 0.5 : 1,
                        transition: 'opacity 0.2s, background 0.15s',
                      }}
                      onClick={() => setSelectedItemId(isSelected ? null : item.id)}
                    >
                      <td className="it-sku" style={{ padding: '8px 0 8px 4px', fontSize: 13, fontWeight: 600 }}>
                        <span
                          ref={gripRef}
                          style={{ cursor: 'grab', padding: '4px 6px 4px 0', color: C.textTer, fontSize: 14, userSelect: 'none', touchAction: 'none' }}
                          onTouchStart={() => handleTouchStart(itemIndex)}
                          onTouchEnd={handleTouchEnd}
                        >⠿</span>
                        {item.sku}
                        {isSelected && <span style={{ fontSize: 10, color: C.accent, marginLeft: 6 }}>SELECTED</span>}
                      </td>
                      <td className="it-type" style={{ padding: '8px 0', fontSize: 12, color: C.textSec }}>
                        {item.catLabel}{item.line ? ` · ${item.line}` : ''}
                        {item.isSqm && <span style={{ color: C.accent, fontWeight: 600 }}> · per m²</span>}
                        {!item.isSqm && item.unit && <span style={{ color: C.accent, fontWeight: 600 }}> · {item.unit}</span>}
                        {item.flag && <span title="Confirm this row with Pronorm before quoting" style={{ color: C.danger, fontWeight: 700 }}> · CONFIRM</span>}
                      </td>
                      <td className="it-hinge" style={{ textAlign: 'center', padding: '8px 0' }} onClick={e => e.stopPropagation()}>
                        {!item.isSqm && (
                          <select aria-label="Hinge side" style={{ ...s.select, fontSize: 10, padding: '2px 18px 2px 4px', width: 48 }}
                            value={item.hinge || ''} onChange={e => updateItemProp(item.id, 'hinge', e.target.value)}>
                            {HINGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="it-fe" style={{ textAlign: 'center', padding: '8px 0' }} onClick={e => e.stopPropagation()}>
                        {!item.isSqm && (
                          <select aria-label="Finished end" style={{ ...s.select, fontSize: 10, padding: '2px 18px 2px 4px', width: 58, borderColor: item.finEnd ? C.gold : C.border }}
                            value={item.finEnd || ''} onChange={e => updateItemProp(item.id, 'finEnd', e.target.value)}>
                            {FE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="it-qty" style={{ textAlign: 'center', padding: '8px 0' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                          <button aria-label="One fewer" style={{ ...s.btn, padding: '2px 8px', fontSize: 11 }} onClick={() => updateQty(item.id, item.qty - 1, item.isSqm)}>−</button>
                          <span style={{ fontSize: 13, fontWeight: 600, minWidth: 20, textAlign: 'center' }}>{item.qty}</span>
                          <button aria-label="One more" style={{ ...s.btn, padding: '2px 8px', fontSize: 11 }} onClick={() => updateQty(item.id, item.qty + 1, item.isSqm)}>+</button>
                        </div>
                      </td>
                      <td className="it-unit" style={{ textAlign: 'right', padding: '8px 0', fontSize: 13 }}>
                        {custom ? (
                          <span style={{ color: C.accent }}>{fmtPts(Number(item.customPts))}</span>
                        ) : (
                          <span style={unitPrice(item, pg).value === null ? { color: C.danger, fontWeight: 600 } : undefined}>{unitLabel(item)}</span>
                        )}
                        {item.pgOverride != null && item.pgOverride !== '' && item.kind === 'pg' && !custom && (
                          <span style={{ fontSize: 9, color: C.accent, display: 'block' }}>{PG_NAMES[Number(item.pgOverride)]}</span>
                        )}
                        {item.repricedFrom !== undefined && !custom && (
                          <span style={{ fontSize: 9, color: C.textSec, display: 'block' }} title="What this line showed before it was priced from the price book">
                            was {item.repricedFrom === null ? 'no price' : fmtPts(item.repricedFrom)}
                          </span>
                        )}
                      </td>
                      <td className="it-total" style={{ textAlign: 'right', padding: '8px 0', fontSize: 13, fontWeight: 600 }}>{fmtPts(fullTotal)}</td>
                      {showCost && <td className="it-cost" style={{ textAlign: 'right', padding: '8px 0', fontSize: 13, color: C.success }}>{fmtCost(fullTotal, cf / 100)}</td>}
                      <td className="it-del" onClick={e => e.stopPropagation()}>
                        <button aria-label={`Remove ${item.sku}`} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.danger, fontSize: 14 }}
                          onClick={() => updateQty(item.id, 0, item.isSqm)}>×</button>
                      </td>
                    </tr>

                    {/* ── Inline per-item Note ── */}
                    <tr className="it-wide" style={{
                      borderBottom: (sizeRow || item.finEnd || attachedSCs.length > 0) ? 'none' : `1px solid ${C.borderLight}`,
                      background: isSelected ? 'rgba(74,111,165,0.06)' : 'transparent',
                      borderLeft: selBorder,
                    }} onClick={e => e.stopPropagation()}>
                      <td colSpan={showCost ? 9 : 8} style={{ padding: '2px 0 6px 20px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 10, color: C.textTer, fontWeight: 600, whiteSpace: 'nowrap' }}>NOTE:</span>
                          <input
                            type="text"
                            style={{ ...s.input, flex: 1, fontSize: 11, padding: '3px 6px', borderColor: item.note ? C.gold : C.border, background: item.note ? C.goldMuted : C.card }}
                            placeholder="Add a note for this item (e.g., finish, handle, hardware)…"
                            value={item.note || ''}
                            onChange={e => updateItemProp(item.id, 'note', e.target.value)}
                          />
                        </div>
                      </td>
                    </tr>

                    {/* ── What keeps this line from having a reliable price ── */}
                    {issues.length > 0 && (
                      <tr className="it-wide" data-testid="line-issue" style={{ background: 'rgba(194,64,64,0.06)', borderLeft: selBorder }}>
                        <td colSpan={showCost ? 9 : 8} style={{ padding: '3px 0 5px 20px', fontSize: 11, fontWeight: 600, color: C.danger }}>
                          {issues.map((t, k) => <div key={k}>⚠ {t}</div>)}
                        </td>
                      </tr>
                    )}

                    {/* ── Material (items priced by material) and size (items priced per m²) ── */}
                    {sizeRow && (
                      <tr className="it-wide" style={{ borderBottom: (item.finEnd || attachedSCs.length > 0) ? 'none' : `1px solid ${C.borderLight}`, background: isSelected ? 'rgba(74,111,165,0.06)' : 'transparent', borderLeft: selBorder }}>
                        <td colSpan={showCost ? 9 : 8} style={{ padding: '2px 0 8px 4px' }} onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {byMaterial && (
                              <>
                                <span style={{ fontSize: 11, color: C.accent, fontWeight: 600 }}>Material:</span>
                                <select
                                  aria-label="Material"
                                  style={{ ...s.select, fontSize: 11, padding: '3px 24px 3px 6px', minWidth: 150, borderColor: matKnown ? C.border : C.danger }}
                                  value={matKnown ? materialColumn(item, matCode) : ''}
                                  onChange={e => updatePanelDims(item.id, 'matCode', e.target.value)}
                                >
                                  {!matKnown && <option value="">{matCode ? `${matCode}: not offered` : 'Choose…'}</option>}
                                  {offeredMats.map(m => (
                                    <option key={m.code} value={m.code}>{m.code} ({fmtPts(m.price)}{item.isSqm ? '/m²' : ''})</option>
                                  ))}
                                </select>
                              </>
                            )}
                            {item.isSqm && (
                              <>
                                <span style={{ fontSize: 11, color: C.accent, fontWeight: 600, marginLeft: byMaterial ? 4 : 0 }}>Size:</span>
                                <input
                                  style={{ ...s.input, width: 72, fontSize: 12, padding: '3px 6px', borderColor: item.panelW ? C.accent : C.border }}
                                  placeholder="W mm"
                                  value={item.panelW || ''}
                                  onChange={e => updatePanelDims(item.id, 'panelW', e.target.value)}
                                />
                                <span style={{ fontSize: 12, color: C.textSec }}>×</span>
                                <input
                                  style={{ ...s.input, width: 72, fontSize: 12, padding: '3px 6px', borderColor: item.panelH ? C.accent : C.border }}
                                  placeholder="H mm"
                                  value={item.panelH || ''}
                                  onChange={e => updatePanelDims(item.id, 'panelH', e.target.value)}
                                />
                                {area.real > 0 ? (
                                  <span style={{ fontSize: 11, color: C.success, fontWeight: 600 }}>
                                    {area.real.toFixed(4)} m²
                                    {area.minApplied && <span style={{ color: C.accent }}> · charged as {area.charged.toFixed(2)} m² (minimum calculation area)</span>}
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 10, color: C.danger }}>Enter dimensions</span>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* ── Finished End SSE config row ── */}
                    {item.finEnd && !item.isSqm && (() => {
                      const feH = item.finEndSSEH ? Number(item.finEndSSEH) : '';
                      const feD = item.finEndSSED ? Number(item.finEndSSED) : '';
                      const availDepths = feH ? sideDepths(book, feH) : [];
                      const side = itemSide(item);
                      const sideRec = (feH && feD) ? sideItem(book, feH, feD) : null;
                      const sideMats = sideRec ? materialsOf(sideRec) : [];
                      const feMat = chosenSideMaterial(item);
                      const feKnown = sideRec && materialPrice(sideRec, feMat) !== null;
                      const sides = item.finEnd === 'LR' ? 2 : 1;
                      const feSideLabel = item.finEnd === 'L' ? 'Left' : item.finEnd === 'R' ? 'Right' : 'Both (×2)';
                      return (
                        <tr className="it-wide" style={{
                          borderBottom: attachedSCs.length > 0 ? 'none' : `1px solid ${C.borderLight}`,
                          background: isSelected ? 'rgba(176,141,76,0.06)' : 'rgba(176,141,76,0.03)',
                          borderLeft: selBorder,
                        }}>
                          <td colSpan={showCost ? 9 : 8} style={{ padding: '4px 0 6px 16px' }} onClick={e => e.stopPropagation()}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11, fontWeight: 600, color: C.gold }}>↳ Visible side ({feSideLabel}):</span>
                              <select aria-label="Visible side carcase height" style={{ ...s.select, fontSize: 10, padding: '2px 20px 2px 4px', minWidth: 120 }}
                                value={item.finEndSSEH || ''} onChange={e => updateItemProp(item.id, 'finEndSSEH', e.target.value)}>
                                <option value="">Carcase height…</option>
                                {sideHeights(book).map(h => (
                                  <option key={h.code} value={h.code}>{h.label}</option>
                                ))}
                              </select>
                              {feH && (
                                <select aria-label="Visible side depth" style={{ ...s.select, fontSize: 10, padding: '2px 20px 2px 4px', minWidth: 90 }}
                                  value={item.finEndSSED || ''} onChange={e => updateItemProp(item.id, 'finEndSSED', e.target.value)}>
                                  <option value="">Depth…</option>
                                  {availDepths.map(d => (
                                    <option key={d} value={d}>{SSE_DEPTH_LABELS[d] || `depth code ${d}`}</option>
                                  ))}
                                </select>
                              )}
                              {sideRec && (
                                <select aria-label="Visible side material" style={{ ...s.select, fontSize: 10, padding: '2px 20px 2px 4px', minWidth: 130, borderColor: feKnown ? C.border : C.danger }}
                                  value={feKnown ? materialColumn(sideRec, feMat) : ''}
                                  onChange={e => updateItemProp(item.id, 'finEndMatCode', e.target.value)}>
                                  {!feKnown && <option value="">{feMat ? `${feMat}: not offered` : 'Material…'}</option>}
                                  {sideMats.map(m => (
                                    <option key={m.code} value={m.code}>{m.code} ({fmtPts(m.price)})</option>
                                  ))}
                                </select>
                              )}
                              {side && side.item && side.price !== null && (
                                <span style={{ fontSize: 11, color: C.gold, fontWeight: 600 }}>
                                  {side.code} · {fmtPts(side.price)}{sides > 1 ? ` ×${sides} = ${fmtPts(side.price * sides)}` : ''}/ea
                                </span>
                              )}
                              {sideRec && sideRec.flag && (
                                <span style={{ fontSize: 10, color: C.danger, fontWeight: 600 }}>
                                  The {book.year} book prints this row in other columns than the year before: confirm the price with Pronorm.
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })()}

                    {/* ── PG Override / Custom Pts row (when selected) ── */}
                    {isSelected && (item.kind === 'pg' || !item.isSqm) && (
                      <tr className="it-wide" style={{ borderBottom: attachedSCs.length > 0 ? 'none' : `1px solid ${C.borderLight}`, background: 'rgba(74,111,165,0.06)', borderLeft: selBorder }}>
                        <td colSpan={showCost ? 9 : 8} style={{ padding: '4px 4px 6px 4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                            {item.kind === 'pg' && (<>
                            <span style={{ fontSize: 11, color: C.accent, fontWeight: 600 }}>PG Override:</span>
                            <select
                              aria-label="Price group for this line"
                              style={{ ...s.select, fontSize: 11, padding: '2px 20px 2px 4px', minWidth: 80 }}
                              value={item.pgOverride != null && item.pgOverride !== '' ? item.pgOverride : ''}
                              onChange={e => updateItemProp(item.id, 'pgOverride', e.target.value === '' ? '' : Number(e.target.value))}
                              onClick={e => e.stopPropagation()}
                            >
                              <option value="">Order group ({PG_NAMES[pg]})</option>
                              {PG_NAMES.map((name, idx) => {
                                const v = item.prices[idx];
                                return <option key={idx} value={idx} disabled={v === null || v === undefined}>{name} — {v === null || v === undefined ? 'no price' : fmtPts(v)}</option>;
                              })}
                            </select>
                            </>)}
                            {!item.isSqm && (<>
                            <span style={{ fontSize: 11, color: C.accent, fontWeight: 600, marginLeft: 4 }}>Custom Pts:</span>
                            <input
                              style={{ ...s.input, width: 80, fontSize: 12, padding: '2px 6px', borderColor: (item.customPts != null && item.customPts !== '') ? C.accent : C.border }}
                              placeholder="auto"
                              value={item.customPts != null && item.customPts !== '' ? item.customPts : ''}
                              onClick={e => e.stopPropagation()}
                              onChange={e => {
                                const v = e.target.value;
                                updateItemProp(item.id, 'customPts', v === '' ? '' : v.replace(/[^0-9.]/g, ''));
                              }}
                            />
                            {(item.customPts != null && item.customPts !== '') && (
                              <span style={{ fontSize: 10, color: C.accent }}>replaces the book price</span>
                            )}
                            </>)}
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* ── Attached Special Constructions ── */}
                    {attachedSCs.map((sc, scIdx) => {
                      const dimInfo = DIMENSION_SC[sc.code] || (sc.input ? { label: sc.input.label, placeholder: sc.input.placeholder } : null);
                      const scPts = specialPoints(sc, item, pg);
                      const isLast = scIdx === attachedSCs.length - 1;
                      return (
                      <React.Fragment key={sc.id}>
                      <tr className="sc-row" style={{
                        borderBottom: (dimInfo || !isLast) ? 'none' : `1px solid ${C.borderLight}`,
                        background: isSelected ? 'rgba(74,111,165,0.08)' : 'rgba(74,111,165,0.03)',
                        borderLeft: selBorder,
                      }}>
                        <td className="it-sku" style={{ padding: '4px 0 4px 16px', fontSize: 12, fontWeight: 600, color: C.accent }}>
                          ↳ {sc.code}
                        </td>
                        <td className="sc-kind" style={{ padding: '4px 0', fontSize: 11, color: C.textSec }}>Modification</td>
                        <td></td><td></td>
                        <td className="it-qty" style={{ textAlign: 'center', padding: '4px 0' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                            <button style={{ ...s.btn, padding: '1px 6px', fontSize: 10 }} onClick={() => updateAttachedSCQty(item.id, sc.id, sc.qty - 1)}>−</button>
                            <span style={{ fontSize: 12, fontWeight: 600, minWidth: 16, textAlign: 'center' }}>{sc.qty}</span>
                            <button style={{ ...s.btn, padding: '1px 6px', fontSize: 10 }} onClick={() => updateAttachedSCQty(item.id, sc.id, sc.qty + 1)}>+</button>
                          </div>
                        </td>
                        <td className="it-unit" style={{ textAlign: 'right', padding: '4px 0', fontSize: 12, color: scPts === null ? C.danger : undefined }}>{scPts === null ? 'no price' : fmtPts(scPts)}</td>
                        <td className="it-total" style={{ textAlign: 'right', padding: '4px 0', fontSize: 12, fontWeight: 600, color: C.accent }}>{fmtPts((scPts || 0) * sc.qty)}</td>
                        {showCost && <td className="it-cost" style={{ textAlign: 'right', padding: '4px 0', fontSize: 12, color: C.success }}>{fmtCost((scPts || 0) * sc.qty, cf / 100)}</td>}
                        <td className="it-del">
                          <button aria-label={`Remove ${sc.code}`} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.danger, fontSize: 12 }}
                            onClick={() => updateAttachedSCQty(item.id, sc.id, 0)}>×</button>
                        </td>
                      </tr>
                      {dimInfo && (
                        <tr className="it-wide" style={{
                          borderBottom: isLast ? `1px solid ${C.borderLight}` : 'none',
                          background: isSelected ? 'rgba(74,111,165,0.08)' : 'rgba(74,111,165,0.03)',
                          borderLeft: selBorder,
                        }}>
                          <td colSpan={showCost ? 9 : 8} style={{ padding: '0 0 6px 20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontSize: 11, color: C.accent, fontWeight: 600 }}>{dimInfo.label}:</span>
                              <input
                                style={{ ...s.input, width: 100, fontSize: 12, padding: '3px 6px', borderColor: sc.customSize ? C.accent : C.border }}
                                placeholder={dimInfo.placeholder}
                                value={sc.customSize || ''}
                                onChange={e => updateAttachedSCCustomSize(item.id, sc.id, e.target.value)}
                              />
                              {!sc.customSize && <span style={{ fontSize: 10, color: C.danger }}>Enter custom size</span>}
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                      );
                    })}
                    </React.Fragment>
                    );
                  })}
                </tbody>
              </table>

              {/* Room total */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16, marginTop: 12, paddingTop: 12, borderTop: `2px solid ${C.dark}` }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>Room Total</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.gold }}>{fmtPts(roomTotal(room))}</div>
                {showCost && <div style={{ fontSize: 14, fontWeight: 700, color: C.success }}>{fmtCost(roomTotal(room), cf / 100)}</div>}
              </div>
            </div>
          )}

          {/* Grand total */}
          {rooms.length > 1 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16, padding: '12px 0', borderTop: `2px solid ${C.gold}` }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Grand Total</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.gold }}>
                {fmtPts(grandTotal)}
              </div>
              {showCost && <div style={{ fontSize: 16, fontWeight: 700, color: C.success }}>{fmtCost(grandTotal, cf / 100)}</div>}
              <div style={{ fontSize: 12, color: C.textSec, alignSelf: 'center' }}>
                {grandCount} items · {rooms.length} rooms
              </div>
            </div>
          )}

          {/* Summary */}
          <div style={{ fontSize: 11, color: C.textTer, marginTop: 12 }}>
            {grandCount} items · {rooms.length} room{rooms.length > 1 ? 's' : ''} · {book.label} · classicline not included
          </div>
        </div>
      </div>
    </div>
  );
}
