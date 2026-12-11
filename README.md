# Open requests export

A small Node.js script that reads the paginated mock `GET /requests` API and writes the open service requests to `open_requests.csv`, with the columns `id,title`.

Needs Node.js 22 or newer (tested on 22 and 24). It has no dependencies, so there is nothing to install.

## Run the script

From the project folder:

```bash
node export-open-requests.js
```

It prints `Wrote 2 open requests to open_requests.csv` and writes:

```text
id,title
R1,Check meter
R3,"Review pump, then log"
```

Add `--simulate-503` to make the mock API return HTTP 503 for `/requests?page=2`.

## Run the checks

```bash
node --test
```

`npm test` runs the same thing. Expected result: `tests 9`, `pass 9`, `fail 0`.

The two checks the brief asks for run the real script in a temporary folder:

- **check 1: writes the expected open_requests.csv.** Exit code 0 and exactly the CSV above.
- **check 2: page 2 returns HTTP 503.** With an older CSV already in place, the script exits nonzero, names `/requests?page=2` and `503` in the error, and the older CSV is unchanged.

The other seven tests each cover one rule: the exact `open` match, the first open occurrence winning, first-seen order, a closed duplicate not blocking a later open one, following `next`, any non-200 status, a `next` loop, and CSV quoting.

### The same checks by hand

**Check 1: expected CSV**

```bash
node export-open-requests.js
cat open_requests.csv
```

Expected output:

```text
Wrote 2 open requests to open_requests.csv
id,title
R1,Check meter
R3,"Review pump, then log"
```

**Check 2: page 2 returns HTTP 503.** Run check 1 first so a CSV exists, then:

```bash
cp open_requests.csv before.csv
node export-open-requests.js --simulate-503; echo "exit code: $?"
cmp before.csv open_requests.csv && echo "CSV unchanged"
rm before.csv
```

Expected output:

```text
Error: GET /requests?page=2 returned HTTP 503 (open_requests.csv not written)
exit code: 1
CSV unchanged
```

## How it works

- `src/mock-api.js` is the mock endpoint. `get(path)` resolves to `{ status, body }` for the two pages in the brief, and to a 404 for any other path.
- `src/open-requests.js` starts at `/requests` and follows `next` until it is `null`. It loads every page before it writes anything, so a failed page leaves an existing CSV as it was.
- A record counts only when `status` is exactly `"open"`, so `"Open"` doesn't. Each id keeps its first open occurrence, in the order first seen, which is why R1 keeps "Check meter".
- A field with a comma, double quote or line break is wrapped in quotes, with inner quotes doubled. That is why R3's title is quoted.
- If `next` points back to a page already fetched, the script stops with an error instead of looping forever.
- `export-open-requests.js` is the command line. It prints the result, or prints the error and exits with code 1.

## AI assistance

I used Claude Code (Claude Opus 5.5) in the Claude desktop app to read the brief, write the tests first and then the script. One prompt I used: "check and assess the pdf file, list all the deliverables and proceed with the implementation". Claude started in Python, and I changed it to JavaScript. I verified Claude's claim that a 503 on page 2 leaves an existing CSV untouched by running the check 2 steps above: the exit code was 1 and `cmp` reported the file unchanged.

## Next steps

- Swap the mock for a real HTTP call that returns the same `{ status, body }`.
- Retry a 503 a few times with backoff before failing, since it is often temporary.
- Write to a temporary file and rename it into place, so a crash mid-write can't leave a half-written CSV.
- If the operations team opens the CSV in Excel, escape titles that start with `=`, `+`, `-` or `@` to block formula injection.
