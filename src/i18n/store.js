// Reader-facing language. Korean source strings are the keys; English comes
// from a dictionary, and anything missing stays in Korean.
export const LANGUAGES = ['ko', 'en'];
export const LANG_STORAGE_KEY = 'uf_lang';

// Marks Korean text kept in data (module-level constants); render it with t(value).
export const tk = (ko) => ko;

const valid = (value) => (LANGUAGES.includes(value) ? value : null);

export function resolveLanguage({ search = '', saved = null } = {}) {
  const fromUrl = valid(new URLSearchParams(search).get('lang'));
  return fromUrl || valid(saved) || 'ko';
}

export function format(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
}

export function createLanguageStore({ initial = 'ko', dictionary = {}, save = () => {}, onChange = () => {} } = {}) {
  let lang = valid(initial) || 'ko';
  const listeners = new Set();
  return {
    getLang: () => lang,
    setLang(next) {
      if (!valid(next) || next === lang) return;
      lang = next;
      save(lang);
      onChange(lang);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    t: (ko, vars) => format(lang === 'en' && Object.hasOwn(dictionary, ko) ? dictionary[ko] : ko, vars),
  };
}
