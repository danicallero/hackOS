import { sponsorShareKey } from "@hackos/shared/applications";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { PoolClient } from "pg";
import type { z } from "zod";
import type { Queryable } from "../../db/pool.js";
import { pool, withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { requireAnyCapability, requireCapability } from "../../lib/capabilities.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../lib/errors.js";
import { idempotencyGuard } from "../../lib/idempotency.js";
import { routeAccessConfig as routeAccess } from "../../lib/route-policy.js";
import { currentEventKey } from "../event/context.js";
import { syncFieldLibraries } from "../form-libraries/service.js";
import {
  lockRoleGraph,
  type RoleGraphClient,
  requireRoleAssignmentAuthorityMany,
} from "../identity/role-authority.js";
import { grantedRoleNameSql } from "./granted-role.js";
import { activeLateGrant, lateGrantedFormIds } from "./late-grants.js";
import type { TemplateField } from "./schemas.js";
import {
  createApplicationSchema,
  fieldsReferenceKnownSections,
  idParamSchema,
  updateApplicationSchema,
} from "./schemas.js";
import {
  anonymousRetentionConfiguration,
  isInvitedParticipant,
  isWindowOpen,
  normalizeTemplateForStorage,
} from "./service.js";

/** H8/H11: 404s if any of `roleIds` doesn't reference a real role. */
async function assertRolesExist(client: Queryable, roleIds: number[]): Promise<void> {
  if (roleIds.length === 0) return;
  const unique = [...new Set(roleIds)];
  const { rows } = await client.query(`SELECT id FROM roles WHERE id = ANY($1)`, [unique]);
  if (rows.length !== unique.length) {
    const found = new Set(rows.map((r) => r.id as number));
    const missing = unique.filter((id) => !found.has(id));
    throw new NotFoundError("Role not found", { roleIds: missing });
  }
}

/**
 * H8/H11: configuring a form to grant role X on confirmation is functionally
 * equivalent to being able to hand X to anyone who gets confirmed through it
 * — so it's gated by the exact same multi-role hierarchy + capability-
 * content authority that direct role assignment uses (routes/roles.ts), not
 * merely applications:manage. Rejects the whole request (throws on the first
 * failing role) rather than applying any grants partially. Assumes
 * assertRolesExist already confirmed every id is real.
 */
async function assertActorCanGrantRoles(
  client: RoleGraphClient,
  actorId: number,
  roleIds: number[],
): Promise<void> {
  if (roleIds.length === 0) return;
  const unique = [...new Set(roleIds)];
  const { rows } = await client.query(`SELECT id, position FROM roles WHERE id = ANY($1)`, [
    unique,
  ]);
  await requireRoleAssignmentAuthorityMany(
    client,
    actorId,
    (rows as { id: number; position: number }[]).map((row) => ({
      id: Number(row.id),
      position: Number(row.position),
    })),
  );
}

/** H8/H11: replaces the full set of roles a form grants on confirmation. */
async function replaceGrantedRoles(
  client: Queryable,
  applicationId: number,
  roleIds: number[],
): Promise<void> {
  await client.query(`DELETE FROM application_grants_roles WHERE application_id = $1`, [
    applicationId,
  ]);
  if (roleIds.length > 0) {
    await client.query(
      `INSERT INTO application_grants_roles (application_id, role_id)
       SELECT $1, unnest($2::int[])`,
      [applicationId, [...new Set(roleIds)]],
    );
  }
}

type UpdateBody = z.infer<typeof updateApplicationSchema>;
type FormSections = NonNullable<UpdateBody["sections"]>;

interface CurrentForm {
  attendance_kind: string;
  has_confirmed_responses: boolean;
  template: TemplateField[];
  sections: FormSections | null;
  current_form_version: number | null;
  grants_role_ids: number[];
}

interface SchemaPlan {
  changed: boolean;
  template: TemplateField[];
  sections: FormSections;
  version: number;
}

type ColumnPatch = readonly [column: string, value: unknown, cast?: string];

/** Body keys that map one-to-one onto a column; `null` clears nullable ones. */
const PLAIN_COLUMNS = [
  "name",
  "description",
  "open_at",
  "close_at",
  "capacity",
  "confirmation_window_hours",
  "ask_shirt_size",
  "ask_food_intolerances",
  "waitlist_enabled",
  "attendance_kind",
] as const satisfies readonly (keyof UpdateBody)[];

function assertUpdateAllowed(b: UpdateBody, current: CurrentForm): void {
  if (
    b.attendance_kind !== undefined &&
    b.attendance_kind !== current.attendance_kind &&
    current.has_confirmed_responses
  ) {
    throw new ConflictError("Attendance kind is locked after the first confirmation");
  }
  const schemaChanged = b.template !== undefined || b.sections !== undefined;
  if (!schemaChanged && b.field_renames?.length) {
    throw new ConflictError("Field renames require a template update");
  }
}

async function planSchemaChange(
  client: Queryable,
  applicationId: number,
  b: UpdateBody,
  current: CurrentForm,
): Promise<SchemaPlan> {
  const currentVersion = Number(current.current_form_version ?? 1);
  if (b.template === undefined && b.sections === undefined) {
    return {
      changed: false,
      template: current.template,
      sections: current.sections ?? [],
      version: currentVersion,
    };
  }
  const template = await syncFieldLibraries(
    client,
    applicationId,
    normalizeTemplateForStorage(b.template ?? current.template),
    b.library_deletions,
  );
  const sections = b.sections ?? current.sections ?? [];
  if (!fieldsReferenceKnownSections(template, sections)) {
    throw new BadRequestError(
      "Every field's section_key or after_section_key must reference a defined section",
    );
  }
  return { changed: true, template, sections, version: currentVersion + 1 };
}

function columnPatches(b: UpdateBody, plan: SchemaPlan): ColumnPatch[] {
  const patches: ColumnPatch[] = [];
  for (const column of PLAIN_COLUMNS) {
    if (b[column] !== undefined) patches.push([column, b[column] ?? null]);
  }
  if (plan.changed) {
    patches.push(
      ["template", JSON.stringify(plan.template), "::jsonb"],
      ["sections", JSON.stringify(plan.sections), "::jsonb"],
      ["current_form_version", plan.version],
    );
  }
  if (b.review_hidden_fields !== undefined) {
    patches.push(["review_hidden_fields", [...new Set(b.review_hidden_fields)], "::text[]"]);
  }
  return patches;
}

async function authorizeRoleGrants(
  client: PoolClient,
  actorId: number,
  roleIds: number[],
): Promise<void> {
  if (roleIds.length === 0) return;
  await lockRoleGraph(client);
  await assertRolesExist(client, roleIds);
  await assertActorCanGrantRoles(client, actorId, roleIds);
}

function assertRenamesCompatible(
  renames: { from: string; to: string }[],
  previous: TemplateField[],
  next: TemplateField[],
): void {
  const previousKinds = new Map(previous.map((field) => [field.key, field.kind]));
  const nextKinds = new Map(next.map((field) => [field.key, field.kind]));
  const seenSources = new Set<string>();
  const seenTargets = new Set<string>();
  for (const rename of renames) {
    const incompatible =
      rename.from === rename.to ||
      seenSources.has(rename.from) ||
      seenTargets.has(rename.to) ||
      !previousKinds.has(rename.from) ||
      nextKinds.has(rename.from) ||
      previousKinds.get(rename.from) !== nextKinds.get(rename.to);
    if (incompatible) {
      throw new ConflictError("Field rename is not compatible with the existing form", {
        from: rename.from,
        to: rename.to,
      });
    }
    seenSources.add(rename.from);
    seenTargets.add(rename.to);
  }
}

async function applyFieldRenames(
  client: Queryable,
  applicationId: number,
  renames: { from: string; to: string }[],
): Promise<void> {
  // Sources and targets are disjoint (assertRenamesCompatible), so every
  // rename can be applied to a response in one statement.
  await client.query(
    `WITH renames AS (
       SELECT * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[])
         AS t(from_key, to_key, from_share, to_share)
     )
     UPDATE application_responses ar
        SET responses = ar.responses || COALESCE((
          SELECT jsonb_object_agg(patch.key, patch.value)
            FROM renames rn
            CROSS JOIN LATERAL (
              SELECT rn.to_key AS key, ar.responses -> rn.from_key AS value
               WHERE NOT ar.responses ? rn.to_key
              UNION ALL
              SELECT rn.to_share, ar.responses -> rn.from_share
               WHERE NOT ar.responses ? rn.to_share
            ) patch
           WHERE ar.responses ? rn.from_key OR ar.responses ? rn.from_share
        ), '{}'::jsonb)
      WHERE ar.application_id = $1
        AND EXISTS (
          SELECT 1 FROM renames rn
           WHERE ar.responses ? rn.from_key OR ar.responses ? rn.from_share
        )`,
    [
      applicationId,
      renames.map((rename) => rename.from),
      renames.map((rename) => rename.to),
      renames.map((rename) => sponsorShareKey(rename.from)),
      renames.map((rename) => sponsorShareKey(rename.to)),
    ],
  );
}

async function recordFormVersion(
  client: Queryable,
  applicationId: number,
  actorId: number | null,
  plan: SchemaPlan,
): Promise<void> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO application_form_versions
       (application_id, version, template, sections, created_by)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     RETURNING id`,
    [
      applicationId,
      plan.version,
      JSON.stringify(plan.template),
      JSON.stringify(plan.sections),
      actorId,
    ],
  );
  const formVersion = rows[0];
  if (!formVersion) throw new Error("Application form version could not be created");
  // Submitted responses must retain the version they were evaluated
  // against. Drafts, however, are still being edited and must track
  // the new form so visible fields and upload validation agree.
  await client.query(
    `UPDATE application_responses
        SET application_form_version_id = $1
      WHERE application_id = $2 AND status = 'draft'`,
    [formVersion.id, applicationId],
  );
}

async function applySchemaChange(
  client: Queryable,
  applicationId: number,
  actorId: number | null,
  b: UpdateBody,
  current: CurrentForm,
  plan: SchemaPlan,
): Promise<void> {
  const renames = b.field_renames ?? [];
  if (renames.length > 0) {
    assertRenamesCompatible(renames, current.template, plan.template);
    await applyFieldRenames(client, applicationId, renames);
  }
  await recordFormVersion(client, applicationId, actorId, plan);
}

function updateAuditSnapshots(
  b: UpdateBody,
  current: CurrentForm,
  plan: SchemaPlan,
  nextRoleIds: number[] | undefined,
): { before: unknown; after: unknown } {
  const grants = nextRoleIds !== undefined;
  if (!plan.changed) {
    return {
      before: grants ? { grantsRoleIds: current.grants_role_ids } : undefined,
      after: { ...b, ...(grants ? { grants_role_ids: nextRoleIds } : {}) },
    };
  }
  return {
    before: {
      formVersion: Number(current.current_form_version ?? 1),
      anonymousRetention: anonymousRetentionConfiguration(current.template ?? []),
      ...(grants ? { grantsRoleIds: current.grants_role_ids } : {}),
    },
    after: {
      formVersion: plan.version,
      anonymousRetention: anonymousRetentionConfiguration(plan.template),
      ...(b.field_renames?.length ? { fieldRenames: b.field_renames } : {}),
      ...(grants ? { grantsRoleIds: nextRoleIds } : {}),
    },
  };
}

async function applyColumnPatches(
  client: Queryable,
  applicationId: number,
  patches: ColumnPatch[],
): Promise<void> {
  if (patches.length === 0) return;
  const assignments = patches.map(
    ([column, , cast = ""], index) => `${column} = $${index + 1}${cast}`,
  );
  const { rows } = await client.query(
    `UPDATE applications SET ${assignments.join(", ")} WHERE id = $${patches.length + 1} RETURNING id`,
    [...patches.map(([, value]) => value), applicationId],
  );
  if (!rows[0]) throw new NotFoundError("Application not found");
}

async function updateApplicationForm(
  client: PoolClient,
  applicationId: number,
  actorId: number,
  b: UpdateBody,
  columns: string,
) {
  const { rows } = await client.query(
    `SELECT ${columns} FROM applications WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
    [applicationId],
  );
  const current = rows[0] as CurrentForm | undefined;
  if (!current) throw new NotFoundError("Application not found");
  assertUpdateAllowed(b, current);

  const plan = await planSchemaChange(client, applicationId, b, current);
  const patches = columnPatches(b, plan);

  // grants_role_ids replaces the form's full role-grant set (H8, H11).
  // Omitted (undefined) leaves it unchanged; [] clears every grant.
  const nextRoleIds = b.grants_role_ids === undefined ? undefined : (b.grants_role_ids ?? []);
  await authorizeRoleGrants(client, actorId, nextRoleIds ?? []);

  if (patches.length === 0 && nextRoleIds === undefined) return current;
  await applyColumnPatches(client, applicationId, patches);
  if (nextRoleIds !== undefined) await replaceGrantedRoles(client, applicationId, nextRoleIds);
  if (plan.changed) await applySchemaChange(client, applicationId, actorId, b, current, plan);

  await audit(client, {
    actorId,
    entityType: "application",
    entityId: applicationId,
    action: "updated",
    changedFields: Object.keys(b),
    ...updateAuditSnapshots(b, current, plan, nextRoleIds),
  });
  const { rows: finalRows } = await client.query(
    `SELECT ${columns} FROM applications WHERE id = $1`,
    [applicationId],
  );
  return finalRows[0];
}

