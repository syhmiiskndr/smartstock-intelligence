/* Date helpers for the Activity page, in local time. */
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
// [from, to) of the day, the Monday-to-Sunday week, or the month that holds `d`
export function range(period, d) {
  const y = d.getFullYear(), m = d.getMonth();
  if (period === 'month') return [new Date(y, m, 1), new Date(y, m + 1, 1)];
  const start = d.getDate() - (period === 'week' ? (d.getDay() + 6) % 7 : 0);
  return [new Date(y, m, start), new Date(y, m, start + (period === 'week' ? 7 : 1))];
}
// the oldest day the page shows for this selection: the start of the month, or of a week that began in the month before
export const loadFrom = (d) => { const a = range('month', d)[0], b = range('week', d)[0]; return a < b ? a : b; };
