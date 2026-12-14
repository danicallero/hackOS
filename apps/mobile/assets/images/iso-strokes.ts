/**
 * The centre lines of `iso.svg`'s tracks and the nodes they end in, so the mark can be drawn like a
 * circuit: the rim and the tower in one line, then the inner tracks from the outside in. Times are in
 * milliseconds. Brand artwork: see BRANDING.md. Update when the SVG changes.
 */
export const ISO_VIEWBOX = { width: 431.4, height: 378 };
export const ISO_TRACK_WIDTH = 11.5;
export const ISO_NODE_RADIUS = 10.1;

export interface IsoTrack {
  d: string;
  length: number;
  startNode: { x: number; y: number } | null;
  endNode: { x: number; y: number } | null;
  delay: number;
  duration: number;
}

export const ISO_TRACKS: readonly IsoTrack[] = [{"d": "M129 345L337 345L321 372L113 372L6.5 193L113.5 6L318.5 6L424.5 188L247 188L247 288L300 288L300 319L134.5 319L134.5 289L179 289L179 160L190.5 151.5L190.5 119L200 111L200 79L200 94L214.5 88L225.5 99L225.5 114L236 121L236 158", "length": 2220, "startNode": {"x": 129, "y": 345}, "endNode": {"x": 236, "y": 158}, "delay": 0, "duration": 1500}, {"d": "M124 33L299.7 33L374.5 159", "length": 323, "startNode": null, "endNode": {"x": 374.5, "y": 159}, "delay": 300, "duration": 550}, {"d": "M39 192L117 60L285 60", "length": 322, "startNode": null, "endNode": {"x": 285, "y": 60}, "delay": 300, "duration": 550}, {"d": "M159 117L159 91L132 91L72 195.5L120 271", "length": 263, "startNode": null, "endNode": {"x": 120, "y": 271}, "delay": 520, "duration": 550}, {"d": "M263 123L263 162.5L340 162.5L302 90L245 90", "length": 256, "startNode": null, "endNode": {"x": 245, "y": 90}, "delay": 520, "duration": 550}, {"d": "M119 158L153 202", "length": 56, "startNode": null, "endNode": {"x": 153, "y": 202}, "delay": 800, "duration": 340}, {"d": "M157 159L138 133", "length": 33, "startNode": null, "endNode": {"x": 138, "y": 133}, "delay": 860, "duration": 340}, {"d": "M155 263L104.5 189", "length": 90, "startNode": null, "endNode": {"x": 104.5, "y": 189}, "delay": 920, "duration": 340}, {"d": "M112 322L50 219", "length": 121, "startNode": null, "endNode": {"x": 50, "y": 219}, "delay": 980, "duration": 340}, {"d": "M286 120L301 141", "length": 26, "startNode": null, "endNode": {"x": 301, "y": 141}, "delay": 800, "duration": 340}, {"d": "M267 246L287 214", "length": 38, "startNode": null, "endNode": {"x": 287, "y": 214}, "delay": 860, "duration": 340}, {"d": "M324.5 210L293 259", "length": 59, "startNode": null, "endNode": {"x": 293, "y": 259}, "delay": 920, "duration": 340}, {"d": "M323 259L353 212.7L388 212.7L359 260", "length": 146, "startNode": null, "endNode": {"x": 359, "y": 260}, "delay": 860, "duration": 420}, {"d": "M323 317L342 287", "length": 36, "startNode": null, "endNode": {"x": 342, "y": 287}, "delay": 980, "duration": 340}, {"d": "M417 215L354 319", "length": 122, "startNode": null, "endNode": {"x": 354, "y": 319}, "delay": 920, "duration": 420}];
