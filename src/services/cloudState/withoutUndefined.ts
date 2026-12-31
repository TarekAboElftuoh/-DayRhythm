/** Firestore rejects `undefined` at any depth. `FieldValue` sentinels and class instances pass through untouched. */
export function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.filter((v) => v !== undefined).map(withoutUndefined) as T;
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value as object).flatMap(([k, v]) => (v === undefined ? [] : [[k, withoutUndefined(v)]]))
  ) as T;
}
