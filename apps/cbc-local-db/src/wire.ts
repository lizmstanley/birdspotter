/**
 * JSON keeps every value PGlite returns except Date and bigint (an int8 past 2^53). A Date goes out as
 * `{ "$date": <epoch ms> }` and a bigint as `{ "$bigint": "<digits>" }`, so the app's client can rebuild
 * each. The app's `httpDbClient.ts` reads these tags; change both together.
 */
export const DATE_TAG = '$date';
export const BIGINT_TAG = '$bigint';

export function toWireJson(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key: string, json: unknown) {
    // JSON.stringify calls Date.toJSON before the replacer sees the value, so read the original.
    const original = this[key];
    if (original instanceof Date) return { [DATE_TAG]: original.getTime() };
    if (typeof original === 'bigint') return { [BIGINT_TAG]: original.toString() };
    return json;
  });
}
