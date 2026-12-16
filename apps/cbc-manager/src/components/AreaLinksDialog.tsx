import type { ComponentProps } from 'react';
import { AreaLinksPanel } from './AreaLinksPanel';

type Props = Omit<ComponentProps<typeof AreaLinksPanel>, 'isListShown'> & {
  onClose: () => void;
};

export function AreaLinksDialog({ onClose, ...panelProps }: Props) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="area-links-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-info">
        <div className="modal-header">
          <h2 id="area-links-dialog-title">Area Links for CBC Scout</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <AreaLinksPanel {...panelProps} isListShown />
      </div>
    </div>
  );
}
