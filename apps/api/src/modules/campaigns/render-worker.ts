import type { CampaignDesign } from "@hackos/shared/campaign-design";
import type { CampaignRenderJob } from "@hackos/shared/campaign-render";
import { type CampaignBrandUse, campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import {
  type CampaignTemplateSpec,
  campaignPieceTemplate,
  campaignRevealedFacts,
} from "@hackos/shared/campaign-templates";
import type { CampaignPieceContent, CampaignPieceVariant } from "@hackos/shared/campaigns";
import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { editionClosedFromDatabase } from "../../lib/edition.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { ConflictError, ServiceUnavailableError } from "../../runtime/errors.js";
import { captureError } from "../../runtime/logging.js";
import { runWithRequestContext } from "../../runtime/request-context.js";
import { readBrandColors } from "../brand/colors.js";
import { emptyBrandSlots, readPieceBrand } from "../brand/files.js";
import { companiesOf, readCompanyLogos } from "./companies.js";
import { unpublishedFields } from "./public-results.js";
import { variantProblems } from "./render-check.js";
import {
  RenderFailure,
  renderRemotely,
  UNREACHABLE_WAIT_SECONDS,
  unavailable,
} from "./render-client.js";
import { RenderLost, type RenderTask, readImages, storeRender } from "./render-files.js";
import {
  announceRenders,
  cancelRendersOfClosedEditions,
  claimNextRender,
  failRender,
  type RenderLease,
  recordBrokenTry,
  recoverLostRenders,
  renewLease,
  requeueRender,
} from "./render-state.js";
import { missingRenderConfig } from "./renders.js";

const QUEUE = "campaign-renders";
const TICK_MS = 5_000;
/** How soon a cancel reaches the render worker, and how often progress is saved and sent. */
const RENEW_MS = 2_000;
/** Without a renewal in this time someone else may already have the render. */
const LEASE_LOST_MS = 45_000;

interface TaskRow extends RenderTask {
  templateId: string;
  templateVersion: number;
  content: CampaignPieceContent;
  design: CampaignDesign | null;
}

async function readTask(lease: RenderLease): Promise<TaskRow> {
  const { rows } = await pool.query<TaskRow>(
    `SELECT r.id, r.campaign_id AS "campaignId", r.language, r.format, r.output,
            p.name AS "pieceName", v.number AS version, v.template_id AS "templateId",
            v.template_version AS "templateVersion", v.content, v.design
       FROM campaign_renders r
       JOIN campaign_piece_versions v ON v.id = r.version_id
       JOIN campaign_pieces p ON p.id = v.piece_id
      WHERE r.id = $1 AND r.lease_token = $2`,
    [lease.id, lease.token],
  );
  if (!rows[0]) throw new RenderLost("The render is not this worker's any more");
  return rows[0];
}

const giveUp = (reason: ConstructorParameters<typeof RenderFailure>[1], message: string) =>
  new RenderFailure("give_up", reason, message);

function templateFor({ templateId, templateVersion, design }: TaskRow): CampaignTemplateSpec {
  const template = campaignPieceTemplate(templateId, design);
  if (template?.version === templateVersion) return template;
  throw giveUp(ERROR_REASONS.CAMPAIGN_TEMPLATE_CHANGED, "The template changed in the queue");
}

/** What was true when the render was asked for may not be when its turn comes. */
async function assertStillRenderable(
  { campaignId }: TaskRow,
  template: CampaignTemplateSpec,
  variant: CampaignPieceVariant,
): Promise<void> {
  const problems = await variantProblems(pool, { campaignId, template }, variant);
  if (problems.length === 0) return;
  const isHidden = problems.some(({ reason }) => reason === "not_public");
  throw isHidden
    ? giveUp(ERROR_REASONS.CAMPAIGN_NAME_NOT_PUBLIC, "It tells a name that is not public")
    : giveUp(ERROR_REASONS.CAMPAIGN_RENDER_REFUSED, "The version is not valid any more");
}

async function brandFor(
  template: CampaignTemplateSpec,
  drawn: CampaignBrandUse,
): Promise<Record<string, string>> {
  const slots = campaignBrandSlots(template.id, drawn);
  const empty = await emptyBrandSlots(pool, slots);
  if (empty.length > 0) {
    throw giveUp(ERROR_REASONS.CAMPAIGN_BRAND_MISSING, `The brand lacks ${empty.join(", ")}`);
  }
  return readPieceBrand(slots);
}

/** The render keeps with the file whether its result was public when it was made (H60). */
async function statementsOf(template: CampaignTemplateSpec, { fields }: CampaignPieceVariant) {
  const hidden = await unpublishedFields(pool, template, fields);
  const isResultHidden = hidden.some(({ fact }) => fact === "winners");
  const confirmedPublic = campaignRevealedFacts(template, fields).filter(
    (fact) => fact !== "winners" || !isResultHidden,
  );
  return {
    ...(confirmedPublic.length > 0 && { confirmedPublic }),
    ...(isResultHidden && { notPublicYet: ["winners" as const] }),
  };
}

/** The logos can change while the piece waits, like the files of the brand. */
async function logosFor(
  template: CampaignTemplateSpec,
  { format }: TaskRow,
  variant: CampaignPieceVariant,
) {
  try {
    const companies = await companiesOf(pool, template, format, variant);
    return {
      logos: await readCompanyLogos(template, companies ?? []),
      companies: companies?.map(({ logoUrl }) => logoUrl) ?? null,
    };
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    const { code } = error.details as { code: ErrorReason };
    throw giveUp(code, error.message);
  }
}

async function jobFor(
  task: TaskRow,
): Promise<{ job: CampaignRenderJob; companies: string[] | null }> {
  const template = templateFor(task);
  const variant = task.content[task.language] ?? { fields: {}, images: {} };
  await assertStillRenderable(task, template, variant);
  const { language: locale, format, output, design } = task;
  const { fields, images } = variant;
  const { logos, companies } = await logosFor(template, task, variant);
  const job = {
    request: {
      ...{ template: template.id, format, locale, output, fields },
      ...(design && { design }),
      ...(await statementsOf(template, variant)),
    },
    images: { ...(await readImages(images)), ...logos },
    colors: await readBrandColors(pool),
    brand: await brandFor(template, { format, fields, images: Object.keys(images), design }),
  };
  return { job, companies };
}

/** Holds a render while it is made, and calls `onLost` as soon as it is someone else's. */
class LeaseKeeper {
  private percent: number | null = null;
  private saved: number | null = null;
  private renewedAt = Date.now();
  private renewing: Promise<void> | null = null;
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly lease: RenderLease,
    private readonly onLost: () => void,
  ) {
    this.timer = setInterval(() => this.renew(), RENEW_MS);
  }

  /** The first one, sent when the piece is accepted, is saved at once; the rest on the clock. */
  report(percent: number): void {
    const isFirst = this.percent === null;
    this.percent = percent;
    if (isFirst) this.renew();
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    await this.renewing;
  }

  private renew(): void {
    this.renewing ??= this.renewOnce().finally(() => {
      this.renewing = null;
    });
  }

  private async renewOnce(): Promise<void> {
    const { percent } = this;
    try {
      if (!(await renewLease(this.lease, percent))) {
        this.onLost();
        return;
      }
      this.renewedAt = Date.now();
      if (percent === this.saved) return;
      this.saved = percent;
      await announceRenders([this.lease.id]);
    } catch (err) {
      const isOver = editionClosedFromDatabase(err) !== null;
      if (isOver || Date.now() - this.renewedAt > LEASE_LOST_MS) this.onLost();
      if (!isOver) captureError("worker", err, { queue: QUEUE, renderId: this.lease.id });
    }
  }
}

