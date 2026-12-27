import { Sketch } from "@/components/common/empty-art";

const SHAPES = [
  "M10.9 26.9A69.5 69.5 0 0 1 109.1 26.9A5.5 5.5 0 0 1 101.4 34.6A58.5 58.5 0 0 0 18.6 34.6A5.5 5.5 0 0 1 10.9 26.9z",
  "M25.7 41.7A48.5 48.5 0 0 1 94.3 41.7A5.5 5.5 0 0 1 86.5 49.5A37.5 37.5 0 0 0 33.5 49.5A5.5 5.5 0 0 1 25.7 41.7z",
  "M40.6 56.6A27.5 27.5 0 0 1 79.4 56.6A5.5 5.5 0 0 1 71.7 64.3A16.5 16.5 0 0 0 48.3 64.3A5.5 5.5 0 0 1 40.6 56.6z",
  "M60 69a7 7 0 1 1 0 14a7 7 0 1 1 0-14z",
];

/** H42: the empty-state set's pen, with the light shadow each closed shape casts there. */
export function WifiArt({ className }: { className?: string }) {
  return (
    <Sketch viewBox="8 0 104 88" className={className}>
      {SHAPES.map((shape, index) => (
        <g key={shape}>
          <path d={shape} transform="translate(3 3)" fill="var(--muted)" stroke="none" />
          <path
            d={shape}
            className="wifi-signal"
            style={{
              animationDelay: `calc(var(--tv-motion-update) * ${(SHAPES.length - 1 - index) / 2})`,
            }}
            fill="var(--brand-blue)"
            stroke="none"
            opacity="0"
          />
          <path d={shape} />
        </g>
      ))}
    </Sketch>
  );
}
