import { useMemo, useState } from 'react';
import type { AreaOption, SavedCircle } from '../db/pgliteDb';
import type { useAreaActions } from '../hooks/useAreaActions';
import { useAreaLinks } from '../hooks/useAreaLinks';
import type { ActiveCircleData } from '../hooks/useCircleData';
import type { useCircleActions } from '../hooks/useCircleActions';
import type { useRosterActions } from '../hooks/useRosterActions';
import { buildAreaLinkData } from '../services/areaShare';
import { countDateInSeason } from '../services/countDay';
import { countCountersByArea } from '../services/rosterSummary';
import { AREA_RETURN_LABELS, type AreaReturnTab, type SelectedArea, type Tab } from '../tabs';
import { AllAreasPage } from './AllAreasPage';
import { AreaLinksDialog } from './AreaLinksDialog';
import { AreaQrCodes } from './AreaQrCodes';
import { AreaDetailPage } from './AreaDetailPage';
import { AssignmentsTab } from './AssignmentsTab';
import { AwaitingResultsPage } from './AwaitingResultsPage';
import { CircleMap } from './CircleMap';
import { OpenAreasTab } from './OpenAreasTab';
import { OutreachTab } from './OutreachTab';
import { PastePartyCard } from './PastePartyCard';
import { ScoutMap } from './ScoutMap';
import { SpreadsheetImporter } from './SpreadsheetImporter';

interface Props {
  tab: Tab;
  circle: SavedCircle;
  data: ActiveCircleData;
  countedAreas: AreaOption[];
  notCountedAreas: AreaOption[];
  areResultsDue: boolean;
  selectedArea: SelectedArea | null;
  ebirdApiKey: string;
  areaActions: ReturnType<typeof useAreaActions>;
  circleActions: ReturnType<typeof useCircleActions>;
  rosterActions: ReturnType<typeof useRosterActions>;
  onOpenPerson: (personId: number) => void;
  onCopyBcc: (emails: string[], label: string) => void;
  onShareLink: (title: string, url: string) => void;
  onCopyLink: (url: string) => void;
  onOpenArea: (code: string, label: string | null | undefined, from: AreaReturnTab) => void;
  onSelectTab: (tab: Tab) => void;
}

export function TabContent(props: Props) {
  const { tab, circle, data, countedAreas, notCountedAreas, areResultsDue, areaActions, onOpenPerson, onCopyBcc } =
    props;
  const { assignments } = data;

  switch (tab) {
    case 'assignments':
      return (
        <AssignmentsTab
          circleCode={circle.code}
          assignments={assignments}
          countedAreas={countedAreas}
          onReassign={(participationId, fromArea, toArea) => void areaActions.reassign(participationId, fromArea, toArea)}
          onAddArea={(participationId, areaCode) => void areaActions.addArea(participationId, areaCode)}
          onSetLeader={(participationId, areaCode, isLeader) =>
            void areaActions.setAreaLeader(participationId, areaCode, isLeader)
          }
          onOpenPerson={onOpenPerson}
        />
      );
    case 'open':
      return (
        <OpenAreasTab
          circleCode={circle.code}
          openAreas={data.openAreas}
          notCountedAreas={notCountedAreas}
          onToggleCounted={(code, isCounted) => void areaActions.toggleAreaCounted(code, isCounted)}
          onDeleteArea={areaActions.deleteArea}
        />
      );
    case 'outreach':
      return (
        <OutreachTab
          reminders={data.reminders}
          outreach={data.outreach}
          onCopyBcc={onCopyBcc}
          onOpenPerson={onOpenPerson}
        />
      );
    case 'map':
      return <MapTab {...props} />;
    case 'scout':
      return (
        <ScoutMap
          key={circle.code}
          startLat={circle.center_lat}
          startLng={circle.center_lng}
          onSaveScoutedCircle={props.circleActions.createCircle}
          ebirdApiKey={props.ebirdApiKey}
        />
      );
    case 'area':
      return props.selectedArea && <AreaDetail {...props} selectedArea={props.selectedArea} />;
    case 'areas':
      return (
        <AllAreasPage
          circle={circle}
          areResultsDue={areResultsDue}
          areas={data.areas}
          areaBoundaries={data.areaBoundaries}
          assignments={assignments}
          onSelectArea={(code) => props.onOpenArea(code, null, 'areas')}
        />
      );
    case 'results':
      return (
        <div className="stack">
          <PastePartyCard
            areas={data.areas}
            seasons={data.seasons}
            onSave={areaActions.savePastedParty}
          />
          <AwaitingResultsPage
            circleCode={circle.code}
            countDate={circle.count_date}
            areResultsDue={areResultsDue}
            countedAreas={countedAreas}
            assignments={assignments}
            onToggleResultsReceived={areaActions.toggleResultsReceived}
            onSelectArea={(code) => props.onOpenArea(code, null, 'results')}
            onCopyBcc={onCopyBcc}
          />
        </div>
      );
    case 'import':
      return (
        <SpreadsheetImporter
          circleCode={circle.code}
          assignments={assignments}
          areas={data.areas}
          onImport={props.rosterActions.importRows}
          onClearRoster={props.rosterActions.clearRoster}
        />
      );
    case 'help':
      return null;
    default: {
      const unhandled: never = tab;
      return unhandled;
    }
  }
}

