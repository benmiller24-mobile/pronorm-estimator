import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient.js';
import { useAuth } from './AuthContext.jsx';
import { decodePriceBook, pickBookFiles, yearForDate } from './pricebook.js';

// Price books live in private storage and are readable only after sign-in, by people who have been given
// access to the Estimator. Nothing about prices is in the app's code or in the browser before sign-in.
const BUCKET = 'pricebook';

const PriceBookContext = createContext(null);

export function PriceBookProvider({ children }) {
  const { user, profile } = useAuth();
  const [state, setState] = useState({ status: 'idle', files: {}, error: null });
  const cache = useRef(new Map()); // year -> Promise of the decoded book
  const signedIn = Boolean(user && profile);

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading', error: null }));
    const { data, error } = await supabase.storage.from(BUCKET).list('', { limit: 100 });
    if (error) {
      setState({ status: 'error', files: {}, error: error.message || 'The list of price books could not be read.' });
      return;
    }
    const files = pickBookFiles(data);
    if (!Object.keys(files).length) {
      setState({ status: 'error', files: {}, error: 'No price book has been published yet.' });
      return;
    }
    setState({ status: 'ready', files, error: null });
  }, []);

  useEffect(() => {
    cache.current = new Map();
    if (signedIn) refresh();
    else setState({ status: 'idle', files: {}, error: null });
  }, [signedIn, user?.id, refresh]);

  const loadBook = useCallback((year) => {
    const name = state.files[year];
    if (!name) return Promise.reject(new Error(`There is no ${year} price book.`));
    const hit = cache.current.get(name);
    if (hit) return hit;
    const job = (async () => {
      const { data, error } = await supabase.storage.from(BUCKET).download(name);
      if (error) throw new Error(error.message || `The ${year} price book could not be downloaded.`);
      const book = decodePriceBook(JSON.parse(await data.text()));
      if (book.year !== Number(year)) throw new Error(`The file for ${year} holds the ${book.year} price book.`);
      return book;
    })();
    cache.current.set(name, job);
    job.catch(() => cache.current.delete(name)); // a failed download may be tried again
    return job;
  }, [state.files]);

  const value = useMemo(() => {
    const years = Object.keys(state.files).map(Number).sort((a, b) => a - b);
    return { status: state.status, error: state.error, years, todayYear: yearForDate(years), loadBook, refresh };
  }, [state, loadBook, refresh]);

  return <PriceBookContext.Provider value={value}>{children}</PriceBookContext.Provider>;
}

export function usePriceBooks() {
  const ctx = useContext(PriceBookContext);
  if (!ctx) throw new Error('usePriceBooks must be used within PriceBookProvider');
  return ctx;
}

const FONT = "'DM Sans',system-ui,sans-serif";

function Splash({ title, text, action }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT, color: '#8a8580', background: '#f7f6f3', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 420 }}>
        <div style={{ fontFamily: "'Cormorant Garamond','Georgia',serif", fontSize: 28, fontWeight: 400, color: '#191919', marginBottom: 8 }}>pronorm</div>
        <div style={{ fontSize: 14, color: '#191919', marginBottom: 6 }}>{title}</div>
        {text && <div style={{ fontSize: 13, lineHeight: 1.5 }}>{text}</div>}
        {action}
      </div>
    </div>
  );
}

const btn = { marginTop: 14, padding: '8px 16px', fontFamily: FONT, fontSize: 13, border: '1px solid #191919', background: '#191919', color: '#fff', borderRadius: 4, cursor: 'pointer' };
const btnPlain = { ...btn, background: 'transparent', color: '#191919', marginLeft: 8 };

/**
 * Renders its children with the price book of a sales year, once it is loaded. Without a price book the
 * Estimator shows no prices at all rather than old or partial ones.
 *   year      the sales year wanted; when it has no book (or is not given) the book that applies today is used
 *   children  (book) => element
 */
export function WithPriceBook({ year, onBack, children }) {
  const { status, error, years, todayYear, loadBook, refresh } = usePriceBooks();
  const wanted = years.includes(Number(year)) ? Number(year) : todayYear;
  const [got, setGot] = useState({ book: null, error: null });

  useEffect(() => {
    let live = true;
    if (status !== 'ready' || !wanted) return undefined;
    setGot({ book: null, error: null });
    loadBook(wanted).then(
      (book) => { if (live) setGot({ book, error: null }); },
      (e) => { if (live) setGot({ book: null, error: e.message || String(e) }); },
    );
    return () => { live = false; };
  }, [status, wanted, loadBook]);

  const back = onBack ? <button style={btnPlain} onClick={onBack}>Back</button> : null;
  if (status === 'error' || got.error) {
    return (
      <Splash
        title="The price book could not be loaded"
        text={`${error || got.error} Prices are not shown without it. Check your connection and try again; if it keeps failing, contact Pronorm USA.`}
        action={<div><button style={btn} onClick={refresh}>Try again</button>{back}</div>}
      />
    );
  }
  if (!got.book) return <Splash title="Loading the price book…" />;
  return children(got.book);
}
