import type { CampaignRenderOutput } from "@hackos/shared/campaign-render";

/** Frames per second of every video, and so the moments the lab can hold. */
export const VIDEO_FPS = 30;

export interface EngineJob {
  /** A folder holding the composition as `index.html`; the engine may write inside it. */
  projectDir: string;
  output: CampaignRenderOutput;
  outPath: string;
  stillAtSeconds: number;
  /** Takes the engine's own output instead of the terminal: how much of the render is done. */
  onProgress?: (percent: number) => void;
  /** The caller already limits how many renders run at once, so the engine must not queue them. */
  parallel?: boolean;
}

/** The signal stopped the render; `survivors` are the PIDs that could not be ended. */
export class EngineStoppedError extends Error {
  constructor(
    message: string,
    readonly survivors: readonly number[],
  ) {
    super(message);
  }
}

/** #1420: what the rest of hackOS sees of a render engine; HyperFrames is the first one. */
export interface RenderEngine {
  name: string;
  version: string;
  render(job: EngineJob, signal: AbortSignal): Promise<void>;
}
