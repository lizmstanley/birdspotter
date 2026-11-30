import type { AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';

/** @returns whether the label only names the area number, as "17", "Area 17", or "Area #17" do */
function isAreaNumber(label: string, areaCode: string): boolean {
  return label.replace(/^area\s*#?\s*/i, '').toUpperCase() === areaCode.toUpperCase();
}

export function areaName(data: AreaLinkData): string {
  const { circleName, areaCode, areaLabel } = data;
  if (!areaLabel || isAreaNumber(areaLabel, areaCode)) return `${circleName}: Area ${areaCode}`;
  if (areaLabel.startsWith(areaCode)) return `${circleName}: ${areaLabel}`;
  return `${circleName}: Area ${areaCode}, ${areaLabel}`;
}
