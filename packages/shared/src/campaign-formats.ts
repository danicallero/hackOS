/** #1420: the sizes a piece is made in, apart from the render contract because a design has them too. */
export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CampaignFormat {
  width: number;
  height: number;
  /** Pixels kept clear of platform chrome (story header and reply bar, TV overscan). */
  safe: SafeInsets;
}

const even = (inset: number): SafeInsets => ({
  top: inset,
  right: inset,
  bottom: inset,
  left: inset,
});

/**
 * Story and reel insets follow the area Instagram covers with its header and reply bar;
 * screens keep the 5 % title-safe margin of broadcast displays. A link preview keeps 48 px:
 * apps round its corners, X trims it to 2:1 (13.5 px off the top and the bottom), and a feed
 * shows it about 500 px wide, where 48 px are 20.
 */
export const CAMPAIGN_FORMATS = {
  "instagram-post": { width: 1080, height: 1350, safe: even(80) },
  square: { width: 1080, height: 1080, safe: even(80) },
  story: { width: 1080, height: 1920, safe: { top: 250, right: 80, bottom: 340, left: 80 } },
  "x-landscape": { width: 1600, height: 900, safe: { top: 60, right: 80, bottom: 60, left: 80 } },
  screen: { width: 1920, height: 1080, safe: { top: 54, right: 96, bottom: 54, left: 96 } },
  "screen-vertical": {
    width: 1080,
    height: 1920,
    safe: { top: 96, right: 54, bottom: 96, left: 54 },
  },
  "link-preview": { width: 1200, height: 627, safe: even(48) },
} as const satisfies Record<string, CampaignFormat>;

export type CampaignFormatId = keyof typeof CAMPAIGN_FORMATS;

export const CAMPAIGN_FORMAT_IDS = Object.keys(CAMPAIGN_FORMATS) as [
  CampaignFormatId,
  ...CampaignFormatId[],
];
