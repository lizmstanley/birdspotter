import { EFFORT_FORM_URL_MAX_LENGTH } from '../services/effortShare.ts';

export class MissingDefaultRsvpError extends Error {
  readonly email: string;

  constructor(email: string) {
    super('roster: a row has no RSVP and no default RSVP was chosen for new people.');
    this.email = email;
    this.name = 'MissingDefaultRsvpError';
  }
}

export class LegacyMigrationError extends Error {
  constructor(cause: unknown) {
    super(
      'migrations: could not move your roster from the older database format. Nothing was changed.',
      { cause }
    );
    this.name = 'LegacyMigrationError';
  }
}

export class MigrationSequenceError extends Error {
  readonly expectedVersion: number;
  readonly foundVersion: number;

  constructor(expectedVersion: number, foundVersion: number) {
    super('migrations: versions must start at 1 and rise by 1 with no gaps.');
    this.expectedVersion = expectedVersion;
    this.foundVersion = foundVersion;
    this.name = 'MigrationSequenceError';
  }
}

export class MigrationFileNameError extends Error {
  readonly path: string;

  constructor(path: string) {
    super('migrations: file name must look like 001_name.sql.');
    this.path = path;
    this.name = 'MigrationFileNameError';
  }
}

export class SchemaTooNewError extends Error {
  readonly databaseVersion: number;
  readonly latestKnownVersion: number;

  constructor(databaseVersion: number, latestKnownVersion: number) {
    super('migrations: this database was upgraded by a newer version of the app. Reload to get the latest version.');
    this.databaseVersion = databaseVersion;
    this.latestKnownVersion = latestKnownVersion;
    this.name = 'SchemaTooNewError';
  }
}

export class DatabaseNotOpenError extends Error {
  constructor() {
    super('cbcDb: call init() before using the database.');
    this.name = 'DatabaseNotOpenError';
  }
}

export class CountDateOutsideSeasonError extends Error {
  readonly circleCode: string;
  readonly countDate: string;
  readonly season: number;

  constructor(circleCode: string, countDate: string, season: number) {
    super(`circles: the count date must be a real day from Dec 14, ${season} to Jan 5, ${season + 1}.`);
    this.circleCode = circleCode;
    this.countDate = countDate;
    this.season = season;
    this.name = 'CountDateOutsideSeasonError';
  }
}

export class CircleResultsEmailNotPlainError extends Error {
  readonly circleCode: string;
  readonly email: string;

  constructor(circleCode: string, email: string) {
    super('circles: the results email must be one address, like results@example.com.');
    this.circleCode = circleCode;
    this.email = email;
    this.name = 'CircleResultsEmailNotPlainError';
  }
}

export class CircleEffortFormUrlNotHttpsError extends Error {
  readonly circleCode: string;
  readonly url: string;

  constructor(circleCode: string, url: string) {
    super(`circles: the effort form address must start with https:// and be at most ${EFFORT_FORM_URL_MAX_LENGTH} characters.`);
    this.circleCode = circleCode;
    this.url = url;
    this.name = 'CircleEffortFormUrlNotHttpsError';
  }
}

export class CircleEffortFormUrlMissingError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string) {
    super('circles: paste the web form or site address counters should open.');
    this.circleCode = circleCode;
    this.name = 'CircleEffortFormUrlMissingError';
  }
}

export class SeasonRolloverError extends Error {
  readonly circleCode: string;
  readonly currentYear: number | null;
  readonly requestedYear: number;

  constructor(circleCode: string, currentYear: number | null, requestedYear: number) {
    super('seasons: a rollover needs a current season and a later year to move to.');
    this.circleCode = circleCode;
    this.currentYear = currentYear;
    this.requestedYear = requestedYear;
    this.name = 'SeasonRolloverError';
  }
}

export class CircleNotFoundError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string) {
    super('circles: no saved circle has this code.');
    this.circleCode = circleCode;
    this.name = 'CircleNotFoundError';
  }
}

export class BackupFormatError extends Error {
  readonly table: string | null;

  constructor(table: string | null, cause?: unknown) {
    super('backup: this file is not a CBC Circle Manager backup.', { cause });
    this.table = table;
    this.name = 'BackupFormatError';
  }
}

