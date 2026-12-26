/**
 * A share of a row that is only sometimes a row: beside its neighbours now, stacked at another text
 * size or width. Never `flex` there: React Native keeps the size the item had while stacked and
 * shares the row out from it, so the row overflows (#1997).
 */
export function rowShare(inRow: boolean, weight = 1) {
  return inRow ? { flexGrow: weight, width: 0 } : undefined;
}
