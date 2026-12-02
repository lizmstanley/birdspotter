export type EbirdEndpoint = 'hotspots' | 'sightings' | 'notable sightings' | 'species sightings' | 'place sightings';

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
  readonly source: 'ebird' | 'nominatim';
  readonly endpoint: string;

  constructor(source: 'ebird' | 'nominatim', endpoint: string) {
    super(`${source}: the ${endpoint} response was not in the expected format.`);
    this.source = source;
    this.endpoint = endpoint;
    this.name = 'UnexpectedResponseError';
  }
}

export class AudubonProxyUnavailableError extends Error {
  readonly hostname: string;

  constructor(hostname: string) {
    super(
      'audubonCirclePage: this only works when the app runs on your computer (npm run dev), because the Audubon site blocks requests from other sites.'
    );
    this.hostname = hostname;
    this.name = 'AudubonProxyUnavailableError';
  }
}

export class AudubonRequestError extends Error {
  readonly circleCode: string;
  readonly status: number;

  constructor(circleCode: string, status: number) {
    super('audubonCirclePage: the circle page request failed.');
    this.circleCode = circleCode;
    this.status = status;
    this.name = 'AudubonRequestError';
  }
}

export class AudubonUnreachableError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string, cause: unknown) {
    super('audubonCirclePage: the circle page could not be reached.', { cause });
    this.circleCode = circleCode;
    this.name = 'AudubonUnreachableError';
  }
}