export class NoCurrentSeasonError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string) {
    super('parties: the circle has no current season to save the party in.');
    this.circleCode = circleCode;
    this.name = 'NoCurrentSeasonError';
  }
}

export class PeopleWithoutEmailError extends Error {
  readonly fullNames: readonly string[];

  constructor(fullNames: readonly string[]) {
    super('people: every person needs at least one email.');
    this.fullNames = [...fullNames];
    this.name = 'PeopleWithoutEmailError';
  }
}

export class StaleAreaAssignmentError extends Error {
  readonly participationId: number;
  readonly areaCode: string;

  constructor(participationId: number, areaCode: string) {
    super('roster: that area changed before the new one was saved. Check the assignment and try again.');
    this.participationId = participationId;
    this.areaCode = areaCode;
    this.name = 'StaleAreaAssignmentError';
  }
}

const START_SERVER = 'Start it with "npx @lizmstanley/cbc-local-db", then reload this page.';

export class LocalServerUnreachableError extends Error {
  readonly address: string;

  constructor(address: string, cause?: unknown) {
    super(
      `local database server: nothing answers at ${address}. ${START_SERVER} To use the copy in this browser instead, choose "In this browser" under Where your data lives on the Help tab.`,
      { cause }
    );
    this.address = address;
    this.name = 'LocalServerUnreachableError';
  }
}

export class LocalServerNotRecognizedError extends Error {
  readonly address: string;
  readonly status: number;

  constructor(address: string, status: number) {
    super(`local database server: something answers at ${address}, but it is not the CBC local database server. Check the address.`);
    this.address = address;
    this.status = status;
    this.name = 'LocalServerNotRecognizedError';
  }
}

export class LocalServerTokenError extends Error {
  constructor() {
    super('local database server: the server refused the token. Enter the token it printed when it started, under Where your data lives on the Help tab.');
    this.name = 'LocalServerTokenError';
  }
}

export class LocalServerTooOldError extends Error {
  readonly serverApiVersion: number;
  readonly neededApiVersion: number;

  constructor(serverApiVersion: number, neededApiVersion: number) {
    super(
      `local database server: the server is too old for this app. It has API version ${serverApiVersion}, and the app needs version ${neededApiVersion} or later. Stop it and start it again with "npx @lizmstanley/cbc-local-db@latest".`
    );
    this.serverApiVersion = serverApiVersion;
    this.neededApiVersion = neededApiVersion;
    this.name = 'LocalServerTooOldError';
  }
}

export class LocalServerBusyError extends Error {
  constructor() {
    super('local database server: another tool, such as psql, holds the database in a transaction. Finish it there with COMMIT or ROLLBACK, then try again.');
    this.name = 'LocalServerBusyError';
  }
}

/** The server answered with an error: one the database raised, or a call it refused. */
export class LocalServerReplyError extends Error {
  readonly status: number;
  readonly kind: string;
  /** The Postgres error code, when the database raised the error. */
  readonly code: string | null;

  constructor(status: number, kind: string, serverMessage: string, code: string | null) {
    super(`local database server: ${serverMessage}`);
    this.status = status;
    this.kind = kind;
    this.code = code;
    this.name = 'LocalServerReplyError';
  }
}

export class PersonNotFoundError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: that person is no longer on the roster. Close the person and open them again.');
    this.personId = personId;
    this.name = 'PersonNotFoundError';
  }
}

export class PersonNameRequiredError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: a person needs a name.');
    this.personId = personId;
    this.name = 'PersonNameRequiredError';
  }
}

export class StatusReasonRequiredError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: say why the roster status changed.');
    this.personId = personId;
    this.name = 'StatusReasonRequiredError';
  }
}

export class EbirdUsernameInUseError extends Error {
  readonly ebirdUsername: string;
  readonly otherPersonId: number;
  readonly otherPersonName: string;

  constructor(ebirdUsername: string, otherPersonId: number, otherPersonName: string) {
    super('people: another person in this circle has that eBird username.');
    this.ebirdUsername = ebirdUsername;
    this.otherPersonId = otherPersonId;
    this.otherPersonName = otherPersonName;
    this.name = 'EbirdUsernameInUseError';
  }
}

export class EmailInUseError extends Error {
  readonly email: string;
  readonly otherPersonId: number;
  readonly otherPersonName: string;

