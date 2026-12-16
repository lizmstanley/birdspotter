/** @returns `index` moved inside a list of `count` items; 0 for an empty list */
export function clampedIndex(index: number, count: number): number {
  return Math.max(0, Math.min(index, count - 1));
}

/** @returns the index `step` places from `index`, stopping at the first and last item */
export function steppedIndex(index: number, step: number, count: number): number {
  return clampedIndex(clampedIndex(index, count) + step, count);
}
