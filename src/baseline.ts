// The same pipeline as a plain script: no retries, no resume. After a crash you run it again from zero.
import { fetchChannels, fetchVideos, searchVideos, summarizeVideo, writeReport } from './activities.js';
import { DEFAULT_INPUT } from './input.js';
import { rankOutliers, renderReport, type Summary } from './shared.js';

const { queries, days, topN } = DEFAULT_INPUT;
const started = Date.now();
const ids = new Set<string>();
for (const q of queries) for (const id of await searchVideos(q, days)) ids.add(id);
const videos = await fetchVideos([...ids]);
const channels = await fetchChannels([...new Set(videos.map((v) => v.channelId))]);
const top = rankOutliers(videos, channels).slice(0, topN);
const summaries: Summary[] = [];
for (const [i, video] of top.entries()) {
  summaries.push(await summarizeVideo(video));
  console.log(`summary ${i + 1}/${top.length}`);
}
const date = new Date().toISOString().slice(0, 10);
console.log(`Report: ${await writeReport(renderReport(top, summaries, date), date)} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