/**
 * H11 (APPLICATIONS_MANAGE): define application forms, open/close windows,
 * capacity. Plus the anonymous public read of open forms so a client can
 * render the template.
 */
export function registerAdminRoutes(app: FastifyInstance): void {
  const r = app.withTypeProvider<ZodTypeProvider>();

  const manageReviewOrDecide = [
    CAPABILITIES.APPLICATIONS_MANAGE,
    CAPABILITIES.APPLICATIONS_REVIEW,
    CAPABILITIES.APPLICATIONS_DECIDE,
  ] as const;
  const hasReturnedDraftAccess = async (applicationId: number, userId: number | null) => {
    if (userId == null) return false;
    const { rows } = await pool.query(
      `SELECT 1 FROM application_responses
        WHERE application_id = $1 AND user_id = $2 AND status = 'draft'
          AND allow_resubmit_after_close = true`,
      [applicationId, userId],
    );
    return rows.length > 0;
  };

  // H8/H11: grants_role_ids is a correlated-subquery column, not a stored
  // one — it aggregates application_grants_roles per form so callers get a
  // plain array without a second round trip.
  const GRANTS_ROLE_IDS_EXPR = `COALESCE(
        (SELECT array_agg(agr.role_id ORDER BY agr.role_id)
           FROM application_grants_roles agr WHERE agr.application_id = applications.id),
        ARRAY[]::integer[]
      ) AS grants_role_ids`;
  // H8: cheap boolean so the builder UI can warn that editing grants_role_ids
  // is not retroactive — roles are granted once at confirmation time, so a
  // form with any confirmed response already has grants "locked in" for it.
  const HAS_CONFIRMED_RESPONSES_EXPR = `EXISTS (
        SELECT 1 FROM application_responses ar
         WHERE ar.application_id = applications.id AND ar.status = 'confirmed'
      ) AS has_confirmed_responses`;
  // H8: replaces the retired static `type` column as the "is this a
  // participant/mentor/... form" answer — the NAME (no separate stored
  // category) of the form's highest-position granted role, or null if it
  // grants none. Derived from grants_role_ids so it can never drift from
  // what the form actually grants the way a separately-set `type` string
  // could.
  const GRANTED_ROLE_NAME_EXPR = grantedRoleNameSql("applications", "granted_role_name");
  const COLUMNS = `id, name, template, sections, description, open_at, close_at,
                   capacity, confirmation_window_hours, ask_shirt_size, ask_food_intolerances,
                   waitlist_enabled,
                   event_key, attendance_kind,
                   review_hidden_fields, current_form_version, created_at, ${GRANTS_ROLE_IDS_EXPR},
                   ${HAS_CONFIRMED_RESPONSES_EXPR}, ${GRANTED_ROLE_NAME_EXPR}`;

  // ── public: open forms with their template ──────────────────────────────────
  // A late invited participant (H10) can also discover/fetch a closed form —
  // the same bypass service.ts already grants them for saveDraft/submitResponse.
  r.get(
    "/api/public/applications",
    {
      config: routeAccess({ kind: "public", anonymousCategory: "public-content" }),
      schema: {
        summary: "List open application forms",
        description:
          "Anonymous read of every application form whose window is open (H11), OR the caller is authenticated and already invited or holds a late submission permit for the form (H10) — the bypass an admin/review capability would otherwise gate. `closed` summarizes (no template) the forms whose window has ended and that the caller cannot apply to.",
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM applications WHERE event_key = current_edition()`,
      );
      const invited = req.userId ? await isInvitedParticipant(pool, req.userId) : false;
      // One lookup for every closed form instead of one per form.
      const returnedDraftIds = new Set<number>();
      if (req.userId != null && !invited) {
        const closedIds = rows.filter((form) => !isWindowOpen(form)).map((form) => Number(form.id));
        if (closedIds.length > 0) {
          const { rows: drafts } = await pool.query(
            `SELECT DISTINCT application_id FROM application_responses
              WHERE application_id = ANY($1::int[]) AND user_id = $2 AND status = 'draft'
                AND allow_resubmit_after_close = true`,
            [closedIds, req.userId],
          );
          for (const draft of drafts) returnedDraftIds.add(Number(draft.application_id));
        }
      }
      const grantedIds =
        req.userId != null ? await lateGrantedFormIds(pool, req.userId) : new Set<number>();
      const open = rows
        .filter(
          (form) =>
            isWindowOpen(form) ||
            invited ||
            returnedDraftIds.has(Number(form.id)) ||
            grantedIds.has(Number(form.id)),
        )
        .map((form) =>
          grantedIds.has(Number(form.id))
            ? { ...form, late_grant: true, waitlist_enabled: false }
            : form,
        );
      const openIds = new Set(open.map((form) => form.id));
      const now = new Date();
      const closed = rows
        .filter((form) => !openIds.has(form.id) && form.close_at && form.close_at <= now)
        .map(({ id, name, granted_role_name, close_at }) => ({
          id,
          name,
          granted_role_name,
          close_at,
        }));
      return { applications: open, closed };
    },
  );

  r.get(
    "/api/public/applications/:id",
    {
      config: routeAccess({ kind: "public", anonymousCategory: "public-content" }),
      schema: {
        summary: "Get one open application form",
        description:
          "Anonymous read of a single form's template (H11), so a client can render it. 404 while the window is closed, unless the caller is an already-invited participant or holds a late submission permit (H10).",
        params: idParamSchema,
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM applications WHERE id = $1 AND event_key = current_edition()`,
        [req.params.id],
      );
      const found = rows[0];
      if (!found) throw new NotFoundError("Application not open");
      const lateGrant =
        req.userId != null ? await activeLateGrant(pool, req.params.id, req.userId) : undefined;
      if (!isWindowOpen(found) && !lateGrant) {
        const invited = req.userId ? await isInvitedParticipant(pool, req.userId) : false;
        if (!invited && !(await hasReturnedDraftAccess(req.params.id, req.userId))) {
          throw new NotFoundError("Application not open");
        }
      }
      // H10: a permit holder is not applying for a place on the waitlist.
      return lateGrant ? { ...found, late_grant: true, waitlist_enabled: false } : found;
    },
  );

  // ── manage (H11) ────────────────────────────────────────────────────────────
  r.get(
    "/api/applications",
    {
      preHandler: requireAnyCapability(...manageReviewOrDecide),
      config: routeAccess({
        kind: "capability",
        anyOf: manageReviewOrDecide,
      }),
      schema: {
        summary: "List every application form",
        description:
          "Staff read of all application forms regardless of window state (H11), including edition key and attendance classification, for management/review/decision workflows.",
      },
    },
    async () => {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM applications WHERE event_key = current_edition() ORDER BY id`,
      );
      return { applications: rows };
    },
  );

  r.get(
    "/api/applications/:id",
    {
      preHandler: requireAnyCapability(...manageReviewOrDecide),
      config: routeAccess({
        kind: "capability",
        anyOf: manageReviewOrDecide,
      }),
      schema: {
        summary: "Get one application form",
        description:
          "Staff read of a single form regardless of window state (H11), including its edition key and attendance classification. Includes `waitlist_enabled` (H11) and `has_confirmed_responses` (H8) — true once any response reached confirmed, meaning further `grants_role_ids` edits only affect future confirmations, not past ones.",
        params: idParamSchema,
      },
    },
    async (req) => {
      const { rows } = await pool.query(`SELECT ${COLUMNS} FROM applications WHERE id = $1`, [
        req.params.id,
      ]);
      if (!rows[0]) throw new NotFoundError("Application not found");
      return rows[0];
    },
  );

  r.post(
    "/api/applications",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_MANAGE), idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.APPLICATIONS_MANAGE }),
      schema: {
        summary: "Create an application form",
        description:
          "Defines a current-edition application form (H11): its attendance_kind (participant, mentor or staff), template, optional named sections that group template fields under a title/description, ungrouped fields positioned after a section with `after_section_key` (mutually exclusive with `section_key`, and both must reference a defined section), open/close window, capacity, confirmation window, whether it asks for a shirt size and/or dietary restrictions (H12, both off by default), the waitlist (`waitlist_enabled`: new submissions join it instead of applying for a place; a closed window still closes the form completely), and an optional `grants_role_ids` (H8) list of roles granted alongside ticket issuance when a response is confirmed. `grants_role_ids` is also the answer to 'what kind of application is this' — the legacy static `type` classification is retired; a returned form instead carries `granted_role_name`, derived live from the name of its highest-position granted role. Configuring a role into `grants_role_ids` is gated exactly like directly assigning that role (H8): the actor's highest assigned-role position must sit strictly above every requested role's position, and (unless they hold the wildcard) they must already possess every capability that role's own rows explicitly allow.",
        body: createApplicationSchema,
      },
    },
    async (req, reply) => {
      const b = req.body;
      const row = await withTransaction(async (client) => {
        let template = normalizeTemplateForStorage(b.template);
        const roleIds = b.grants_role_ids ?? [];
        if (roleIds.length > 0) {
          await lockRoleGraph(client);
          await assertRolesExist(client, roleIds);
          await assertActorCanGrantRoles(client, req.userId as number, roleIds);
        }
        const { rows } = await client.query(
          `INSERT INTO applications
             (name, template, sections, description, open_at, close_at, capacity,
              confirmation_window_hours, ask_shirt_size, ask_food_intolerances, current_form_version,
              event_key, attendance_kind, waitlist_enabled)
           VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, 1, $11, $12, $13)
           RETURNING id`,
          [
            b.name,
            JSON.stringify(template),
            JSON.stringify(b.sections),
            b.description ?? null,
            b.open_at ?? null,
            b.close_at ?? null,
            b.capacity ?? null,
            b.confirmation_window_hours,
            b.ask_shirt_size,
            b.ask_food_intolerances,
            await currentEventKey(client),
            b.attendance_kind,
            b.waitlist_enabled,
          ],
        );
        const applicationId = rows[0].id as number;
        template = await syncFieldLibraries(client, applicationId, template);
        await client.query(`UPDATE applications SET template=$2::jsonb WHERE id=$1`, [
          applicationId,
          JSON.stringify(template),
        ]);
        await client.query(
          `INSERT INTO application_form_versions
             (application_id, version, template, sections, created_by)
           VALUES ($1, 1, $2::jsonb, $3::jsonb, $4)`,
          [applicationId, JSON.stringify(template), JSON.stringify(b.sections), req.userId],
        );
        await replaceGrantedRoles(client, applicationId, roleIds);
        await audit(client, {
          actorId: req.userId,
          entityType: "application",
          entityId: applicationId,
          action: "created",
          after: {
            name: b.name,
            formVersion: 1,
            anonymousRetention: anonymousRetentionConfiguration(template),
            grantsRoleIds: roleIds,
          },
        });
        const { rows: finalRows } = await client.query(
          `SELECT ${COLUMNS} FROM applications WHERE id = $1`,
          [applicationId],
        );
        return finalRows[0];
      });
      reply.code(201);
      return row;
    },
  );

  r.patch(
    "/api/applications/:id",
    {
      preHandler: [requireCapability(CAPABILITIES.APPLICATIONS_MANAGE), idempotencyGuard],
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.APPLICATIONS_MANAGE }),
      schema: {
        summary: "Update an application form",
        description:
          "Partial update of a form's template (library fields receive owned catalog IDs; removing one requires its UUID in library_deletions and cascades its values), named sections grouping template fields, ungrouped fields positioned after a section with `after_section_key` (mutually exclusive with `section_key`; references are validated against the merged template and sections even for partial updates), window, capacity, shirt-size/dietary-restriction toggles (H11, H12), attendance_kind (locked once a response is confirmed), the standard review view's hidden answers (`review_hidden_fields`, H13), or the roles granted on confirmation (`grants_role_ids`, H8). When a template field key changes, `field_renames` can explicitly map the old key to the new key; existing response values and file-sharing consent are copied to the new key only when the field kind is unchanged, while the old keys remain available to historical form versions. Fields omitted from the body are left unchanged; passing `grants_role_ids` replaces the full set of granted roles for the form (an empty array clears every grant). Adding a role to `grants_role_ids` requires the same role-mutation authority (position hierarchy + capability possession, H8) as assigning that role directly.",
        params: idParamSchema,
        body: updateApplicationSchema,
      },
    },
    async (req) => {
      return withTransaction((client) =>
        updateApplicationForm(client, req.params.id, req.userId as number, req.body, COLUMNS),
      );
    },
  );

  r.delete(
    "/api/applications/:id",
    {
      preHandler: requireCapability(CAPABILITIES.APPLICATIONS_MANAGE),
      config: routeAccess({ kind: "capability", capability: CAPABILITIES.APPLICATIONS_MANAGE }),
      schema: {
        summary: "Delete an application form",
        description:
          "Hard-deletes a form and its response records, review rows, form versions, and confirmation tokens (H11). Anonymous retention records deliberately block deletion because they are an irreversible audit boundary.",
        params: idParamSchema,
      },
    },
    async (req, reply) => {
      await withTransaction(async (client) => {
        const { rows: appRows } = await client.query(
          `SELECT id FROM applications WHERE id = $1 AND event_key = current_edition() FOR UPDATE`,
          [req.params.id],
        );
        if (!appRows[0]) throw new NotFoundError("Application not found");
        const { rows: anonymousRefs } = await client.query(
          `SELECT 1 FROM anonymous_participant_fields WHERE application_id = $1 LIMIT 1`,
          [req.params.id],
        );
        if (anonymousRefs.length > 0) {
          throw new ConflictError(
            "Cannot delete a form referenced by an anonymous audit record; deactivate it instead",
            { code: "anonymous_audit_references" },
          );
        }
        const { rows: responseRows } = await client.query(
          `SELECT id, confirmation_token_id FROM application_responses WHERE application_id = $1 FOR UPDATE`,
          [req.params.id],
        );
        const responseIds = responseRows.map((row) => Number(row.id));
        if (responseIds.length > 0) {
          await client.query(`DELETE FROM applicant_reviews WHERE response_id = ANY($1::int[])`, [
            responseIds,
          ]);
          // A referral can point at a response from this form; clear it before
          // removing the target response without touching the other form.
          await client.query(
            `UPDATE application_responses SET referrer_application_id = NULL WHERE referrer_application_id = ANY($1::int[])`,
            [responseIds],
          );
          await client.query(`DELETE FROM application_responses WHERE id = ANY($1::int[])`, [
            responseIds,
          ]);
          const tokenIds = responseRows
            .map((row) => row.confirmation_token_id as number | null)
            .filter((value): value is number => value != null);
          if (tokenIds.length > 0) {
            await client.query(`DELETE FROM email_verification_tokens WHERE id = ANY($1::int[])`, [
              tokenIds,
            ]);
          }
        }
        await client.query(`DELETE FROM applications WHERE id = $1`, [req.params.id]);
        await audit(client, {
          actorId: req.userId,
          entityType: "application",
          entityId: req.params.id,
          action: "deleted",
          after: { deletedResponses: responseIds.length },
        });
      });
      reply.code(204);
      return null;
    },
  );
}
