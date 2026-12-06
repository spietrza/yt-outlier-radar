# yt-outlier-radar

A Temporal (TypeScript) demo that finds YouTube videos that beat their own channel's average 5 to 10 times over, and shows what durable execution saves you when things break halfway.

The pipeline: search a niche → fetch video stats → fetch channel stats → rank outliers → ask an LLM why each top video worked → write a Markdown report.

The same pipeline ships twice: as a Temporal Workflow (`src/workflows.ts`) and as a plain script (`src/baseline.ts`). Every paid call (YouTube quota, LLM) is logged to `.demo/calls.jsonl`, and `npm run stats` compares the two.

## What it demonstrates

| Failure | Plain script | Temporal |
|---|---|---|
| YouTube `quotaExceeded` | crashes, you rerun tomorrow | a durable timer sleeps until the quota resets (midnight PT), then continues |
| Worker dies mid-run (OOM, deploy, `kill -9`) | rerun from zero, every LLM call paid again | the 5 s heartbeat timeout notices, and only the interrupted call runs again |
| Flaky API (5xx, 429) | crash | retry policy with backoff |

Result of one run on mock data (top 20, one quota hit, one crash on the 15th summary):

| mode | search calls | LLM calls | manual restarts |
|---|---|---|---|
| Temporal | 5 | 21 (20 + 1 interrupted) | 1 (the worker) |
| plain script | 9 | 35 (15 wasted) | 2 (whole pipeline) |

The gap grows with the run: crash at item 40 of 50 and the script pays for 40 calls again, Temporal for one.

## Quick start (no API keys needed)

Requires Node ≥ 24 and the [Temporal CLI](https://docs.temporal.io/cli).

```bash
brew install temporal
npm install
npm test && npm run check-types
```

Three terminals:

```bash
# 1: Temporal dev server, UI at http://localhost:8233
npm run reset && npm run server

# 2: worker with both failure switches on
CRASH_ON_SUMMARY=15 FAKE_QUOTA_EXCEEDED=1 npm run worker

# 3: start the workflow and wait for the report
npm start
```

1. The first search hits a fake `QuotaExceeded`. In the UI you see a `TimerStarted` event: the workflow waits 15 s instead of hammering the API.
2. On the 15th LLM summary the worker exits with code 137, like an OOM kill. Terminal 3 keeps waiting.
3. Run `npm run worker` again in terminal 2. The workflow resumes and repeats only the interrupted summary.
4. Compare with the plain script: `CRASH_ON_SUMMARY=15 FAKE_QUOTA_EXCEEDED=1 npm run baseline`. Run it until it finishes. It dies on the quota, then on the crash, and starts over each time.
5. `npm run stats`

Each failure switch fires once (marker files in `.demo/`). `npm run reset` re-arms them.

## Real data

Copy `.env.example` to `.env`:

- `YOUTUBE_API_KEY`: YouTube Data API v3. Without it the demo uses fictional channels from `src/mock-data.ts`.
- `CLIPROXY_BASE_URL` (including `/v1`), `CLIPROXY_API_KEY`, `CLIPROXY_MODEL`: any OpenAI-compatible `/chat/completions` endpoint (CLIProxyAPI, OpenRouter, a local server). Without it the LLM notes are mocked.

Search terms, time window and top N live in `src/input.ts`. The default niche is Polish personal finance and the Warsaw Stock Exchange.

## How it maps to Temporal

- `src/workflows.ts`: the workflow. `proxyActivities` with retry policies, a heartbeat timeout on LLM calls, and a `sleep()` until quota reset on a typed `ApplicationFailure` (`QuotaExceeded`, non-retryable, retry delay in `details`).
- `src/activities.ts`: all side effects (YouTube Data API, the LLM call, the call ledger, the crash switch).
- `src/shared.ts`: pure ranking and report rendering, shared by the workflow and the script.

## Limits

- The outlier score is views / (channel views / channel video count). It is not adjusted for video age and has no view velocity. Velocity needs periodic snapshots, which a Temporal Schedule would give.
- The LLM note uses title and description only, not the transcript.
- `search.list` has its own quota of 100 calls a day. One run uses 4.

## License

MIT
