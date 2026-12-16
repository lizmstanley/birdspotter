import { useMemo, useState } from 'react';
import type { AreaLinkData } from '../services/areaLink';
import { makeAreaLink, withoutPhones } from '../services/areaLinks';
import { qrCodeDataUrl } from '../services/qrCode';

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
  const result = useMemo(() => {
    const made = makeAreaLink(isPhoneLeftOut ? withoutPhones(linkData) : linkData);
    return made.status === 'ok' ? { ...made, qrImageUrl: qrCodeDataUrl(made.link.url) } : made;
  }, [linkData, isPhoneLeftOut]);
  const canShare = typeof navigator.share === 'function';

  if (result.status === 'error') {
    return <div className="error-box share-area-panel">{result.message}</div>;
  }
  const { link, qrImageUrl } = result;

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
      <div className="row-actions">
        {canShare && (
          <button type="button" className="btn-primary" onClick={() => onShareLink(title, link.url)}>
            Share Link
          </button>
        )}
        <button type="button" className={canShare ? undefined : 'btn-primary'} onClick={() => onCopyLink(link.url)}>
          Copy Link
        </button>
      </div>
      {link.pointsKept < link.pointsIn && (
        <p className="muted">
          The outline was simplified to fit: {link.pointsKept} of {link.pointsIn} points kept.
        </p>
      )}
      <p className="muted">Or print this QR code, or show it on screen, for counters in person.</p>
      {link.bytes > EASY_SCAN_MAX_BYTES && (
        <p className="muted">
          This QR code is dense and may be hard for some phones to scan. Share Link or Copy Link sends the same area.
        </p>
      )}
      <img className="share-area-qr" src={qrImageUrl} alt={`QR code for the ${title} link`} />
      <p className="muted">
        Every area&apos;s link can be printed or downloaded at once from{' '}
        <button type="button" className="link-btn" onClick={onOpenAllAreas}>
          All Areas
        </button>
        .
      </p>
    </div>
  );
}
