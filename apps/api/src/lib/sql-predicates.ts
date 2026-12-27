/**
 * Shared SQL fragments for the two account partitions every read has to respect:
 * live accounts (not being removed) and the synthetic review-fixture
 * partition (`is_test_account`, H54). Aliases are code, never user input.
 */

/** `alias` must be a plain SQL identifier; the helpers interpolate it. */
function ident(alias: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) throw new Error(`Invalid SQL alias: ${alias}`);
  return alias;
}

/** H54: removing or anonymizing an account deletes its row, so the state alone says it is live. */
export function liveUserSql(alias = "u"): string {
  return `${ident(alias)}.account_state = 'active'`;
}

export function fixtureSideSql(alias: string, synthetic: boolean): string {
  return `${ident(alias)}.is_test_account = ${synthetic ? "true" : "false"}`;
}

export function sameFixtureSideSql(a: string, b: string): string {
  return `${ident(a)}.is_test_account = ${ident(b)}.is_test_account`;
}
