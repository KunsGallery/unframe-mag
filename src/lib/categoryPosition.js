const toIndex = (value) => (value === null || value === undefined || value === "" ? NaN : Number(value));

// Where an article sits among published articles of its category: rank 1 is the
// oldest. `sortIndexes` are the category's sortIndex values, this article included.
export function categoryRank(sortIndexes, sortIndex) {
  const own = toIndex(sortIndex);
  if (!Number.isFinite(own)) return null;
  const indexes = (sortIndexes || []).map(toIndex).filter(Number.isFinite);
  const rank = indexes.filter((value) => value <= own).length;
  return rank ? { rank, total: indexes.length } : null;
}
