import type { AreaLinkEntry } from '../services/areaLinks';

interface Props {
  entries: readonly AreaLinkEntry[];
}

export function SkippedAreaList({ entries }: Props) {
  const skipped = entries.flatMap(({ areaCode, areaName, result }) =>
    result.status === 'error' ? [{ areaCode, areaName, message: result.message }] : []
  );
  if (skipped.length === 0) return null;
  return (
    <div className="error-box area-links-skipped">
      <p>
        {skipped.length === 1 ? 'One area has' : `${skipped.length} areas have`} no link, so{' '}
        {skipped.length === 1 ? 'it is' : 'they are'} left out:
      </p>
      <ul>
        {skipped.map(({ areaCode, areaName, message }) => (
          <li key={areaCode}>
            <strong>{areaName}</strong>: {message}
          </li>
        ))}
      </ul>
    </div>
  );
}
