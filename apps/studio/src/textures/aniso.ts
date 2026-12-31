let maxAniso = 1;
export function setMaxAniso(n: number): void { maxAniso = Math.min(8, Math.max(1, n || 1)); }
export function getMaxAniso(): number { return maxAniso; }
