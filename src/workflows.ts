import { ActivityFailure, ApplicationFailure, log, proxyActivities, sleep } from '@temporalio/workflow';
import type * as activities from './activities.js';
import { rankOutliers, renderReport, type RadarInput, type Summary } from './shared.js';

const yt = proxyActivities<typeof activities>({
  startToCloseTimeout: '1 minute',
  retry: { initialInterval: '2s', backoffCoefficient: 2, maximumAttempts: 5 },
});

const llm = proxyActivities<typeof activities>({
  startToCloseTimeout: '2 minutes',
  heartbeatTimeout: '5s',
  retry: { initialInterval: '2s', backoffCoefficient: 2, maximumAttempts: 5 },
});

/** On "quota exceeded" the workflow sleeps until the quota resets (a durable timer), then tries again. */
async function searchWithQuotaWait(query: string, days: number): Promise<string[]> {
  for (;;) {
    try {
      return await yt.searchVideos(query, days);
    } catch (err) {
      const cause = err instanceof ActivityFailure ? err.cause : undefined;
      if (!(cause instanceof ApplicationFailure && cause.type === 'QuotaExceeded')) throw err;
      const waitMs = Number(cause.details?.[0] ?? 3_600_000);
      log.warn('YouTube quota exceeded, sleeping until reset', { query, waitMs });
      await sleep(waitMs);
    }
  }
}

export async function outlierRadar(input: RadarInput): Promise<string> {
  const ids = new Set<string>();
  for (const q of input.queries) for (const id of await searchWithQuotaWait(q, input.days)) ids.add(id);

  const videos = await yt.fetchVideos([...ids]);
  const channels = await yt.fetchChannels([...new Set(videos.map((v) => v.channelId))]);
  const top = rankOutliers(videos, channels).slice(0, input.topN);

  // Sequential on purpose: the demo shows "N of M done, crash, resume at N+1" in the UI.
  const summaries: Summary[] = [];
  for (const video of top) summaries.push(await llm.summarizeVideo(video));

  // Workflow time is deterministic in Temporal, so new Date() is safe here.
  const date = new Date().toISOString().slice(0, 10);
  return yt.writeReport(renderReport(top, summaries, date), date);
}