function MapTab({ circle, data, notCountedAreas, areaActions, ebirdApiKey, onOpenArea }: Props) {
  const { assignments } = data;
  const areaParticipantCounts = useMemo(() => countCountersByArea(assignments), [assignments]);
  const areaLinks = useAreaLinks(circle, data.areaBoundaries, assignments, data.areas);
  const [isAreaLinksOpen, setIsAreaLinksOpen] = useState(false);

  function showAreaQrCodes() {
    setIsAreaLinksOpen(false);
    areaLinks.showQrCodes(true);
  }

  return (
    <>
      {areaLinks.areQrCodesShown && (
        <AreaQrCodes
          circleCode={circle.code}
          circleName={circle.name}
          entries={areaLinks.qrCodeEntries}
          backLabel="Back to Map"
          onBack={() => areaLinks.showQrCodes(false)}
        />
      )}
      {/* Hidden, not unmounted, so the map keeps its view and loaded eBird data behind the QR codes. */}
      <div hidden={areaLinks.areQrCodesShown}>
        <CircleMap
          key={circle.code}
          activeCode={circle.code}
          activeName={circle.name}
          centerLat={circle.center_lat}
          centerLng={circle.center_lng}
          radiusMiles={circle.radius_miles}
          areaBoundaries={data.areaBoundaries}
          areaParticipantCounts={areaParticipantCounts}
          notCountedAreaCodes={notCountedAreas.map((a) => a.code)}
          onSelectArea={(code, label) => onOpenArea(code, label, 'map')}
          onImportBoundaries={areaActions.importBoundaries}
          onClearBoundaries={areaActions.clearBoundaries}
          ebirdApiKey={ebirdApiKey}
          onShareAreaLinks={data.areas.length > 0 ? () => setIsAreaLinksOpen(true) : undefined}
        />
      </div>
      {isAreaLinksOpen && (
        <AreaLinksDialog
          circleCode={circle.code}
          hasLeaderPhone={areaLinks.hasLeaderPhone}
          isPhoneLeftOut={areaLinks.isPhoneLeftOut}
          onPhoneLeftOutChange={areaLinks.setIsPhoneLeftOut}
          buildLinks={areaLinks.buildLinks}
          onShowQrCodes={showAreaQrCodes}
          onClose={() => setIsAreaLinksOpen(false)}
        />
      )}
    </>
  );
}

function AreaDetail({
  circle,
  data,
  countedAreas,
  notCountedAreas,
  selectedArea,
  areaActions,
  onOpenPerson,
  onCopyBcc,
  onShareLink,
  onCopyLink,
  onSelectTab,
}: Props & { selectedArea: SelectedArea }) {
  const selectedCode = selectedArea.code.toUpperCase();
  const areaInfo = data.areas.find((a) => a.code.toUpperCase() === selectedCode) ?? null;
  const counterNote = areaInfo?.counter_note ?? null;
  const areaParties = data.parties.filter((p) => p.area_code.toUpperCase() === selectedCode);
  const partyTotals = data.partyTotals.find((t) => t.area.toUpperCase() === selectedCode) ?? null;
  const countDate =
    circle.current_year === null ? null : countDateInSeason(circle.count_date, circle.current_year);
  const areaLinkData = useMemo(
    () => buildAreaLinkData(circle, data.areaBoundaries, data.assignments, selectedArea.code, counterNote),
    [circle, data.areaBoundaries, data.assignments, selectedArea.code, counterNote]
  );
  return (
    <AreaDetailPage
      circleCode={circle.code}
      areaCode={selectedArea.code}
      areaLabel={selectedArea.label}
      isCounted={!notCountedAreas.some((a) => a.code.toUpperCase() === selectedCode)}
      resultsReceived={Boolean(areaInfo?.results_received)}
      areaInfo={areaInfo}
      allAreas={countedAreas}
      assignments={data.assignments}
      areaLinkData={areaLinkData}
      backLabel={AREA_RETURN_LABELS[selectedArea.from]}
      onBack={() => onSelectTab(selectedArea.from)}
      onOpenPerson={onOpenPerson}
      onReassign={areaActions.reassign}
      onSetLeader={areaActions.setAreaLeader}
      onCopyBcc={onCopyBcc}
      onShareLink={onShareLink}
      onCopyLink={onCopyLink}
      onOpenAllAreas={() => {
        onSelectTab('areas');
        // The link sits below the QR code, so keeping the scroll position would land past the links card.
        window.scrollTo(0, 0);
      }}
      onToggleCounted={areaActions.toggleAreaCounted}
      onToggleResultsReceived={areaActions.toggleResultsReceived}
      onSaveCounterNote={areaActions.saveCounterNote}
      parties={areaParties}
      partyTotals={partyTotals}
      defaultPartyDate={countDate ?? ''}
      everyArea={data.areas}
      onSaveParty={areaActions.saveParty}
      onRemoveParty={areaActions.removeParty}
    />
  );
}
