import { writeFileSync } from 'node:fs';

export const START_PATH = '/requests';

/** The export could not finish, so no CSV was written. */
export class ExportError extends Error {
  name = 'ExportError';
}

/**
 * Follows `next` from /requests until it is null and returns every item in page order.
 * Throws ExportError on the first non-200 response, or if `next` points back to a page
 * already fetched (which would otherwise loop forever).
 */
export async function fetchAllItems(get) {
  const items = [];
  const fetched = new Set();
  let path = START_PATH;
  while (path !== null) {
    if (fetched.has(path)) {
      throw new ExportError(`pagination loop: ${path} was already fetched`);
    }
    fetched.add(path);
    const { status, body } = await get(path);
    if (status !== 200) {
      throw new ExportError(`GET ${path} returned HTTP ${status}`);
    }
    const page = JSON.parse(body);
    items.push(...page.items);
    path = page.next ?? null;
  }
  return items;
}

/**
 * Keeps records whose status is exactly "open". Each id keeps its first open
 * occurrence, and records stay in the order they were first seen.
 */
export function selectOpenRequests(items) {
  const firstOpen = new Map(); // a Map keeps insertion order
  for (const { id, title, status } of items) {
    if (status === 'open' && !firstOpen.has(id)) {
      firstOpen.set(id, { id, title });
    }
  }
  return [...firstOpen.values()];
}

/** Builds the CSV text: an id,title header, then one line per row. */
export function toCsv(rows) {
  const lines = [['id', 'title'], ...rows.map(({ id, title }) => [id, title])];
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n';
}

// Quotes a field that contains a comma, double quote or line break, doubling inner quotes.
function csvField(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Loads every page first, then writes the CSV, so a failed page never touches the file. */
export async function exportOpenRequests(get, outputPath) {
  const rows = selectOpenRequests(await fetchAllItems(get));
  writeFileSync(outputPath, toCsv(rows));
  return rows.length;
}
