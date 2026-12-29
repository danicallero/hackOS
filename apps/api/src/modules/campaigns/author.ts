import type { CampaignAuthor } from "@hackos/shared/campaigns";
import { liveUserSql } from "../../lib/sql-predicates.js";

export interface AuthorRow {
  has_author: boolean;
  author_name: string | null;
  author_surname: string | null;
}

export const AUTHOR_COLUMNS =
  "author.id IS NOT NULL AS has_author, author.name AS author_name, author.surname AS author_surname";

/** H54: no name from the moment the account is being removed. */
export const joinPerson = (alias: "author" | "approver", column: string) =>
  `LEFT JOIN users ${alias} ON ${alias}.id = ${column}
    AND ${liveUserSql(alias)}`;

export const joinAuthor = (table: "v" | "a" | "r" | "d" | "p" | "c") =>
  joinPerson("author", `${table}.created_by`);

export function presentAuthor(row: AuthorRow): CampaignAuthor | null {
  return row.has_author ? { name: row.author_name, surname: row.author_surname } : null;
}
