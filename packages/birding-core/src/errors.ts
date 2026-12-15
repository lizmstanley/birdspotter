export type EbirdEndpoint =
  | 'hotspots'
  | 'sightings'
  | 'notable sightings'
  | 'species sightings'
  | 'place sightings'
  | 'key check';

export class EbirdRequestError extends Error {
  readonly endpoint: EbirdEndpoint;
  readonly status: number;
  readonly responseText: string;

  constructor(endpoint: EbirdEndpoint, status: number, responseText: string) {
    super(`ebird: the ${endpoint} request failed.`);
    this.endpoint = endpoint;
    this.status = status;
    this.responseText = responseText;
    this.name = 'EbirdRequestError';
  }
}

export class EbirdKeyRejectedError extends Error {
  readonly endpoint: EbirdEndpoint;

  constructor(endpoint: EbirdEndpoint) {
    super('ebird: eBird rejected the API key.');
    this.endpoint = endpoint;
    this.name = 'EbirdKeyRejectedError';
  }
}

/** The key has a character the browser cannot send in a request header, so no request reaches eBird. */
export class EbirdKeyUnsendableError extends Error {
  constructor(cause: unknown) {
    super("ebird: the API key has a character an eBird key can't have.", { cause });
    this.name = 'EbirdKeyUnsendableError';
  }
}

export class EbirdUnreachableError extends Error {
  readonly endpoint: EbirdEndpoint;

  constructor(endpoint: EbirdEndpoint, cause: unknown) {
    super('ebird: eBird could not be reached.', { cause });
    this.endpoint = endpoint;
    this.name = 'EbirdUnreachableError';
  }
}

export class UnexpectedResponseError extends Error {
  readonly source: 'ebird' | 'nominatim' | 'inaturalist';
  readonly endpoint: string;

  constructor(source: 'ebird' | 'nominatim' | 'inaturalist', endpoint: string) {
    super(`${source}: the ${endpoint} response was not in the expected format.`);
    this.source = source;
    this.endpoint = endpoint;
    this.name = 'UnexpectedResponseError';
  }
}

/** iNaturalist answered the observations search with an error status other than too many requests. */
export class InatRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('inaturalist: the observations request failed.');
    this.status = status;
    this.name = 'InatRequestError';
  }
}

/** iNaturalist could not be reached: no signal, or no answer in time. */
export class InatUnreachableError extends Error {
  constructor(cause: unknown) {
    super('inaturalist: iNaturalist could not be reached.', { cause });
    this.name = 'InatUnreachableError';
  }
}

/** iNaturalist asked for fewer requests, and the wait it asked for has not passed. */
export class InatBusyError extends Error {
  /** When requests may start again, in epoch milliseconds. */
  readonly retryAt: number;

  constructor(retryAt: number) {
    super('inaturalist: iNaturalist asked for a pause in requests.');
    this.retryAt = retryAt;
    this.name = 'InatBusyError';
  }
}

/** OpenStreetMap's Nominatim answered the place search with an error status. */
export class PlaceSearchRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('placeSearch: the place search request failed.');
    this.status = status;
    this.name = 'PlaceSearchRequestError';
  }
}

/** The circle list could not be read from the CBC data server, and the device has no copy. */
export class AudubonCircleListError extends Error {
  readonly status: number | null;

  constructor(status: number | null, cause?: unknown) {
    super("audubonCircleList: Audubon's circle list could not be loaded.", { cause });
    this.status = status;
    this.name = 'AudubonCircleListError';
  }
}

export class AudubonRequestError extends Error {
  readonly circleCode: string;
  readonly status: number;

  constructor(circleCode: string, status: number) {
    super('audubonCirclePage: the circle details request failed.');
    this.circleCode = circleCode;
    this.status = status;
    this.name = 'AudubonRequestError';
  }
}

export class AudubonUnreachableError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string, cause: unknown) {
    super('audubonCirclePage: the circle details could not be reached.', { cause });
    this.circleCode = circleCode;
    this.name = 'AudubonUnreachableError';
  }
}
