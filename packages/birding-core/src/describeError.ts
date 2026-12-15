import { AudubonCircleListError, EbirdRequestError, InatRequestError } from './errors.ts';

export function describeError(err: unknown): string {
  if (err instanceof EbirdRequestError || err instanceof InatRequestError) return `${err.message} (HTTP ${err.status})`;
  if (err instanceof AudubonCircleListError && err.status !== null) return `${err.message} (HTTP ${err.status})`;
  return err instanceof Error ? err.message : String(err);
}
