import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { newEventId } from '../lib/metaCapi.js';

const HISTORY_KEY = 'solumStorefrontScroll';

export default function useStorefrontScroll() {
  const { key, pathname, hash } = useLocation();

  useLayoutEffect(() => {
    const history = window.history;
    const entry = history.state?.[HISTORY_KEY];
    const id = entry ?? newEventId();
    const storageKey = `solum-scroll:${id}`;
    if (!entry) history.replaceState({ ...history.state, [HISTORY_KEY]: id }, '');

    const previousMode = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    let saved;
    try {
      saved = sessionStorage.getItem(storageKey);
    } catch { /* Storage can be disabled. */ }

    const anchor = hash && document.getElementById(hash.slice(1));
    if (saved != null) window.scrollTo({ top: Number(saved), behavior: 'instant' });
    else if (anchor) anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });

    let latest = window.scrollY;
    function onScroll() {
      if (history.state?.[HISTORY_KEY] === id) latest = window.scrollY;
    }
    function save() {
      onScroll();
      try {
        sessionStorage.setItem(storageKey, String(latest));
      } catch { /* Browser history still works with storage disabled. */ }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      save();
      history.scrollRestoration = previousMode;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', save);
    };
  }, [key, pathname, hash]);
}
