import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type { CampaignEmail, CampaignEmailContent } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { expect } from "vitest";
import type { useTestApp } from "../helpers.js";
import { deliveryWorld } from "./delivery-fixtures.js";
import type { Headers } from "./render-fixtures.js";

export const mail = (change: Partial<CampaignEmailContent> = {}): CampaignEmailContent => ({
  subject: "Applications are open",
  preheader: null,
  format: "markdown",
  body: "Come and build something.",
  ...change,
});

/** Nobody is a mentor unless a test makes them one. */
export const MENTORS: CampaignAudience = {
  version: 1,
  include: [{ type: "attendance", kinds: ["mentor"] }],
  exclude: [],
};

export function emailWorld(getApp: ReturnType<typeof useTestApp>) {
  const world = deliveryWorld(getApp);
  const { call, producerWithPiece, createApprover, uploaded, create, approve } = world;

  const save = (
    headers: Headers,
    path: string,
    email: Partial<Record<Language, CampaignEmailContent | null>>,
    basedOn = 1,
    audience?: CampaignAudience,
  ) => call(headers, "PATCH", path, { basedOn, email, audience });

  /** A draft with an image, and `email` and its audience saved as its revision 2. */
  async function withEmail(
    email?: (assetId: number) => CampaignEmail,
    audience: CampaignAudience | null = MENTORS,
  ) {
    const context = { ...(await producerWithPiece()), ...(await createApprover()) };
    const { headers, id } = context;
    const file = await uploaded(headers, id);
    const { id: deliveryId } = await create(headers, id, [file.id], "email");
    const path = `/${id}/deliveries/${deliveryId}`;
    const content = email?.(file.id) ?? {
      es: mail({ subject: "Inscripciones abiertas", body: `Hola\n\n![Cartel](asset:${file.id})` }),
    };
    const saved = await call(headers, "PATCH", path, { basedOn: 1, email: content, audience });
    expect(saved.statusCode, saved.body).toBe(200);
    return { ...context, file, path, deliveryId, content };
  }

  async function withApprovedEmail(
    email?: (assetId: number) => CampaignEmail,
    audience?: CampaignAudience,
  ) {
    const context = await withEmail(email, audience);
    const res = await approve(context.approverHeaders, context.path, 2);
    expect(res.statusCode, res.body).toBe(200);
    return context;
  }

  const preview = (headers: Headers, path: string, body: Record<string, unknown> = {}) =>
    call(headers, "POST", `${path}/email-preview`, { language: "es", ...body });

  /** As a mail client does: no session and no edition. */
  async function open(url: string) {
    const app = await getApp();
    return app.inject({ method: "GET", url: new URL(url).pathname });
  }

  return { ...world, save, withEmail, withApprovedEmail, preview, open };
}
