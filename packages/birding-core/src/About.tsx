import type { DataCredit } from './dataCredits.ts';

const ABOUT_URL = 'https://lizstanley.com/about/';
const SOURCE_URL = 'https://github.com/lizmstanley/birdspotter';
const EBIRD_PROFILE_URL = 'https://ebird.org/profile/MTk5Mzk1';

/** The other phone app, which About invites the reader to try. */
export interface SiblingApp {
  readonly name: string;
  /** The hosted address, so the link works from any copy of the app. */
  readonly url: string;
}

/** Each data source's credit, as a list. */
export function DataCreditsList({ credits }: { readonly credits: readonly DataCredit[] }) {
  return (
    <ul className="birding-credits">
      {credits.map((credit) => (
        <li key={credit.source}>
          {credit.parts.map((part) =>
            typeof part === 'string' ? (
              part
            ) : (
              <a key={part.url} href={part.url} target="_blank" rel="noreferrer">
                {part.text}
              </a>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

interface AboutProps {
  /** The other phone app to invite the reader to try; leave it out where the page already names both apps. */
  readonly siblingApp?: SiblingApp;
  /** The app's data sources, listed under Data and credits; leave it out where the page lists them itself. */
  readonly credits?: readonly DataCredit[];
}

/** Who made the apps and why. The one core text that may name the Christmas Bird Count: it is the author's bio. */
export function About({ siblingApp, credits }: AboutProps) {
  return (
    <div className="birding-about">
      <p>
        I&apos;m Liz Stanley, a software engineer, birder, and Minnesota Master Naturalist. I&apos;ve compiled the
        Bloomington, Minnesota Christmas Bird Count since 2020. I built these apps so compilers and counters can run
        count day from a phone, and so anyone can find the birds and birding spots near them the rest of the year.
        They are free, with no app store and no server.
      </p>
      {siblingApp && (
        <p>
          Check out my other phone app,{' '}
          <a href={siblingApp.url} target="_blank" rel="noreferrer">
            {siblingApp.name}
          </a>
          .
        </p>
      )}
      <p>
        The code is on{' '}
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
        .
      </p>
      <p>
        <a href={ABOUT_URL} target="_blank" rel="noreferrer">
          More about me
        </a>
      </p>
      <p>
        <a href={EBIRD_PROFILE_URL} target="_blank" rel="noreferrer">
          My eBird profile
        </a>
      </p>
      {credits && (
        <>
          <h2>Data and credits</h2>
          <DataCreditsList credits={credits} />
        </>
      )}
    </div>
  );
}
