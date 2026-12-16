import { useState, type FormEvent } from 'react';
import { audubonCirclePageUrl } from '@birdspotter/birding-core/audubonCirclePage.ts';
import { canReadClipboard, readClipboardText } from '@birdspotter/birding-core/clipboard.ts';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import { useCircleLeaders } from '@birdspotter/birding-core/useCircleLeaders.ts';
import type { AreaLeader, AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaName } from './areaName.ts';
import { AreaScanner } from './AreaScanner.tsx';
import { CircleSearchForm } from './CircleSearchForm.tsx';
import { emailHref, phoneHref } from './leaderContact.ts';
import { OfflineMapControl } from './OfflineMapControl.tsx';
import type { FoundCircle, SavedArea, SavedCircle, SavedEntry } from './savedAreas.ts';
import type { OfflineMap } from './useOfflineMap.ts';
import type { AreaLinkSource } from './useSavedAreas.ts';

type Entry = 'none' | 'paste' | 'scan' | 'search';

interface AreaPanelProps {
  readonly areas: readonly SavedEntry[];
  readonly activeArea: SavedEntry | null;
  /** The active area's saved street map. */
  readonly offlineMap: OfflineMap;
  /** The phone's latest location, or null with location off. */
  readonly position: LngLat | null;
  /** Location is on, though it may have no first fix yet. */
  readonly isTracking: boolean;
  readonly onLoadText: (text: string, source: AreaLinkSource) => Promise<boolean>;
  readonly onSaveCircle: (circle: FoundCircle) => void;
  readonly onPick: (key: string) => void;
  readonly onRemove: (key: string) => void;
}

function ContactLink({ href, text }: { readonly href: string | null; readonly text: string }) {
  return href ? <a href={href}>{text}</a> : <span>{text}</span>;
}

function LeaderList({ leaders }: { readonly leaders: readonly AreaLeader[] }) {
  if (leaders.length === 0) return null;
  return (
    <ul className="scout-leaders">
      {leaders.map((leader, index) => (
        <li key={index}>
          <strong>{leader.name}</strong>, area leader
          {leader.phone && <ContactLink href={phoneHref(leader.phone)} text={leader.phone} />}
          {leader.email && <ContactLink href={emailHref(leader.email)} text={leader.email} />}
        </li>
      ))}
    </ul>
  );
}

