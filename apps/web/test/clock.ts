/**
 * When every test file starts. A date in a test would otherwise pass one day, and the test would
 * fail without any change. The clock keeps running.
 */
const shift = Date.parse("2026-12-15T10:00:00.000Z") - Date.now();

const RealDate = Date;
const shiftedNow = () => RealDate.now() + shift;
globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) =>
    Reflect.construct(target, args.length > 0 ? args : [shiftedNow()], newTarget),
  apply: () => new RealDate(shiftedNow()).toString(),
  get: (target, key) => (key === "now" ? shiftedNow : Reflect.get(target, key)),
});
