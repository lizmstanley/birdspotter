import { useState } from 'react';
import type { PersonHistory } from '../db/pgliteDb';

/** Each action resolves to whether the change was saved. */
interface Props {
  emails: PersonHistory['emails'];
  onAdd: (email: string) => Promise<boolean>;
  onRemove: (emailId: number) => Promise<boolean>;
  onMakePrimary: (emailId: number) => Promise<boolean>;
  onMakeGroup: (emailId: number) => Promise<boolean>;
  /** True while a change is saving; the buttons wait */
  isSaving: boolean;
}

function removeBlockedReason(email: PersonHistory['emails'][number], emailCount: number): string | null {
  if (emailCount === 1) return 'A person needs at least one email.';
  if (email.is_primary) return 'Mark another email primary first.';
  return null;
}

export function PersonEmails({ emails, onAdd, onRemove, onMakePrimary, onMakeGroup, isSaving }: Props) {
  const [newEmail, setNewEmail] = useState('');
  const hasListEmail = emails.some((e) => e.on_current_list);

  async function add() {
    if (await onAdd(newEmail)) setNewEmail('');
  }

  return (
    <div className="person-emails">
      <ul>
        {emails.map((e) => {
          const blockedReason = removeBlockedReason(e, emails.length);
          return (
            <li key={e.id}>
              <span>
                {e.email}
                {e.is_primary && <span className="badge">Primary</span>}
                {e.is_group_email && <span className="badge">Google Group</span>}
                {e.on_current_list && <span className="badge">Current list</span>}
                {hasListEmail && !e.on_current_list && !e.is_group_email && <span className="badge">Old email?</span>}
                {e.in_audubon_list && <span className="badge">Audubon</span>}
              </span>
              <span className="row-actions">
                {!e.is_primary && (
                  <button type="button" className="btn-subtle" disabled={isSaving} onClick={() => void onMakePrimary(e.id)}>
                    Make Primary
                  </button>
                )}
                {!e.is_group_email_chosen && (
                  <button
                    type="button"
                    className="btn-subtle"
                    disabled={isSaving}
                    title={e.is_group_email ? 'A list import set this. Keep it so the next import never moves it.' : undefined}
                    onClick={() => void onMakeGroup(e.id)}
                  >
                    {e.is_group_email ? 'Keep for Google Group' : 'Use for Google Group'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-subtle"
                  disabled={isSaving || blockedReason !== null}
                  title={blockedReason ?? undefined}
                  onClick={() => void onRemove(e.id)}
                >
                  Remove
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="row-actions">
        <input
          type="email"
          aria-label="New email"
          placeholder="Add an email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
        />
        <button type="button" disabled={isSaving || !newEmail.trim()} onClick={() => void add()}>
          Add Email
        </button>
      </div>
    </div>
  );
}
