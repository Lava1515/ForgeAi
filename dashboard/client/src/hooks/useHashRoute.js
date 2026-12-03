// useHashRoute: which page is open. The hash (#/<id>) is local to this browser tab, so each window can stay on its own
// view; with no hash, sessionStorage (app.activeTab) restores the last tab. Ids and aliases are in nav.js (never rename an id).
//   const { activeTab, setActiveTab } = useHashRoute();
// setActiveTab(id) ignores an id that is not in nav.js; it also accepts a function of the current tab.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_TAB, isNavId, resolveNavHash } from '../nav.js';
import usePersisted from '../usePersisted.js';

export default function useHashRoute() {
  const [storedTab, setStoredTab] = usePersisted('app.activeTab', DEFAULT_TAB, { storage: 'session', syncTabs: false });
  const [activeTab, setActiveTabState] = useState(() => resolveNavHash(window.location.hash || storedTab));
  const activeRef = useRef(activeTab);
  activeRef.current = activeTab;
  const startTabRef = useRef(storedTab); // what an empty hash falls back to: the tab stored when the page loaded

  const setActiveTab = useCallback((tab) => {
    const nextTab = typeof tab === 'function' ? tab(activeRef.current) : tab;
    if (!isNavId(nextTab)) return;
    setActiveTabState(nextTab);
    setStoredTab(nextTab);
    const nextHash = `#/${nextTab}`;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
  }, [setStoredTab]);

  useEffect(() => {
    const syncFromHash = () => {
      const nextTab = resolveNavHash(window.location.hash || startTabRef.current);
      setActiveTabState(nextTab);
      if (window.location.hash !== `#/${nextTab}`) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${nextTab}`);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  return { activeTab, setActiveTab };
}
