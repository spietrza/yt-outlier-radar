// Fictional channels and videos, so the crash/resume demo runs without a YouTube API key.
import type { Channel, Video } from './shared.js';

const CHANNELS: (Channel & { title: string })[] = [
  { id: 'UC_portfel', title: 'Portfel Spokojnego Inwestora', views: 4_200_000, videoCount: 210 },
  { id: 'UC_gieldowy', title: 'Giełdowy Poranek', views: 9_800_000, videoCount: 640 },
  { id: 'UC_dywidenda', title: 'Dywidendowy Dziennik', views: 1_100_000, videoCount: 95 },
  { id: 'UC_etf', title: 'ETF bez ściemy', views: 2_600_000, videoCount: 120 },
  { id: 'UC_wyniki', title: 'Wyniki w 10 minut', views: 650_000, videoCount: 180 },
];

const TITLES = [
  'Dywidendy 2027: 5 spółek z GPW, które płacą najwięcej',
  'Wyniki CD Projekt: co zarząd przemilczał na konferencji',
  'ETF na S&P 500 w IKE: pułapka, o której nikt nie mówi',
  'mWIG40 vs WIG20: gdzie naprawdę był zysk w 2026',
  'Obligacje skarbowe czy lokata: liczę na prawdziwych kwotach',
  'PKO BP po wynikach: 3 liczby, które zmieniają wszystko',
  'Jak czytać raport ESPI w 5 minut',
  'Allegro: dlaczego kurs spadł mimo dobrych wyników',
  'IKZE w grudniu: ostatni dzwonek, ile oddaje państwo',
  'Dino Polska: zarząd obiecywał 300 sklepów, sprawdzamy',
  'sWIG80: ukryte perełki czy pułapki płynności',
  'KGHM a ceny miedzi: co pokazał ostatni kwartał',
  'Orlen po fuzji: ile naprawdę zarabia na rafinerii',
  'Pierwsze 10 tys. zł na giełdzie: plan krok po kroku',
  'LPP i Sinsay: wzrost czy przegrzanie',
  'Obligacje indeksowane inflacją: kiedy przestają się opłacać',
  'Akcje banków przed obniżką stóp: co mówią wyniki',
  'Text: wyniki kwartalne bez lukru',
  'Dywidendowe pułapki: 4 spółki, które obcięły wypłatę',
  'XTB vs mBank vs Bossa: prowizje policzone na serio',
];

const ALL: Video[] = TITLES.map((title, i) => {
  const ch = CHANNELS[i % CHANNELS.length]!;
  const avg = ch.views / ch.videoCount;
  // Deterministic spread: some videos land far above their channel's average, most near it.
  const multiplier = [0.6, 1.1, 7.4, 0.9, 2.3, 12.8, 1.4, 0.8, 4.1, 9.6, 1.0, 3.2, 5.5, 0.7, 2.8, 1.6, 6.2, 0.5, 3.7, 1.9][i]!;
  return {
    id: `mock${String(i).padStart(3, '0')}`,
    title,
    description: `Materiał o: ${title}.`,
    channelId: ch.id,
    channelTitle: ch.title,
    publishedAt: '2026-11-28T10:00:00Z',
    views: Math.round(avg * multiplier),
  };
});

// shortcut: every query returns the whole fixture set; dedup happens in the pipeline anyway.
export const mockSearch = (_query: string): string[] => ALL.map((v) => v.id);

export const mockVideos = (ids: string[]): Video[] => ALL.filter((v) => ids.includes(v.id));
export const mockChannels = (ids: string[]): Channel[] => CHANNELS.filter((c) => ids.includes(c.id)).map(({ id, views, videoCount }) => ({ id, views, videoCount }));
