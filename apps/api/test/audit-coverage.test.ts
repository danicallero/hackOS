import { resolve } from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import type { App } from "../src/app.js";
import { buildTestApp } from "./helpers.js";

/**
 * H53: a route that changes something either reaches `audit()` or is here with its reason.
 * It follows the calls of each handler, so it sees that a route can audit, not that every branch does.
 */
const NOT_AUDITED: Record<string, readonly string[]> = {
  "reads only, or builds an answer": [
    "POST /api/applications/confirm/status",
    "POST /api/applications/duplicate-merges/lookup",
    "POST /api/logistics/people/search",
    "POST /api/accreditation/lookup",
    "POST /api/accreditation/lookup-user",
    "POST /api/presence/lookup",
    "POST /api/enterprises/:id/queue-groups/preview-merge",
    "POST /api/statistics/query",
    "POST /api/me/projects/:id/github/install",
    "POST /api/me/github/authorize",
    "POST /api/schedule/translate",
    "POST /api/announcements/translate",
    "POST /api/translations/suggest",
    "POST /api/campaigns/:id/audience/count",
    "POST /api/campaigns/:id/deliveries/:deliveryId/email-preview",
    "POST /api/campaigns/:id/pieces/:pieceId/preview",
    "POST /api/campaigns/templates/:templateId/preview",
  ],
  "a person's own content, drafts and account": [
    "PUT /api/applications/:id/response",
    "POST /api/applications/:applicationId/upload/:fieldKey",
    "POST /api/form-libraries/:id/proposals",
    "POST /api/me/projects/:id/uploads",
    "POST /api/me/diary/scan",
    "PATCH /api/me/diary/:entryId",
    "DELETE /api/me/diary/:entryId",
    "POST /api/me/public-profile/cv",
    "DELETE /api/me/github",
    "POST /api/helpdesk/requests",
    "PATCH /api/helpdesk/requests/:id",
    "POST /api/helpdesk/requests/:id/cancel",
  ],
  // Approving, sending, publishing, canceling and deleting are audited.
  "work on a campaign before anything goes out": [
    "POST /api/campaigns",
    "POST /api/campaigns/starters/:starter",
    "POST /api/campaigns/:id/copy",
    "PATCH /api/campaigns/:id",
    "POST /api/campaigns/:id/pieces",
    "PATCH /api/campaigns/:id/pieces/:pieceId",
    "POST /api/campaigns/:id/pieces/:pieceId/versions",
    "POST /api/campaigns/:id/pieces/:pieceId/archive",
    "POST /api/campaigns/:id/pieces/:pieceId/restore",
    "POST /api/campaigns/:id/assets",
    "POST /api/campaigns/:id/assets/:assetId/archive",
    "POST /api/campaigns/:id/assets/:assetId/restore",
    "POST /api/campaigns/:id/pieces/:pieceId/versions/:number/renders",
    "POST /api/campaigns/:id/renders/:renderId/cancel",
    "POST /api/campaigns/deliveries",
    "POST /api/campaigns/:id/deliveries",
  ],
  "only brings forward work that audits what it changes": ["POST /api/campaigns/channels/webhook"],
  "a person's own reading state, preferences and devices": [
    "PATCH /api/me/ui-prefs",
    "PUT /api/me/live-activities/device",
    "PUT /api/me/live-activities/sessions",
    "DELETE /api/me/live-activities/sessions",
    "POST /api/me/live-activities/dismissals/reopen",
    "PUT /api/me/live-activities/preferences",
    "POST /api/announcements/:id/read",
    "POST /api/me/notifications/:id/read",
    "POST /api/me/notifications/:id/unread",
    "DELETE /api/me/notifications/:id",
    "PUT /api/me/local-reminders",
    "POST /api/me/push-tokens",
    "POST /api/me/push-tokens/unregister",
    "POST /api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
    "DELETE /api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier/:serialNumber",
  ],
  "who has a judging page open, gone in seconds": [
    "POST /api/queue/entries/:entryId/session",
    "DELETE /api/queue/entries/:entryId/session",
  ],
  // A dismissal only stops a suggestion.
  suggestions: [
    "POST /api/projects/form/libraries/:id/manage/duplicates/dismiss",
    "POST /api/applications/:applicationId/libraries/:id/manage/duplicates/dismiss",
    "POST /api/helpdesk/topics/duplicates/dismiss",
    "POST /api/universities/duplicates/dismiss",
    "POST /api/degrees/duplicates/dismiss",
    "POST /api/translations/reviewed",
  ],
  "a name for a company's own use": ["PATCH /api/enterprises/:id/stand-tags/:tagId"],
  "audited by the module of each text, out of sight here": ["POST /api/translations/approve"],
  "only answers with an address": [
    "POST /api/me/discord/connect",
    "POST /api/discord/interactions",
  ],
  "venue screens": ["PATCH /api/tv/mode", "DELETE /api/tv/mode", "PATCH /api/tv/config"],
  "technical reports": ["POST /api/telemetry/refetch-storm", "POST /api/wallet/apple/v1/log"],
};