/** The piece is not to blame for the storage being out of reach, so it waits like the rest. */
function asRenderFailure(error: unknown, lease: RenderLease): unknown {
  if (!(error instanceof ServiceUnavailableError)) return error;
  captureError("worker", error, { queue: QUEUE, renderId: lease.id });
  return unavailable(error.message, UNREACHABLE_WAIT_SECONDS);
}

async function recordFailure(lease: RenderLease, error: unknown): Promise<void> {
  if (!(error instanceof RenderFailure)) {
    captureError("worker", error, { queue: QUEUE, renderId: lease.id });
    await recordBrokenTry(lease, ERROR_REASONS.CAMPAIGN_RENDER_FAILED);
    return;
  }
  const { next, reason, waitSeconds } = error;
  if (next === "wait") {
    await requeueRender(lease, { seconds: waitSeconds, reason });
    return;
  }
  const final = reason ?? ERROR_REASONS.CAMPAIGN_RENDER_FAILED;
  // The message names fields at most, never what they say.
  captureError("worker", error, { queue: QUEUE, renderId: lease.id, reason: final });
  await (next === "retry" ? recordBrokenTry(lease, final) : failRender(lease, final));
}

/** False when the render worker or the storage cannot take anything now, so asking for the next is useless. */
async function runRender(lease: RenderLease, stopping?: AbortSignal): Promise<boolean> {
  const lost = new AbortController();
  const keeper = new LeaseKeeper(lease, () => lost.abort());
  try {
    const task = await readTask(lease);
    const { job, companies } = await jobFor(task);
    await renderRemotely(job, {
      signal: AbortSignal.any([lost.signal, ...(stopping ? [stopping] : [])]),
      onProgress: (percent) => keeper.report(percent),
      receive: async (made, bytes) => {
        if (made.template.version !== task.templateVersion) {
          throw giveUp(
            ERROR_REASONS.CAMPAIGN_TEMPLATE_CHANGED,
            "The render worker has another version of the template",
          );
        }
        await storeRender(lease, task, { ...made, companies }, bytes);
      },
    });
    await keeper.stop();
    await announceRenders([lease.id]);
    return true;
  } catch (error) {
    await keeper.stop();
    if (lost.signal.aborted || error instanceof RenderLost) return true;
    if (stopping?.aborted) {
      await requeueRender(lease, { seconds: 0, reason: null });
      return false;
    }
    const failure = asRenderFailure(error, lease);
    await recordFailure(lease, failure);
    return !(failure instanceof RenderFailure && failure.next === "wait");
  }
}

/**
 * One tick: renders what is waiting, one after another, until there is nothing else or the
 * render worker is taken. `stopping` hands the one in course back, for another worker to take.
 */
export async function processCampaignRenders(stopping?: AbortSignal): Promise<void> {
  for (;;) {
    await cancelRendersOfClosedEditions();
    await recoverLostRenders();
    if (stopping?.aborted || missingRenderConfig().length > 0) return;
    const lease = await claimNextRender();
    if (!lease) return;
    const canContinue = await runWithRequestContext({ edition: lease.eventKey }, () =>
      runRender(lease, stopping),
    );
    if (!canContinue) return;
  }
}

registerWorker(QUEUE, (_job, _token, signal) => processCampaignRenders(signal));

export async function scheduleCampaignRenders(): Promise<void> {
  if (config.isTest) return;
  await getQueue(QUEUE).add(
    QUEUE,
    {},
    { repeat: { every: TICK_MS }, jobId: QUEUE, removeOnComplete: true, removeOnFail: true },
  );
}
