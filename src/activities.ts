// Side effects live here: YouTube Data API, CLIProxy LLM, the call ledger and the demo crash switch.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { Context } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import type { Channel, Outlier, Summary, Video } from './shared.js';
import { mockChannels, mockSearch, mockVideos } from './mock-data.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = process.env;
const DEMO_DIR = '.demo';
const YT = 'https://www.googleapis.com/youtube/v3';
const mock = !env.YOUTUBE_API_KEY;

/** Every paid call is logged, so `npm run stats` can compare Temporal vs baseline. */
function ledger(kind: 'search' | 'videos' | 'channels' | 'llm'): void {
  mkdirSync(DEMO_DIR, { recursive: true });
  appendFileSync(`${DEMO_DIR}/calls.jsonl`, JSON.stringify({ mode: env.RADAR_MODE ?? 'unknown', kind, ts: Date.now() }) + '\n');
}

/** Fires once per marker, so a restarted process does not crash again. */
function once(marker: string): boolean {
  const path = `${DEMO_DIR}/${env.RADAR_MODE}-${marker}.marker`;
  if (existsSync(path)) return false;
  mkdirSync(DEMO_DIR, { recursive: true });
  writeFileSync(path, '');
  return true;
}

async function yt<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${YT}/${path}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY ?? '' })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (res.ok) return (await res.json()) as T;
  const body = await res.text();
  if (res.status === 403 && body.includes('quotaExceeded')) throw quotaExceeded(msUntilPacificMidnight());
  // 5xx/429 stay retryable: Temporal's retry policy handles them.
  throw new Error(`YouTube ${path} HTTP ${res.status}: ${body.slice(0, 200)}`);
}

function quotaExceeded(retryAfterMs: number): ApplicationFailure {
  return ApplicationFailure.create({
    type: 'QuotaExceeded',
    message: `YouTube quota exceeded, resets in ${Math.round(retryAfterMs / 60_000)} min`,
    nonRetryable: true, // the workflow decides: it sleeps until reset instead of hammering the API
    details: [retryAfterMs],
  });
}

/** YouTube quotas reset at midnight Pacific Time. */
function msUntilPacificMidnight(now = new Date()): number {
  const pt = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const midnight = new Date(pt);
  midnight.setHours(24, 0, 0, 0);
  return midnight.getTime() - pt.getTime() + 60_000;
}

const chunks = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function searchVideos(query: string, days: number): Promise<string[]> {
  ledger('search');
  if (mock) {
    await delay(400);
    if (env.FAKE_QUOTA_EXCEEDED === '1' && once('quota')) throw quotaExceeded(Number(env.FAKE_QUOTA_WAIT_MS ?? 15_000));
    return mockSearch(query);
  }
  const publishedAfter = new Date(Date.now() - days * 86_400_000).toISOString();
  const data = await yt<{ items: { id: { videoId: string } }[] }>('search', {
    part: 'id', type: 'video', q: query, regionCode: 'PL', relevanceLanguage: 'pl',
    order: 'viewCount', publishedAfter, maxResults: '25',
  });
  return data.items.map((i) => i.id.videoId);
}

export async function fetchVideos(ids: string[]): Promise<Video[]> {
  if (mock) {
    ledger('videos');
    await delay(300);
    return mockVideos(ids);
  }
  const out: Video[] = [];
  for (const part of chunks(ids, 50)) {
    ledger('videos');
    const data = await yt<{ items: { id: string; snippet: { title: string; description: string; channelId: string; channelTitle: string; publishedAt: string }; statistics: { viewCount?: string } }[] }>(
      'videos', { part: 'snippet,statistics', id: part.join(',') },
    );
    out.push(...data.items.map((i) => ({ id: i.id, ...i.snippet, description: i.snippet.description.slice(0, 500), views: Number(i.statistics.viewCount ?? 0) })));
  }
  return out;
}

export async function fetchChannels(ids: string[]): Promise<Channel[]> {
  if (mock) {
    ledger('channels');
    await delay(300);
    return mockChannels(ids);
  }
  const out: Channel[] = [];
  for (const part of chunks(ids, 50)) {
    ledger('channels');
    const data = await yt<{ items: { id: string; statistics: { viewCount?: string; videoCount?: string } }[] }>(
      'channels', { part: 'statistics', id: part.join(',') },
    );
    out.push(...data.items.map((i) => ({ id: i.id, views: Number(i.statistics.viewCount ?? 0), videoCount: Number(i.statistics.videoCount ?? 0) })));
  }
  return out;
}

let summaryCount = 0;

export async function summarizeVideo(video: Outlier): Promise<Summary> {
  // Heartbeats let Temporal notice a dead worker in seconds instead of waiting out the whole LLM timeout.
  const beat = env.RADAR_MODE === 'temporal' ? setInterval(() => Context.current().heartbeat(), 1000) : undefined;
  try {
    return await summarize(video);
  } finally {
    clearInterval(beat);
  }
}

async function summarize(video: Outlier): Promise<Summary> {
  ledger('llm');
  summaryCount += 1;
  // Demo switch: the process dies mid-run, like an OOM kill. Temporal retries this one call on the next worker.
  if (summaryCount === Number(env.CRASH_ON_SUMMARY) && once('crash')) {
    console.error(`💥 CRASH_ON_SUMMARY=${summaryCount}: process exits`);
    process.exit(137);
  }
  if (!env.CLIPROXY_BASE_URL) {
    await delay(1500); // stands in for LLM latency so the timeline is visible in the UI
    return { videoId: video.id, note: `(mock) ${video.score.toFixed(1)}× średniej kanału, temat: ${video.title.split(':')[0]}` };
  }
  const res = await fetch(`${env.CLIPROXY_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.CLIPROXY_API_KEY ?? ''}` },
    body: JSON.stringify({
      model: env.CLIPROXY_MODEL ?? 'claude-haiku-5-5',
      messages: [
        { role: 'system', content: 'Jesteś analitykiem YouTube w niszy finansów PL. Odpowiadasz jednym zdaniem po polsku, bez wstępu.' },
        { role: 'user', content: `Film ma ${video.score.toFixed(1)}× więcej wyświetleń niż średnia kanału "${video.channelTitle}". Tytuł: "${video.title}". Opis: "${video.description}". Dlaczego ten temat/tytuł zadziałał i jaki wzorzec można powtórzyć?` },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`CLIProxy HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return { videoId: video.id, note: (data.choices?.[0]?.message?.content ?? '').trim().replaceAll('\n', ' ') };
}

export async function writeReport(markdown: string, date: string): Promise<string> {
  mkdirSync('reports', { recursive: true });
  const path = `reports/radar-${date}.md`;
  writeFileSync(path, markdown);
  return path;
}