const MUTATIONS = ["post", "put", "patch", "delete"];
const API = resolve(import.meta.dirname, "..");

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether the handler of `POST /api/rooms` reaches `audit()` or `auditMany()`. */
function routesReachingAudit(): (route: string) => boolean {
  const config = ts.getParsedCommandLineOfConfigFile(
    resolve(API, "tsconfig.json"),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  if (!config) throw new Error("tsconfig.json not readable");
  const inSource = (file: string) => file.startsWith(`${API}/src/`);
  const program = ts.createProgram(config.fileNames.filter(inSource), config.options);
  const checker = program.getTypeChecker();
  const known = new Map<ts.Node, boolean>();

  const declarationOf = (name: ts.Identifier): ts.Declaration | undefined => {
    const symbol = checker.getSymbolAtLocation(name);
    if (!symbol) return undefined;
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    return target.declarations?.[0];
  };
  const isCallable = (node: ts.Declaration) =>
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    (ts.isVariableDeclaration(node) &&
      node.initializer !== undefined &&
      (ts.isArrowFunction(node.initializer) || ts.isCallExpression(node.initializer)));

  const isAudit = (declaration: ts.Declaration) =>
    declaration.getSourceFile().fileName === `${API}/src/lib/audit.ts` &&
    ts.isFunctionDeclaration(declaration) &&
    /^audit(?:Many)?$/.test(declaration.name?.text ?? "");

  function reaches(node: ts.Node): boolean {
    const cached = known.get(node);
    if (cached !== undefined) return cached;
    known.set(node, false);
    const visit = (child: ts.Node): boolean => {
      if (ts.isIdentifier(child)) {
        const declaration = declarationOf(child);
        if (declaration && declaration !== node && inSource(declaration.getSourceFile().fileName)) {
          if (isAudit(declaration)) return true;
          if (isCallable(declaration) && reaches(declaration)) return true;
        }
      }
      return ts.forEachChild(child, visit) ?? false;
    };
    const found = ts.forEachChild(node, visit) ?? false;
    known.set(node, found);
    return found;
  }

  /** An address put together in code, as a pattern of what it can be. */
  function addressOf(node: ts.Expression): string {
    if (ts.isStringLiteralLike(node)) return escaped(node.text);
    if (ts.isConditionalExpression(node))
      return `(?:${addressOf(node.whenTrue)}|${addressOf(node.whenFalse)})`;
    if (ts.isTemplateExpression(node))
      return node.templateSpans.reduce(
        (address, span) => address + addressOf(span.expression) + escaped(span.literal.text),
        escaped(node.head.text),
      );
    const declaration = ts.isIdentifier(node) ? declarationOf(node) : undefined;
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer)
      return addressOf(declaration.initializer);
    // A parameter: a whole path when it is called so, one segment otherwise.
    return ts.isIdentifier(node) && node.text === "path" ? ".+" : "[^/]+";
  }

  const exact = new Map<string, boolean>();
  const built: { pattern: RegExp; audited: boolean }[] = [];
  const collect = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const [url] = node.arguments;
      const handler = node.arguments.at(-1);
      const method = node.expression.name.text;
      // `map.delete(key)` has one argument; a route has its options or its handler too.
      if (MUTATIONS.includes(method) && url && handler && url !== handler) {
        const named = ts.isIdentifier(handler) ? declarationOf(handler) : undefined;
        const audited = reaches(named ?? handler);
        const verb = method.toUpperCase();
        if (ts.isStringLiteralLike(url)) exact.set(`${verb} ${url.text}`, audited);
        else built.push({ pattern: new RegExp(`^${verb} ${addressOf(url)}$`), audited });
      }
    }
    ts.forEachChild(node, collect);
  };
  for (const file of program.getSourceFiles()) if (inSource(file.fileName)) collect(file);
  return (route) => {
    const known = exact.get(route);
    if (known !== undefined) return known;
    const matches = built.filter(({ pattern }) => pattern.test(route));
    return matches.length > 0 && matches.every(({ audited }) => audited);
  };
}

let app: App | undefined;
afterAll(async () => {
  await app?.close();
});

describe("audit coverage (H53)", () => {
  it("audits every route that changes something, or says why not", async () => {
    app = await buildTestApp();
    const mutating = [
      ...new Set(
        app.routePolicyLedger
          .filter(({ method }) => MUTATIONS.includes(method.toLowerCase()))
          .map(({ method, url }) => `${method} ${url}`),
      ),
    ];
    const reachesAudit = routesReachingAudit();
    const exempt = Object.values(NOT_AUDITED).flat();
    const silent = mutating.filter((route) => !reachesAudit(route));
    // Audit it, or add it above under its reason.
    expect(silent.filter((route) => !exempt.includes(route))).toEqual([]);
    // Audited or gone: take it out of the list.
    expect(exempt.filter((route) => !silent.includes(route))).toEqual([]);
  }, 60_000);

  it("does not document an entry for a route that never leaves one", async () => {
    app ??= await buildTestApp();
    await app.ready();
    const { paths } = app.swagger() as {
      paths: Record<string, Record<string, { description?: string }>>;
    };
    const claims = Object.values(NOT_AUDITED)
      .flat()
      .filter((route) => {
        const [method, url] = route.split(" ") as [string, string];
        const path = url.replace(/:(\w+)/g, "{$1}");
        const description = paths[path]?.[method.toLowerCase()]?.description ?? "";
        return /(?<!\bnot )\baudit(?:ed|s)\b/i.test(description);
      });
    expect(claims).toEqual([]);
  });
});
