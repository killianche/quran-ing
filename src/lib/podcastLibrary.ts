import { lectures, podcasts as series } from '../content/podcasts';
import { buildCatalog, searchText } from './podcastModel';

export const podcasts = buildCatalog(series, lectures);
export const recordings = podcasts.flatMap((p) =>
  p.lessons.map((l, index) => ({ p, l, index, text: searchText(p, l) })),
);
