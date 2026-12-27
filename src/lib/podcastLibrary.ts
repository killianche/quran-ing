import { lectures, podcasts as series } from '../content/podcasts';
import { makeSingle, searchText } from './podcastModel';

export const podcasts = [...series, ...lectures.map(makeSingle)];
export const recordings = podcasts.flatMap((p) =>
  p.lessons.map((l, index) => ({ p, l, index, text: searchText(p, l) })),
);
