import type { CircleLeaders } from '@birdspotter/birding-core/useCircleLeaders.ts';

/** @returns the circle's leaders as one line, or what stands in their place */
export function circleLeadersText(leaders: CircleLeaders): string {
  if (leaders.status === 'loading') return 'Loading…';
  if (leaders.status === 'failed') return 'Could not load from Audubon';
  if (leaders.leaders.length === 0) return 'None listed';
  return leaders.leaders.map((leader) => (leader.email ? `${leader.name} (${leader.email})` : leader.name)).join(', ');
}