  constructor(email: string, otherPersonId: number, otherPersonName: string) {
    super('people: that email is already on a person in this circle.');
    this.email = email;
    this.otherPersonId = otherPersonId;
    this.otherPersonName = otherPersonName;
    this.name = 'EmailInUseError';
  }
}

export class PersonEmailNotPlainError extends Error {
  readonly email: string;

  constructor(email: string) {
    super('people: an email must be one address, like ada@example.com.');
    this.email = email;
    this.name = 'PersonEmailNotPlainError';
  }
}

export class PersonEmailNotFoundError extends Error {
  readonly personId: number;
  readonly emailId: number;

  constructor(personId: number, emailId: number) {
    super('people: that email is no longer on this person. Close the person and open them again.');
    this.personId = personId;
    this.emailId = emailId;
    this.name = 'PersonEmailNotFoundError';
  }
}

export class LastEmailRemovalError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: a person needs at least one email. Add another before removing this one.');
    this.personId = personId;
    this.name = 'LastEmailRemovalError';
  }
}

export class PrimaryEmailRemovalError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: mark another email primary before removing this one.');
    this.personId = personId;
    this.name = 'PrimaryEmailRemovalError';
  }
}

export class NoteBodyRequiredError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('notes: a note needs some text.');
    this.personId = personId;
    this.name = 'NoteBodyRequiredError';
  }
}

export class NoteSeasonNotFoundError extends Error {
  readonly personId: number;
  readonly countYear: number;

  constructor(personId: number, countYear: number) {
    super("notes: that season is not one of this circle's seasons.");
    this.personId = personId;
    this.countYear = countYear;
    this.name = 'NoteSeasonNotFoundError';
  }
}

export class NoteNotFoundError extends Error {
  readonly personId: number;
  readonly noteId: number;

  constructor(personId: number, noteId: number) {
    super('notes: that note is no longer on this person. Close the person and open them again.');
    this.personId = personId;
    this.noteId = noteId;
    this.name = 'NoteNotFoundError';
  }
}

export class ImportedTimeWindowError extends Error {
  readonly email: string;

  constructor(email: string) {
    super('roster: a row has a time that is not a 24-hour time, or a window that ends before it starts.');
    this.email = email;
    this.name = 'ImportedTimeWindowError';
  }
}

export class ParticipationNotFoundError extends Error {
  readonly participationId: number;

  constructor(participationId: number) {
    super('participations: that season record is gone. Close the person and open them again.');
    this.participationId = participationId;
    this.name = 'ParticipationNotFoundError';
  }
}

export class AvailabilityTimeNotValidError extends Error {
  readonly participationId: number;
  readonly time: string;

  constructor(participationId: number, time: string) {
    super('participations: a time must be a 24-hour time such as 08:30.');
    this.participationId = participationId;
    this.time = time;
    this.name = 'AvailabilityTimeNotValidError';
  }
}

export class AvailabilityWindowOrderError extends Error {
  readonly participationId: number;

  constructor(participationId: number) {
    super('participations: the time a counter is free until must be after the time they are free from.');
    this.participationId = participationId;
    this.name = 'AvailabilityWindowOrderError';
  }
}

export class CompanionNotInSeasonError extends Error {
  readonly participationId: number;
  readonly companionParticipationId: number;

  constructor(participationId: number, companionParticipationId: number) {
    super("participations: a companion must be another person on this circle's list for the same season.");
    this.participationId = participationId;
    this.companionParticipationId = companionParticipationId;
    this.name = 'CompanionNotInSeasonError';
  }
}

export class MergeSamePersonError extends Error {
  readonly personId: number;

  constructor(personId: number) {
    super('people: pick a second person to merge with.');
    this.personId = personId;
    this.name = 'MergeSamePersonError';
  }
}

export class MergeAcrossCirclesError extends Error {
  readonly keptPersonId: number;
  readonly droppedPersonId: number;

  constructor(keptPersonId: number, droppedPersonId: number) {
    super('people: only two people in the same circle can be merged.');
    this.keptPersonId = keptPersonId;
    this.droppedPersonId = droppedPersonId;
    this.name = 'MergeAcrossCirclesError';
  }
}
