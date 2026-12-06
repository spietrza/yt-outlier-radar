// Pure types and logic shared by the workflow, activities and baseline (must stay deterministic: workflow-safe).

export const TASK_QUEUE = 'yt-outlier-radar';

export interface RadarInput {
  queries: string[];
  /** Only videos published in the last N days. */
  days: number;
  topN: number;
}

export interface Video {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  views: number;
}

export interface Channel {
  id: string;
  views: number;
  videoCount: number;
}

export interface Outlier extends Video {
  channelAvgViews: number;
  /** views / channel average views per video. 5 = five times the channel's usual. */
  score: number;
}

export interface Summary {
  videoId: string;
  note: string;
}

/** Ranks videos by how far they beat their own channel's average; drops channels with no data. */
export function rankOutliers(videos: Video[], channels: Channel[]): Outlier[] {
  const byId = new Map(channels.map((c) => [c.id, c]));
  return videos
    .flatMap((v): Outlier[] => {
      const ch = byId.get(v.channelId);
      if (!ch || ch.videoCount === 0 || ch.views === 0) return [];
      const channelAvgViews = ch.views / ch.videoCount;
      return [{ ...v, channelAvgViews, score: v.views / channelAvgViews }];
    })
    .sort((a, b) => b.score - a.score);
}

export function renderReport(outliers: Outlier[], summaries: Summary[], date: string): string {
  const notes = new Map(summaries.map((s) => [s.videoId, s.note]));
  const rows = outliers.map(
    (o, i) =>
      `| ${i + 1} | ${o.score.toFixed(1)}× | [${o.title.replaceAll('|', '/')}](https://youtu.be/${o.id}) | ${o.channelTitle} | ${o.views.toLocaleString('pl-PL')} | ${notes.get(o.id) ?? '-'} |`,
  );
  return [
    `# Radar outlierów YouTube: finanse PL (${date})`,
    '',
    '| # | Outlier | Film | Kanał | Wyświetlenia | Dlaczego działa |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}
