import type { Party } from '../db/pgliteDb';
import { describeError } from '../services/describeError';
import type { ParsedAreaBoundary } from '../services/kmlParser';
import { companionsToAdd, companionsToReassign, type CompanionOffer } from '../services/seasonDetails';
import { failuresToError, type ActionContext } from './actionContext';

export function useAreaActions(
  { db, activeCircle, reload, flash, setError, confirm }: ActionContext,
  boundaryCount: number
) {
  const attempt = failuresToError(setError);

  async function reassign(participationId: number, fromArea: string | null, toArea: string) {
    await attempt(async () => {
      await db.reassignArea(participationId, fromArea, toArea || null);
      await reload();
      flash('Area assignment updated.');
      if (!toArea || !activeCircle) return;
      const rows = await db.getAssignments(activeCircle.code);
      offerCompanions(toArea, companionsToReassign(rows, participationId, fromArea, toArea));
    });
  }

  async function addArea(participationId: number, areaCode: string) {
    await attempt(async () => {
      await db.addArea(participationId, areaCode);
      await reload();
      flash(`Added area ${areaCode}.`);
      if (!activeCircle) return;
      const rows = await db.getAssignments(activeCircle.code);
      offerCompanions(areaCode, companionsToAdd(rows, participationId, areaCode));
    });
  }

  /** Asks first, never moves companions on its own: one may already be placed where the compiler wants them. */
  function offerCompanions(toArea: string, offer: CompanionOffer) {
    if (offer.changes.length === 0) return;
    const names = offer.changes.map((change) => change.full_name).join(', ');
    confirm({
      title: `Also assign ${names} to ${toArea}?`,
      message: 'They are linked as counting together this season.',
      details: [
        ...offer.changes.map((change) =>
          change.from_area ? `${change.full_name}: ${change.from_area} to ${toArea}` : `${change.full_name}: add ${toArea}`
        ),
        ...offer.staying.map((companion) => `${companion.full_name} stays in ${companion.areas.join(', ')}`),
      ],
      confirmLabel: 'Assign Companions',
      cancelLabel: 'Not Now',
      confirmKind: 'routine',
      onConfirm: () =>
        attempt(async () => {
          // In order, so a stale change stops the ones after it. The reload shows the ones that saved.
          try {
            for (const change of offer.changes) {
              await db.reassignArea(change.participation_id, change.from_area, toArea);
            }
          } finally {
            await reload();
          }
          flash(`Assigned ${names} to ${toArea}.`);
        }),
    });
  }

  async function setAreaLeader(participationId: number, areaCode: string, isLeader: boolean) {
    await attempt(async () => {
      await db.setAreaLeader(participationId, areaCode, isLeader);
      await reload();
      flash(isLeader ? `Marked leader of area ${areaCode}.` : `No longer leader of area ${areaCode}.`);
    });
  }

  async function changeCenter(lat: number, lng: number) {
    if (!activeCircle) return;
    await attempt(async () => {
      await db.updateActiveCircleCenter(activeCircle.code, lat, lng);
      await reload();
      flash(`Saved ${activeCircle.code} center: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    });
  }

  async function importBoundaries(boundaries: ParsedAreaBoundary[]) {
    if (!activeCircle) return { saved: 0 };
    const res = await db.upsertCircleBoundaries(activeCircle.code, boundaries);
    await reload();
    flash(`Saved ${res.saved} KML/KMZ area boundaries for ${activeCircle.code}.`);
    return res;
  }

  async function clearBoundaries() {
    if (!activeCircle) return;
    const code = activeCircle.code;
    confirm({
      title: `Clear Map Boundaries for ${code}?`,
      message: `This will remove all ${boundaryCount} imported KML / KMZ polygons from ${code}'s map. Your participant roster and assignments will be kept.`,
      confirmLabel: 'Clear Map Boundaries',
      showBackupPrompt: true,
      onConfirm: () =>
        attempt(async () => {
          await db.clearCircleBoundaries(code);
          await reload();
          flash(`Cleared imported area boundaries for ${code}.`);
        }),
    });
  }

  async function toggleResultsReceived(areaCode: string, received: boolean) {
    if (!activeCircle) return;
    await attempt(async () => {
      await db.setAreaResultsReceived(activeCircle.code, areaCode, received);
      await reload();
      flash(
        received
          ? `Marked Area ${areaCode} results as received.`
          : `Marked Area ${areaCode} as awaiting results.`
      );
    });
  }

  async function toggleAreaCounted(areaCode: string, isCounted: boolean) {
    if (!activeCircle) return;
    await attempt(async () => {
      await db.setAreaCounted(activeCircle.code, areaCode, isCounted);
      await reload();
      flash(
        isCounted
          ? `Restored "${areaCode}" to counted areas.`
          : `Marked "${areaCode}" as Not Counted (kept on map in gray).`
      );
    });
  }

  async function saveCounterNote(areaCode: string, note: string) {
    if (!activeCircle) return;
    await attempt(async () => {
      await db.setAreaCounterNote(activeCircle.code, areaCode, note);
      await reload();
      flash(note.trim() ? `Saved the note for "${areaCode}".` : `Cleared the note for "${areaCode}".`);
    });
  }

  /** @returns whether the party was saved */
  async function saveParty(party: Party): Promise<boolean> {
    if (!activeCircle) return false;
    try {
      await db.saveParty(activeCircle.code, party);
    } catch (err) {
      setError(describeError(err));
      return false;
    }
    await reload();
    flash(`Saved the party in "${party.area_code}".`);
    return true;
  }

  /** @returns whether the party was saved */
  async function savePastedParty(season: number, party: Party): Promise<boolean> {
    if (!activeCircle) return false;
    try {
      await db.savePartyInSeason(activeCircle.code, season, party);
    } catch (err) {
      setError(describeError(err));
      return false;
    }
    await reload();
    flash(`Saved the party in "${party.area_code}" for the ${season} season.`);
    return true;
  }

  function removeParty(party: Party) {
    if (!activeCircle) return;
    const code = activeCircle.code;
    confirm({
      title: `Remove this party from "${party.area_code}"?`,
      message: `Its hours, miles, and participants leave the area's effort for this season.`,
      confirmLabel: 'Remove Party',
      onConfirm: () =>
        attempt(async () => {
          await db.deleteParty(code, party.party_id);
          await reload();
          flash(`Removed the party from "${party.area_code}".`);
        }),
    });
  }

  function deleteArea(areaCode: string) {
    if (!activeCircle) return;
    const code = activeCircle.code;
    confirm({
      title: `Remove "${areaCode}" from ${code}?`,
      message: `This removes "${areaCode}" from ${code}'s area list and unassigns any counters currently assigned to it. Its parties are removed from every season. Any KML map outline will remain on the map.`,
      confirmLabel: `Remove ${areaCode}`,
      onConfirm: () =>
        attempt(async () => {
          await db.deleteArea(code, areaCode);
          await reload();
          flash(`Removed "${areaCode}" from ${code} areas.`);
        }),
    });
  }

  return {
    reassign,
    addArea,
    setAreaLeader,
    changeCenter,
    importBoundaries,
    clearBoundaries,
    toggleResultsReceived,
    toggleAreaCounted,
    saveCounterNote,
    saveParty,
    savePastedParty,
    removeParty,
    deleteArea,
  };
}
