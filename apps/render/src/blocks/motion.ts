/**
 * #1420: the entrances campaign pieces share, as CSS keyframes the engine can seek. A
 * template puts its blocks in `#stage`; it fades out at the end, so a screen can loop the MP4.
 */
export const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
export const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

export const ENTRANCES = `/* Whatever has no entrance of its own fades in, so the first frame is the empty sky. */
      :where(#stage > *) { animation: fade 600ms linear 300ms both; }
      .in { animation: rise 800ms ${EASE_OUT} 500ms both; }
      .rise { animation: rise 800ms ${EASE_OUT} 300ms both; }
      .pop { animation: pop 700ms ${POP} 250ms both; transform-origin: 80% 100%; }
      .slide { animation: slide 800ms ${EASE_OUT} 700ms both; }`;

export const exitAndKeyframes = (
  exitAt: number,
) => `#stage { animation: out 600ms ease-in ${exitAt}s forwards; }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes fall { from { opacity: 0; transform: translateY(-30px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes perch { from { opacity: 0; transform: translateY(40%); } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes spin { from { opacity: 0; transform: scale(0.3) rotate(-90deg); } to { opacity: 1; transform: none; } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes out { to { opacity: 0; } }`;
