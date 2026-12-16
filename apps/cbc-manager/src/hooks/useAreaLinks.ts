import { useCallback, useMemo, useState } from 'react';
import type { AreaBoundaryRow, AreaOption, AssignmentRow, SavedCircle } from '../db/pgliteDb';
import { buildEveryAreaLink, hasLeaderPhone } from '../services/areaLinks';

/** The phone choice and print sheet behind every place that hands out all area links at once */
export function useAreaLinks(
  circle: SavedCircle,
  areaBoundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  areas: readonly AreaOption[]
) {
  const [isPhoneLeftOut, setIsPhoneLeftOut] = useState(true);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const buildLinks = useCallback(
    () => buildEveryAreaLink(circle, areaBoundaries, assignments, areas, isPhoneLeftOut),
    [circle, areaBoundaries, assignments, areas, isPhoneLeftOut]
  );
  const sheetEntries = useMemo(() => (isSheetOpen ? buildLinks() : []), [isSheetOpen, buildLinks]);

  function showSheet(isOpen: boolean) {
    setIsSheetOpen(isOpen);
    // The sheet and the page differ in height, so the old scroll position would land mid-page, past the buttons.
    window.scrollTo(0, 0);
  }

  return {
    isPhoneLeftOut,
    setIsPhoneLeftOut,
    hasLeaderPhone: hasLeaderPhone(assignments),
    buildLinks,
    isSheetOpen,
    sheetEntries,
    showSheet,
  };
}