function PasteForm({ onLoad, onClose }: { readonly onLoad: (text: string) => Promise<boolean>; readonly onClose: () => void }) {
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onLoad(draft)) onClose();
  }

  async function handleClipboard() {
    const text = await readClipboardText();
    if (text === null) {
      setHint('CBC Scout could not read the clipboard. Paste the link into the box instead.');
      return;
    }
    setDraft(text);
    if (await onLoad(text)) onClose();
  }

  return (
    <form className="scout-paste" onSubmit={(event) => void handleSubmit(event)}>
      <label htmlFor="area-link">Area link</label>
      <textarea
        id="area-link"
        rows={3}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {hint && <p>{hint}</p>}
      <div className="scout-actions">
        <button type="submit" className="birding-button-primary" disabled={!draft.trim()}>
          Load
        </button>
        {canReadClipboard() && (
          <button type="button" onClick={() => void handleClipboard()}>
            Paste from clipboard
          </button>
        )}
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The area's name, its leaders, and the compiler's note, as the link carries them. */
export function AreaDetails({ area }: { readonly area: AreaLinkData }) {
  return (
    <>
      <h2>{areaName(area)}</h2>
      <LeaderList leaders={area.leaders} />
      {area.note && <p className="scout-area-note">{area.note}</p>}
    </>
  );
}

interface SavedAreaCardProps {
  readonly area: SavedArea;
  /** Set only on the active area's card. */
  readonly offlineMap: OfflineMap | null;
  readonly onPick: (key: string) => void;
  readonly onRemove: (key: string) => void;
}

function SavedAreaCard({ area, offlineMap, onPick, onRemove }: SavedAreaCardProps) {
  function handleRemove() {
    const isConfirmed = window.confirm(
      `Remove ${areaName(area.data)} and its saved street map from this phone? You will need its link or code to load it again.`
    );
    if (isConfirmed) onRemove(area.key);
  }

  return (
    <li className="scout-area-card">
      <AreaDetails area={area.data} />
      {offlineMap && <OfflineMapControl offlineMap={offlineMap} />}
      <div className="scout-actions">
        {offlineMap ? (
          <span className="scout-area-active">Active area</span>
        ) : (
          <button type="button" onClick={() => onPick(area.key)}>
            Make active
          </button>
        )}
        <button type="button" className="birding-button-danger" onClick={handleRemove}>
          Remove area
        </button>
      </div>
    </li>
  );
}

const NOT_LISTED = 'Audubon does not list one';

function CircleLeaderList({ code }: { readonly code: string }) {
  const leaders = useCircleLeaders(code);
  if (leaders === null || leaders.status === 'loading') return <p>Leaders: loading…</p>;
  if (leaders.status === 'failed') return <p>Leaders could not be loaded. The circle&apos;s Audubon page lists them.</p>;
  if (leaders.leaders.length === 0) return <p>Leaders: {NOT_LISTED}</p>;
  return (
    <ul className="scout-leaders">
      {leaders.leaders.map((leader, index) => (
        <li key={index}>
          <strong>{leader.name}</strong>, circle leader
          {leader.email && <ContactLink href={emailHref(leader.email)} text={leader.email} />}
        </li>
      ))}
    </ul>
  );
}

/** What Audubon lists for a circle saved with no area. Leaders are read live and never saved. */
function CircleDetails({ circle }: { readonly circle: FoundCircle }) {
  return (
    <>
      <h2>
        {circle.name} ({circle.code})
      </h2>
      <p>Whole circle. No area loaded for it.</p>
      <CircleLeaderList code={circle.code} />
      <p>Count date: {circle.countDate ?? NOT_LISTED}</p>
      <p>
        <a href={audubonCirclePageUrl(circle.code)} target="_blank" rel="noreferrer">
          Circle page on Audubon
        </a>
      </p>
    </>
  );
}

interface SavedCircleCardProps {
  readonly entry: SavedCircle;
  readonly isActive: boolean;
  readonly onPick: (key: string) => void;
  readonly onRemove: (key: string) => void;
}

function SavedCircleCard({ entry, isActive, onPick, onRemove }: SavedCircleCardProps) {
  function handleRemove() {
    const isConfirmed = window.confirm(`Remove ${entry.circle.name} from this phone? Search for it to add it again.`);
    if (isConfirmed) onRemove(entry.key);
  }

  return (
    <li className="scout-area-card">
      <CircleDetails circle={entry.circle} />
      <div className="scout-actions">
        {isActive ? (
          <span className="scout-area-active">Active circle</span>
        ) : (
          <button type="button" onClick={() => onPick(entry.key)}>
            Make active
          </button>
        )}
        <button type="button" className="birding-button-danger" onClick={handleRemove}>
          Remove circle
        </button>
      </div>
    </li>
  );
}

/** @returns the active area first, then the rest, latest loaded first */
function activeFirst(areas: readonly SavedEntry[], activeKey: string | null): SavedEntry[] {
  const latestFirst = [...areas].reverse();
  return [...latestFirst.filter((area) => area.key === activeKey), ...latestFirst.filter((area) => area.key !== activeKey)];
}

export function AreaPanel({
  areas,
  activeArea,
  offlineMap,
  position,
  isTracking,
  onLoadText,
  onSaveCircle,
  onPick,
  onRemove,
}: AreaPanelProps) {
  const [entry, setEntry] = useState<Entry>('none');
  const closeEntry = () => setEntry('none');

  return (
    <div className="scout-areas">
      {areas.length === 0 ? (
        <p>
          No area loaded. Open the link from your compiler, paste it, or scan its QR code. With no link, search for
          your circle by its code or name.
        </p>
      ) : (
        <ul className="scout-area-list">
          {activeFirst(areas, activeArea?.key ?? null).map((entry) =>
            entry.kind === 'area' ? (
              <SavedAreaCard
                key={entry.key}
                area={entry}
                offlineMap={entry.key === activeArea?.key ? offlineMap : null}
                onPick={onPick}
                onRemove={onRemove}
              />
            ) : (
              <SavedCircleCard
                key={entry.key}
                entry={entry}
                isActive={entry.key === activeArea?.key}
                onPick={onPick}
                onRemove={onRemove}
              />
            )
          )}
        </ul>
      )}
      {entry === 'none' && (
        <div className="scout-actions">
          <button type="button" onClick={() => setEntry('paste')}>
            Paste link
          </button>
          <button type="button" onClick={() => setEntry('scan')}>
            Scan QR code
          </button>
          <button type="button" onClick={() => setEntry('search')}>
            Find circle
          </button>
        </div>
      )}
      {entry === 'search' && (
        <CircleSearchForm
          position={position}
          isTracking={isTracking}
          onSave={(circle) => {
            onSaveCircle(circle);
            closeEntry();
          }}
          onClose={closeEntry}
        />
      )}
      {entry === 'paste' && <PasteForm onLoad={(text) => onLoadText(text, 'paste')} onClose={closeEntry} />}
      {entry === 'scan' && (
        <AreaScanner
          onRead={(text) => {
            void onLoadText(text, 'scan');
            closeEntry();
          }}
          onClose={closeEntry}
        />
      )}
    </div>
  );
}
