/**
 * Writes the mock data as CSV, for a lakehouse or a report. Same generator the
 * app uses. Run: npm run mock-data
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CLOSED_DAYS, SPACES, mockBookingsForDay, toDay, workingDays } from '../packages/shared/dist/index.js';

const out = new URL('../mock-data/', import.meta.url);
mkdirSync(out, { recursive: true });
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
const csv = (cols, rows) => [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';

const today = new Date();
const past = [];
for (let d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1); past.length < 40; d.setDate(d.getDate() - 1)) {
  const day = toDay(d);
  if (d.getDay() % 6 && !CLOSED_DAYS.includes(day.slice(5))) past.unshift(day);
}
const rows = [
  ...past.flatMap((d) => mockBookingsForDay(d, 0, 'mock-loader')),
  ...workingDays(today, 10).flatMap((d, i) => mockBookingsForDay(d, i, 'mock-loader')),
].map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));

writeFileSync(new URL('spaces.csv', out), csv(['code', 'name', 'kind', 'level', 'capacity', 'screens'], SPACES));
writeFileSync(new URL('bookings.csv', out), csv(['ref', 'spaceCode', 'level', 'kind', 'day', 'hour', 'personName', 'createdAt'], rows));
console.log(`${SPACES.length} spaces, ${rows.length} bookings`);
