import { useCallback, useEffect, useState } from 'react';
import type { AreaBoundaryRow, AreaOption, AssignmentRow, SavedCircle } from '../db/pgliteDb';
import { buildEveryAreaLink, hasLeaderPhone, type AreaLinkEntry } from '../services/areaLinks';

export type BuildAreaLinks = (onProgress?: (doneCount: number) => void) => Promise<AreaLinkEntry[]>;

/** The phone choice and QR code view behind every place that hands out all area links at once */
export function useAreaLinks(
  circle: SavedCircle,
  areaBoundaries: readonly AreaBoundaryRow[],
  assignments: readonly AssignmentRow[],
  areas: readonly AreaOption[]
) {
  const [isPhoneLeftOut, setIsPhoneLeftOut] = useState(true);
  const [areQrCodesShown, setAreQrCodesShown] = useState(false);
  const [made, setMade] = useState<{ build: BuildAreaLinks; entries: readonly AreaLinkEntry[] } | null>(null);
  const buildLinks = useCallback<BuildAreaLinks>(
    (onProgress) => buildEveryAreaLink(circle, areaBoundaries, assignments, areas, isPhoneLeftOut, onProgress),
    [circle, areaBoundaries, assignments, areas, isPhoneLeftOut]
  );

  useEffect(() => {
    if (!areQrCodesShown) return;
    let isCurrent = true;
    void buildLinks().then((entries) => {
      if (isCurrent) setMade({ build: buildLinks, entries });
    });
    return () => {
      isCurrent = false;
    };
  }, [areQrCodesShown, buildLinks]);

  // Links made with an older phone choice or area list are not shown; null while the current ones are being made.
  const qrCodeEntries = areQrCodesShown && made?.build === buildLinks ? made.entries : null;

  function showQrCodes(isShown: boolean) {
    setAreQrCodesShown(isShown);
    // The QR code view and the page differ in height, so the old scroll position would land mid-page, past the buttons.
    window.scrollTo(0, 0);
  }

  return {
    isPhoneLeftOut,
    setIsPhoneLeftOut,
    hasLeaderPhone: hasLeaderPhone(assignments),
    buildLinks,
    areQrCodesShown,
    qrCodeEntries,
    showQrCodes,
  };
}
