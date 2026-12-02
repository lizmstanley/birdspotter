import { describeError as describeBirdingError } from '@birdspotter/birding-core/describeError.ts';
import { EbirdKeyRejectedError, EbirdKeyUnsendableError } from '@birdspotter/birding-core/errors.ts';
import { LegacyMigrationError, PeopleWithoutEmailError } from '../db/errors.ts';
import { AudubonRequestError, InvalidCoordinatesError } from './errors.ts';

function describePeopleWithoutEmail(err: PeopleWithoutEmailError): string {
  return `${err.message} No email: ${err.fullNames.join(', ')}.`;
}

export function describeError(err: unknown): string {
  if (err instanceof PeopleWithoutEmailError) return describePeopleWithoutEmail(err);
  if (err instanceof LegacyMigrationError && err.cause instanceof PeopleWithoutEmailError) {
    return `${err.message} ${describePeopleWithoutEmail(err.cause)}`;
  }
  if (err instanceof AudubonRequestError) return `${err.message} (HTTP ${err.status})`;
  if (err instanceof InvalidCoordinatesError && err.featureName) return `${err.message} (${err.featureName})`;
  if (err instanceof EbirdKeyRejectedError || err instanceof EbirdKeyUnsendableError) return `${err.message} Check the key on the Help & API Keys tab.`;
  return describeBirdingError(err);
}
