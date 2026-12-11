// Run from the project folder:  node --test   (or: npm test)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createMockApi } from '../src/mock-api.js';
import { ExportError, fetchAllItems, selectOpenRequests, toCsv } from '../src/open-requests.js';

const SCRIPT = fileURLToPath(new URL('../export-open-requests.js', import.meta.url));

/** A fresh temporary folder that is deleted after the test. */
function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'open-requests-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Runs the real command line inside `dir`, the same way a reviewer would. */
function runScript(dir, ...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 10_000,
  });
}

const item = (id, title, status = 'open') => ({ id, title, status });

describe('required checks (run the real script)', () => {
  test('check 1: writes the expected open_requests.csv', (t) => {
    const dir = tempDir(t);
    const csvPath = join(dir, 'open_requests.csv');

    const result = runScript(dir);

    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(csvPath), 'open_requests.csv was not written');
    // R2 is closed, R1 keeps its first open title, and the comma in R3's title is quoted.
    assert.equal(
      readFileSync(csvPath, 'utf8'),
      'id,title\nR1,Check meter\nR3,"Review pump, then log"\n',
    );
  });

  test('check 2: page 2 returns HTTP 503, so the script exits nonzero and leaves the existing CSV untouched', (t) => {
    const dir = tempDir(t);
    const csvPath = join(dir, 'open_requests.csv');
    const existing = "id,title\nOLD,yesterday's export\n";
    writeFileSync(csvPath, existing);

    const result = runScript(dir, '--simulate-503');

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /\/requests\?page=2/);
    assert.match(result.stderr, /\b503\b/);
    assert.doesNotMatch(result.stderr, /^\s+at /m, 'the error should be reported, not crash with a stack trace');
    assert.equal(readFileSync(csvPath, 'utf8'), existing);
  });
});

describe('selecting open requests', () => {
  test('keeps only records whose status is exactly "open"', () => {
    const items = [
      item('A', 'capitalised', 'Open'),
      item('B', 'upper case', 'OPEN'),
      item('C', 'padded', ' open '),
      item('D', 'reopened', 'reopened'),
      item('E', 'exact', 'open'),
    ];
    assert.deepEqual(selectOpenRequests(items), [{ id: 'E', title: 'exact' }]);
  });

  test('keeps the first open occurrence of each id, in first-seen order', () => {
    const items = [item('B', 'first B'), item('A', 'first A'), item('B', 'second B')];
    assert.deepEqual(selectOpenRequests(items), [
      { id: 'B', title: 'first B' },
      { id: 'A', title: 'first A' },
    ]);
  });

  test('a closed occurrence does not hide a later open one', () => {
    const items = [item('R5', 'old title', 'closed'), item('R5', 'reopened title')];
    assert.deepEqual(selectOpenRequests(items), [{ id: 'R5', title: 'reopened title' }]);
  });
});

describe('fetching pages', () => {
  test('follows next until it is null', async () => {
    const pages = {
      '/requests': { items: [item('A', 'a')], next: '/requests?cursor=x7' },
      '/requests?cursor=x7': { items: [item('B', 'b', 'closed')], next: '/requests?cursor=y2' },
      '/requests?cursor=y2': { items: [item('C', 'c')], next: null },
    };
    const items = await fetchAllItems(createMockApi({ pages }));
    assert.deepEqual(items.map(({ id }) => id), ['A', 'B', 'C']);
  });

  test('any non-200 status, even on the first page, is an error naming the path and status', async () => {
    for (const status of [204, 404, 500]) {
      const get = createMockApi({ failures: { '/requests': status } });
      await assert.rejects(fetchAllItems(get), (error) => {
        assert.ok(error instanceof ExportError, `HTTP ${status} should raise an ExportError`);
        assert.match(error.message, /\/requests/);
        assert.match(error.message, new RegExp(`\\b${status}\\b`));
        return true;
      });
    }
  });

  test('a next link back to a page already fetched is an error, not an endless loop', async () => {
    const mockGet = createMockApi({
      pages: {
        '/requests': { items: [], next: '/requests?page=2' },
        '/requests?page=2': { items: [], next: '/requests' },
      },
    });
    const calls = [];
    const get = (path) => {
      calls.push(path);
      // Stops a regression from hanging the test run.
      if (calls.length > 10) throw new Error('pagination loop was not detected');
      return mockGet(path);
    };

    await assert.rejects(fetchAllItems(get), ExportError);
    assert.deepEqual(calls, ['/requests', '/requests?page=2']);
  });
});

describe('CSV output', () => {
  test('quotes fields that contain a comma, a double quote or a line break', () => {
    const rows = [
      { id: 'R1', title: 'plain' },
      { id: 'R2', title: 'a, b' },
      { id: 'R3', title: 'say "hi"' },
      { id: 'R4', title: 'two\nlines' },
    ];
    assert.equal(
      toCsv(rows),
      'id,title\nR1,plain\nR2,"a, b"\nR3,"say ""hi"""\nR4,"two\nlines"\n',
    );
  });
});
