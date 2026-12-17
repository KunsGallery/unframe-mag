import { useSyncExternalStore } from 'react';
import { EN } from './en.js';
import { LANG_STORAGE_KEY, createLanguageStore, resolveLanguage } from './store.js';

export { tk } from './store.js';

const readSaved = () => { try { return localStorage.getItem(LANG_STORAGE_KEY); } catch { return null; } };
const hasWindow = typeof window !== 'undefined';

const store = createLanguageStore({
  initial: hasWindow ? resolveLanguage({ search: window.location.search, saved: readSaved() }) : 'ko',
  dictionary: EN,
  save: (lang) => { try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch { /* private mode */ } },
  onChange: (lang) => { if (hasWindow) document.documentElement.lang = lang; },
});

// A ?lang= link is a choice too: remember it.
if (hasWindow) {
  const initial = store.getLang();
  if (new URLSearchParams(window.location.search).has('lang')) { try { localStorage.setItem(LANG_STORAGE_KEY, initial); } catch { /* private mode */ } }
  document.documentElement.lang = initial;
}

export const t = store.t;
export const getLang = store.getLang;
export const setLang = store.setLang;
export const useLang = () => useSyncExternalStore(store.subscribe, store.getLang, () => 'ko');
