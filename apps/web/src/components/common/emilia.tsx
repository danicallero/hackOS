import { Sketch } from "@/components/common/empty-art";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

export const Part = ({ name, markup }: { name: string; markup: string }) => (
  // biome-ignore lint/security/noDangerouslySetInnerHtml: constants from mascot-art.
  <g data-part={name} dangerouslySetInnerHTML={{ __html: markup }} />
);

export type Eyes = "open" | "closed" | "peek";

export function Emilia({ eyes, className }: { eyes: Eyes; className?: string }) {
  if (!BRAND_ARTWORK) return null;
  const { box, body, beak, eyes: look, legs } = BRAND_ARTWORK.mascot;
  return (
    <Sketch viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} className={className}>
      {legs.map(({ markup }) => (
        <Part key={markup} name="leg" markup={markup} />
      ))}
      <Part name="body" markup={body} />
      <g data-look="">
        <Part name="beak" markup={beak} />
        <Part name="eyes" markup={look[eyes]} />
      </g>
    </Sketch>
  );
}
