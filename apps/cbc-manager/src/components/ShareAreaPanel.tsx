import { useEffect, useState } from 'react';
import type { AreaLinkData } from '../services/areaLink';
import { makeAreaLink, withoutPhones, type AreaLinkResult } from '../services/areaLinks';
import { qrCodeDataUrl } from '../services/qrCode';

type ShownResult = Extract<AreaLinkResult, { status: 'error' }> | (Extract<AreaLinkResult, { status: 'ok' }> & { qrImageUrl: string });

interface Props {
  title: string;
  linkData: AreaLinkData;
  onShareLink: (title: string, url: string) => void;
  onCopyLink: (url: string) => void;
  onOpenAllAreas: () => void;
}

// The densest code on record as scanning well on a phone held a 429-byte link at QR version 16, which tops out
// at 450 bytes at medium error correction. Raise this after a phone scan test of a denser code.
const EASY_SCAN_MAX_BYTES = 450;

function leaderSummary(count: number, isPhoneLeftOut: boolean): string {
  if (count === 0) return 'No area leader is set, so the link has no contact.';
  const contact = isPhoneLeftOut ? 'name and email' : 'contact';
  return count === 1 ? `Includes the area leader's ${contact}.` : `Includes the ${contact} of ${count} area leaders.`;
}

function effortShareSummary(linkData: AreaLinkData): string {
  const share = linkData.effortShare;
  if (share?.kind === 'none') return 'CBC Scout shows counters no Share effort button.';
  if (share?.kind === 'form') return "CBC Scout's Share effort opens your web form or site.";
  return linkData.resultsEmail
    ? `CBC Scout emails the party's effort to ${linkData.resultsEmail}.`
    : "No results email is set as one plain address, so CBC Scout opens the counter's share sheet.";
}

export function ShareAreaPanel({ title, linkData, onShareLink, onCopyLink, onOpenAllAreas }: Props) {
  const [isPhoneLeftOut, setIsPhoneLeftOut] = useState(false);
  const [made, setMade] = useState<{ linkData: AreaLinkData; isPhoneLeftOut: boolean; result: ShownResult } | null>(null);
  const canShare = typeof navigator.share === 'function';

  useEffect(() => {
    let isCurrent = true;
    void makeAreaLink(isPhoneLeftOut ? withoutPhones(linkData) : linkData).then((result) => {
      if (!isCurrent) return;
      const shown = result.status === 'ok' ? { ...result, qrImageUrl: qrCodeDataUrl(result.link.url) } : result;
      setMade({ linkData, isPhoneLeftOut, result: shown });
    });
    return () => {
      isCurrent = false;
    };
  }, [linkData, isPhoneLeftOut]);

  // A link made for other data or another phone choice is not shown while the current one is being made.
  const result = made?.linkData === linkData && made.isPhoneLeftOut === isPhoneLeftOut ? made.result : null;
  if (result?.status === 'error') {
    return <div className="error-box share-area-panel">{result.message}</div>;
  }

  return (
    <div className="share-area-panel">
      <p className="muted">
        Send this link to the area&apos;s counters. It opens the area in CBC Scout.{' '}
        {leaderSummary(linkData.leaders.length, isPhoneLeftOut)}
        {linkData.note && ' Includes the note for counters.'} {effortShareSummary(linkData)}
      </p>
      {linkData.leaders.some((leader) => leader.phone) && (
        <label className="share-area-option">
          <input type="checkbox" checked={isPhoneLeftOut} onChange={(e) => setIsPhoneLeftOut(e.target.checked)} />
          <span>Leave out phone numbers, for a link or code you post in public</span>
        </label>
      )}
      {result === null ? (
        <p className="muted" role="status">
          Making the link…
        </p>
      ) : (
        <MadeLink title={title} result={result} canShare={canShare} onShareLink={onShareLink} onCopyLink={onCopyLink} />
      )}
      <p className="muted">
        Every area&apos;s link can be shown as a QR code, downloaded, or copied at once from{' '}
        <button type="button" className="link-btn" onClick={onOpenAllAreas}>
          All Areas
        </button>
        .
      </p>
    </div>
  );
}

interface MadeLinkProps {
  title: string;
  result: Extract<ShownResult, { status: 'ok' }>;
  canShare: boolean;
  onShareLink: (title: string, url: string) => void;
  onCopyLink: (url: string) => void;
}

function MadeLink({ title, result, canShare, onShareLink, onCopyLink }: MadeLinkProps) {
  const { link, qrImageUrl, fullLengthReason } = result;
  return (
    <>
      <div className="row-actions">
        {canShare && (
          <button
            type="button"
            className="btn-primary"
            title="Send this area's CBC Scout link with your computer's share menu"
            onClick={() => onShareLink(title, link.url)}
          >
            Share Link
          </button>
        )}
        <button
          type="button"
          className={canShare ? undefined : 'btn-primary'}
          title="Copy this area's CBC Scout link to paste into an email or message"
          onClick={() => onCopyLink(link.url)}
        >
          Copy Link
        </button>
      </div>
      {fullLengthReason && (
        <p className="muted">
          This is the full-length link, because the outline could not be saved for a short link: {fullLengthReason}. It
          still works.
        </p>
      )}
      {link.pointsKept < link.pointsIn && (
        <p className="muted">
          The outline was simplified to fit: {link.pointsKept} of {link.pointsIn} points kept.
        </p>
      )}
      <p className="muted">Or show this QR code on your screen for counters in person to scan.</p>
      {link.bytes > EASY_SCAN_MAX_BYTES && (
        <p className="muted">
          This QR code is dense and may be hard for some phones to scan. Share Link or Copy Link sends the same area.
        </p>
      )}
      <img className="share-area-qr" src={qrImageUrl} alt={`QR code for the ${title} link`} />
    </>
  );
}
