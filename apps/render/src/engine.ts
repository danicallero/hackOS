import type { CampaignRenderOutput } from "@hackos/shared/campaign-render";

export interface EngineJob {
  /** A folder holding the composition as `index.html`; the engine may write inside it. */
  projectDir: string;
  output: CampaignRenderOutput;
  outPath: string;
  stillAtSeconds: number;
}

/** #1420: what the rest of hackOS sees of a render engine; HyperFrames is the first one. */
export interface RenderEngine {
  name: string;
  version: string;
  render(job: EngineJob, signal: AbortSignal): Promise<void>;
}
