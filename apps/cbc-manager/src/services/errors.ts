export class InvalidKmlError extends Error {
  constructor() {
    super('kmlParser: the file is not valid KML.');
    this.name = 'InvalidKmlError';
  }
}

export class KmzMissingKmlError extends Error {
  constructor() {
    super('kmlParser: the .kmz archive has no .kml file inside.');
    this.name = 'KmzMissingKmlError';
  }
}

export class InvalidGeoJsonError extends Error {
  constructor() {
    super('kmlParser: GeoJSON must be a FeatureCollection.');
    this.name = 'InvalidGeoJsonError';
  }
}

export class InvalidCoordinatesError extends Error {
  readonly featureName: string;

  constructor(featureName: string) {
    super('kmlParser: a boundary has a coordinate that is not a valid longitude and latitude.');
    this.featureName = featureName;
    this.name = 'InvalidCoordinatesError';
  }
}

export class BoundaryFileTooLargeError extends Error {
  readonly part: 'archive' | 'unzipped';
  readonly sizeBytes: number;
  readonly limitBytes: number;

  constructor(part: 'archive' | 'unzipped', sizeBytes: number, limitBytes: number) {
    super(`kmlParser: the .kmz file is too large. The limit is ${Math.round(limitBytes / 1_000_000)} MB.`);
    this.part = part;
    this.sizeBytes = sizeBytes;
    this.limitBytes = limitBytes;
    this.name = 'BoundaryFileTooLargeError';
  }
}

export class AudubonSectorsRequestError extends Error {
  readonly circleCode: string;
  readonly status: number;

  constructor(circleCode: string, status: number) {
    super('audubonSectors: the area outlines request failed.');
    this.circleCode = circleCode;
    this.status = status;
    this.name = 'AudubonSectorsRequestError';
  }
}

export class AudubonSectorsRateLimitedError extends Error {
  readonly circleCode: string;
  /** null when the server named no wait in seconds */
  readonly retryAfterSeconds: number | null;

  constructor(circleCode: string, retryAfterSeconds: number | null) {
    super('audubonSectors: too many area outline requests from this network.');
    this.circleCode = circleCode;
    this.retryAfterSeconds = retryAfterSeconds;
    this.name = 'AudubonSectorsRateLimitedError';
  }
}

export class AudubonSectorsDuplicateCodeError extends Error {
  readonly circleCode: string;
  readonly areaCodes: readonly string[];

  constructor(circleCode: string, areaCodes: readonly string[]) {
    super('audubonSectors: two or more Audubon sectors give the same area code, so nothing was imported.');
    this.circleCode = circleCode;
    this.areaCodes = [...areaCodes];
    this.name = 'AudubonSectorsDuplicateCodeError';
  }
}

export class AudubonSectorsUnreachableError extends Error {
  readonly circleCode: string;

  constructor(circleCode: string, cause: unknown) {
    super('audubonSectors: the CBC data server could not be reached.', { cause });
    this.circleCode = circleCode;
    this.name = 'AudubonSectorsUnreachableError';
  }
}
