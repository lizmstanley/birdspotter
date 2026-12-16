import { describeError as describeBirdingError } from '@birdspotter/birding-core/describeError.ts';
import { AudubonRequestError, EbirdKeyRejectedError, EbirdKeyUnsendableError } from '@birdspotter/birding-core/errors.ts';
import { EbirdUsernameInUseError, EmailInUseError, LegacyMigrationError, PeopleWithoutEmailError } from '../db/errors.ts';
import {
  AudubonSectorsDuplicateCodeError,
  AudubonSectorsRateLimitedError,
  AudubonSectorsRequestError,
  InvalidCoordinatesError,
} from './errors.ts';

function describeWait(seconds: number | null): string {
  if (seconds === null) return 'a minute';
  return seconds === 1 ? '1 second' : `${seconds} seconds`;
}

function describePeopleWithoutEmail(err: PeopleWithoutEmailError): string {
  return `${err.message} No email: ${err.fullNames.join(', ')}.`;
}

export function describeError(err: unknown): string {
  if (err instanceof PeopleWithoutEmailError) return describePeopleWithoutEmail(err);
  if (err instanceof LegacyMigrationError && err.cause instanceof PeopleWithoutEmailError) {
    return `${err.message} ${describePeopleWithoutEmail(err.cause)}`;
  }
  if (err instanceof EmailInUseError || err instanceof EbirdUsernameInUseError) {
    return `${err.message} It belongs to ${err.otherPersonName}.`;
  }
  if (err instanceof AudubonRequestError || err instanceof AudubonSectorsRequestError) return `${err.message} (HTTP ${err.status})`;
  if (err instanceof AudubonSectorsRateLimitedError) return `${err.message} Wait ${describeWait(err.retryAfterSeconds)} and try again.`;
  if (err instanceof AudubonSectorsDuplicateCodeError) return `${err.message} Codes: ${err.areaCodes.join(', ')}.`;
  if (err instanceof InvalidCoordinatesError && err.featureName) return `${err.message} (${err.featureName})`;
  if (err instanceof EbirdKeyRejectedError || err instanceof EbirdKeyUnsendableError) return `${err.message} Check the key on the Help & API Keys tab.`;
  return describeBirdingError(err);
}
