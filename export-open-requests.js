// Exports open service requests from the mock GET /requests API to open_requests.csv.
//
//   node export-open-requests.js                 write open_requests.csv
//   node export-open-requests.js --simulate-503  the mock returns HTTP 503 for /requests?page=2
import { parseArgs } from 'node:util';

import { createMockApi } from './src/mock-api.js';
import { ExportError, exportOpenRequests } from './src/open-requests.js';

const OUTPUT_PATH = 'open_requests.csv';

const { values } = parseArgs({ options: { 'simulate-503': { type: 'boolean' } } });
const failures = values['simulate-503'] ? { '/requests?page=2': 503 } : {};

try {
  const count = await exportOpenRequests(createMockApi({ failures }), OUTPUT_PATH);
  console.log(`Wrote ${count} open requests to ${OUTPUT_PATH}`);
} catch (error) {
  if (!(error instanceof ExportError)) throw error;
  console.error(`Error: ${error.message} (${OUTPUT_PATH} not written)`);
  process.exitCode = 1;
}
