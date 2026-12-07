import {
  EFFORT_FORM_URL_MAX_LENGTH,
  EFFORT_PLACEHOLDERS,
  isEffortFormUrl,
  unknownPlaceholders,
  type EffortPlaceholder,
  type EffortShareKind,
} from '../services/effortShare';

const CHOICES: readonly { readonly kind: EffortShareKind; readonly label: string }[] = [
  { kind: 'email', label: 'Email (the default)' },
  { kind: 'form', label: 'Web form or site' },
  { kind: 'none', label: "Don't share" },
];

const PLACEHOLDER_MEANINGS: Readonly<Record<EffortPlaceholder, string>> = {
  area: 'area number',
  date: 'count date, 2026-12-19',
  start: 'start time, 07:30',
  end: 'stop time, 16:45',
  hours: 'total hours',
  miles: 'total miles',
  participants: 'participants',
  foot_hours: 'hours by foot',
  foot_miles: 'miles by foot',
  car_hours: 'hours by vehicle',
  car_miles: 'miles by vehicle',
};

interface Props {
  readonly share: EffortShareKind;
  readonly formUrl: string;
  readonly onShareChange: (share: EffortShareKind) => void;
  readonly onFormUrlChange: (url: string) => void;
}

function FormUrlNotes({ formUrl }: { readonly formUrl: string }) {
  const url = formUrl.trim();
  const unknown = unknownPlaceholders(url);
  return (
    <>
      {url && !isEffortFormUrl(url) && (
        <p className="effort-share-warning" role="alert">
          The address must start with https:// and be at most {EFFORT_FORM_URL_MAX_LENGTH} characters.
        </p>
      )}
      {unknown.length > 0 && (
        <p className="effort-share-warning" role="status">
          CBC Scout does not know {unknown.map((name) => `{${name}}`).join(', ')} and leaves{' '}
          {unknown.length === 1 ? 'it' : 'them'} as typed.
        </p>
      )}
    </>
  );
}

function PlaceholderList() {
  return (
    <div className="effort-share-placeholders">
      <p>
        CBC Scout fills in these placeholders before it opens the address. In a Google Form, choose{' '}
        <strong>Get pre-filled link</strong>, type a placeholder in each field, and copy the link. A date, time, or
        number question takes only its own kind of answer: enter any, then replace it in the copied link with the
        placeholder. Any site that reads its fields from the address works the same way.
      </p>
      <ul>
        {EFFORT_PLACEHOLDERS.map((name) => (
          <li key={name}>
            <code>{`{${name}}`}</code> {PLACEHOLDER_MEANINGS[name]}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EffortShareFields({ share, formUrl, onShareChange, onFormUrlChange }: Props) {
  return (
    <fieldset className="effort-share-fields">
      <legend>How counters send their effort</legend>
      {CHOICES.map((choice) => (
        <label key={choice.kind}>
          <input
            type="radio"
            name="effort-share"
            checked={share === choice.kind}
            onChange={() => onShareChange(choice.kind)}
          />{' '}
          {choice.label}
        </label>
      ))}
      {share === 'form' && (
        <div className="effort-share-form">
          <label>
            <span>Form or site address</span>
            <input
              type="url"
              inputMode="url"
              spellCheck={false}
              placeholder="https://docs.google.com/forms/d/e/.../viewform?usp=pp_url&entry.1={area}"
              value={formUrl}
              onChange={(e) => onFormUrlChange(e.target.value)}
            />
          </label>
          <FormUrlNotes formUrl={formUrl} />
          <PlaceholderList />
        </div>
      )}
    </fieldset>
  );
}
