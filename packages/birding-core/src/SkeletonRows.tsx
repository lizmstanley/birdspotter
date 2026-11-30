const ROW_KEYS = ['first', 'second', 'third'];

/** Three gray rows in the shape of list rows, shown while a list's first load runs. Hidden from screen readers. */
export function SkeletonRows() {
  return (
    <ul className="birding-nearby-list" aria-hidden="true">
      {ROW_KEYS.map((key) => (
        <li key={key} className="birding-nearby-row">
          <div className="birding-nearby-place">
            <div className="birding-skeleton-line">
              <span className="birding-skeleton-bar birding-skeleton-name" />
            </div>
            <div className="birding-skeleton-line birding-skeleton-detail-line">
              <span className="birding-skeleton-bar birding-skeleton-detail" />
            </div>
          </div>
          <div className="birding-nearby-where">
            <span className="birding-skeleton-bar birding-skeleton-distance" />
            <span className="birding-skeleton-bar birding-skeleton-directions" />
          </div>
        </li>
      ))}
    </ul>
  );
}
