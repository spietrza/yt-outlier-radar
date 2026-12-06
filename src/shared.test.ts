import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankOutliers, type Channel, type Video } from './shared.js';

const video = (id: string, channelId: string, views: number): Video => ({
  id, channelId, views, title: id, description: '', channelTitle: channelId, publishedAt: '2026-12-01T00:00:00Z',
});

test('ranks by views relative to the channel average, not raw views', () => {
  const channels: Channel[] = [
    { id: 'big', views: 1_000_000, videoCount: 10 }, // avg 100k
    { id: 'small', views: 10_000, videoCount: 10 }, // avg 1k
  ];
  const ranked = rankOutliers([video('a', 'big', 200_000), video('b', 'small', 8_000)], channels);
  assert.deepEqual(ranked.map((o) => [o.id, o.score]), [['b', 8], ['a', 2]]);
});

test('drops videos whose channel is missing or has no videos', () => {
  const ranked = rankOutliers([video('a', 'gone', 5), video('b', 'empty', 5)], [{ id: 'empty', views: 0, videoCount: 0 }]);
  assert.equal(ranked.length, 0);
});
