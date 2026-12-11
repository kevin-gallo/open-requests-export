// Mock of the operations team's GET /requests endpoint.

// The two pages from the brief.
export const PAGES = {
  '/requests': {
    items: [
      { id: 'R1', title: 'Check meter', status: 'open' },
      { id: 'R2', title: 'Close ticket', status: 'closed' },
    ],
    next: '/requests?page=2',
  },
  '/requests?page=2': {
    items: [
      { id: 'R1', title: 'Updated title', status: 'open' },
      { id: 'R3', title: 'Review pump, then log', status: 'open' },
    ],
    next: null,
  },
};

/**
 * Returns get(path), which resolves to { status, body } like a tiny HTTP client.
 *
 * pages:    path -> response JSON (defaults to the brief's two pages)
 * failures: path -> status code returned instead of 200, e.g. { '/requests?page=2': 503 }
 */
export function createMockApi({ pages = PAGES, failures = {} } = {}) {
  return async function get(path) {
    if (Object.hasOwn(failures, path)) {
      return { status: failures[path], body: JSON.stringify({ error: 'simulated failure' }) };
    }
    if (!Object.hasOwn(pages, path)) {
      return { status: 404, body: JSON.stringify({ error: 'not found' }) };
    }
    return { status: 200, body: JSON.stringify(pages[path]) };
  };
}
