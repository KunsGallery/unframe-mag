let cached;
let pending;

export function loadUpCatalog({ refresh = false } = {}) {
  if (!refresh && cached?.until > Date.now()) return Promise.resolve(cached.catalog);
  if (!pending) pending = fetch('/api/up-catalog', { signal: AbortSignal.timeout(6200) })
    .then(async (response) => {
      if (!response.ok) throw new Error('UP catalog unavailable');
      const data = await response.json();
      if (!Array.isArray(data.tracks) || !Array.isArray(data.playlists)) throw new Error('Invalid UP catalog');
      cached = { catalog: data, until: Date.now() + 90_000 };
      return data;
    })
    .finally(() => { pending = undefined; });
  return pending;
}
