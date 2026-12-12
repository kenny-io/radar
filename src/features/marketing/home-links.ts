import { FEATURE_LINKS } from './marketing-links';

function feature(path: typeof FEATURE_LINKS[number]['href']) {
  return FEATURE_LINKS.find(item => item.href === path)!;
}

export const FEATURE_GROUPS = [
  { id: 'check', name: 'Check', features: [feature('/features/ai-visibility'), feature('/features/performance')] },
  { id: 'join', name: 'Join', features: [feature('/features/daily-brief'), feature('/features/social-marketing')] },
  { id: 'publish', name: 'Publish', features: [feature('/features/organic-search'), feature('/features/backlinks')] },
] as const;

export const HOME_FEATURES = FEATURE_GROUPS.flatMap(group => [...group.features]);
