import type { Theme } from '../hooks/useTheme';
import type { TabId } from '../components/TabBar';

export type Textile = 'carpet' | 'suzani';

export function textileTheme(theme: Theme): Textile | undefined {
  return theme === 'carpet' || theme === 'suzani' ? theme : undefined;
}

// Common paths for the web bar and iOS template images.
export const textileIcons = {
  carpet: {
    weight: 1.65, join: 'miter',
    paths: {
      quran: 'M2 4H7V6H11V20H7V18H2ZM22 4H17V6H13V20H17V18H22Z',
      azkar: 'M15 2H8V4H5V7H3V17H6V20H9V22H17V20H20V17H22V14H16V12H13V6H15Z',
      player: 'M3 2H8V5H12V7H16V10H21V14H16V17H12V19H8V22H3Z',
      feed: 'M3 10V14M7 6V18M12 3V21M17 7V17M21 10V14',
      podcasts: 'M8 4H10V2H14V4H16V13H14V15H10V13H8ZM3 11V16H6V18H18V16H21V11M12 18V22',
      questions: 'M2 5H5V3H19V5H22V15H19V18H10V20H7V22H5V18H2Z',
      afisha: 'M3 5H21V21H3ZM7 2V8M17 2V8M3 10H21M7 14H10V17H7Z',
    },
  },
  suzani: {
    weight: 1.55, join: 'round',
    paths: {
      quran: 'M12 7Q9 3 2 4V17Q9 17 12 20Q15 17 22 17V4Q15 3 12 7V20M5 8Q9 8 9 13M19 8Q15 8 15 13',
      azkar: 'M14 2C2 4 1 18 10 21C16 23 20 18 21 13Q16 17 12 13Q8 8 14 2M6 15Q11 14 11 19',
      player: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M10 8Q14 9 16 12L10 16Z',
      feed: 'M3 10V14M7 6V18M12 3V21M17 7V17M21 10V14',
      podcasts: 'M8 10V6Q9 1 12 2Q16 2 16 7V11Q12 19 8 10ZM4 12Q8 23 20 12M12 17V22M8 22H16',
      questions: 'M4 14C-3 5 16-2 21 8Q24 19 11 17L4 21L6 16M7 11Q10 6 17 10',
      afisha: 'M3 9Q12 6 21 9M7 2V6M17 2V6M3 6Q12 3 21 6V19Q12 23 3 19ZM12 18Q6 14 12 11Q18 14 12 18Z',
    },
  },
} as const satisfies Record<Textile, {
  weight: number;
  join: 'round' | 'miter';
  paths: Record<TabId, string>;
}>;
