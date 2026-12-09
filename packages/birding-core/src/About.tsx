const ABOUT_URL = 'https://lizstanley.com/about/';
const SOURCE_URL = 'https://github.com/lizmstanley/birdspotter';

/** The other phone app, which About invites the reader to try. */
export interface SiblingApp {
  readonly name: string;
  /** The hosted address, so the link works from any copy of the app. */
  readonly url: string;
}

/**
 * Who made the apps and why. The one core text that may name the Christmas Bird Count: it is the author's bio.
 * @param siblingApp The other phone app to invite the reader to try; leave it out where the page already names both apps.
 */
export function About({ siblingApp }: { readonly siblingApp?: SiblingApp }) {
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
    </div>
  );
}
