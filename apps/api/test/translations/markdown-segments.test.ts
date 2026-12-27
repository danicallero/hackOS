import { describe, expect, it } from "vitest";
import {
  decodeSegment,
  type Part,
  plainRuns,
  type Segment,
  segmentMarkdown,
} from "../../src/modules/translations/markdown-segments.js";

const isSegment = (part: Part): part is Segment => typeof part !== "string";
const sent = (source: string) =>
  segmentMarkdown(source)
    .filter(isSegment)
    .map((segment) => segment.payload);
const rebuild = (source: string, translate: (payload: string) => string) =>
  segmentMarkdown(source)
    .map((part) => (isSegment(part) ? decodeSegment(part, translate(part.payload)) : part))
    .join("");

const DOCUMENT = `# Cómo llegar

> **Importante:** trae tu [entrada](https://hackudc.gpul.org/ticket_(1)) impresa.

- Abre a las _nueve_ y cierra a las \`21:00\`
  1. Sube por la escalera
- [ ] Pide tu credencial, {recipient}

| Sala | Hora |
| --- | ---: |
| Aula **magna** | 10:00 |

\`\`\`sh
npm install hola
\`\`\`

***

Escribe a hola@example.org o mira https://example.org/a_b_c. ¡Y ~~no~~ sí!  
Última línea`;

/** H50 */
describe("Markdown segments", () => {
  it("gives the document back when nothing changes", () => {
    expect(rebuild(DOCUMENT, (payload) => payload)).toBe(DOCUMENT);
  });

  it("sends neither block markers, URLs, code nor separators", () => {
    const payloads = sent(DOCUMENT);
    const all = payloads.join("\n");
    expect(all).not.toMatch(/https?:|npm install|---|\||[*_~`#[\]]|@|\{/);
    expect(payloads).toContain("Cómo llegar");
    expect(payloads).toContain("Sube por la escalera");
    expect(payloads).toContain("Hora");
    expect(payloads).not.toContain("10:00");
  });

  it("sends no tag at all when the whole line is formatted", () => {
    expect(sent("## **Cena**")).toEqual(["Cena"]);
    expect(sent("- [Ver el mapa](https://example.org)")).toEqual(["Ver el mapa"]);
  });

  it("keeps formatting that the translation moves", () => {
    const [segment] = segmentMarkdown("Trae la **entrada** al [aula](https://x.org) hoy").filter(
      isSegment,
    );
    expect(segment?.payload).toBe("Trae la <a>entrada</a> al <b>aula</b> hoy");
    expect(
      decodeSegment(
        segment as Segment,
        "Today, at the <b>classroom</b>, bring the<a> ticket </a>&amp; ID",
      ),
    ).toBe("Today, at the [classroom](https://x.org), bring the **ticket** & ID");
  });

  it.each([
    [
      "Hola {name}, tu sala es {room}.",
      "Hello <a>0</a> , your room is <b>1</b> .",
      "Hello {name}, your room is {room}.",
    ],
    [
      "Trae la **entrada**, por favor",
      "Bring the <a>ticket </a>, please",
      "Bring the **ticket**, please",
    ],
    [
      "Tu sala ({room}) está lista",
      "Your room ( <a>0</a> ) is ready",
      "Your room ({room}) is ready",
    ],
  ])("drops the spaces the provider adds around a tag in %s", (source, translated, expected) => {
    const [segment] = segmentMarkdown(source).filter(isSegment);
    expect(decodeSegment(segment as Segment, translated)).toBe(expected);
  });

  it("keeps spaces before punctuation that the original has", () => {
    const [segment] = segmentMarkdown("Hola {name} :) ya empieza").filter(isSegment);
    expect(decodeSegment(segment as Segment, "Hello <a>0</a> :) it starts")).toBe(
      "Hello {name} :) it starts",
    );
  });

  it.each([
    ["lost", "Bring the ticket today"],
    ["repeated", "<a>Bring</a> the <a>ticket</a>"],
    ["crossed", "<a>Bring <b>the</a> ticket</b>"],
    ["unknown", "Bring the <a>ticket</a> <script>x</script>"],
    ["emptied", "Bring the <a> </a>ticket"],
  ])("rejects a translation with a tag %s", (_case, translated) => {
    const [segment] = segmentMarkdown("Trae la **entrada** hoy").filter(isSegment);
    expect(decodeSegment(segment as Segment, translated)).toBeNull();
  });

  it("keeps a loose < as text instead of joining it to the next tag", () => {
    const [segment] = segmentMarkdown("Trae **entrada** hoy").filter(isSegment);
    expect(decodeSegment(segment as Segment, "Under < 18 bring <a>ticket</a> today")).toBe(
      "Under < 18 bring **ticket** today",
    );
  });

  it("falls back to separate runs that keep every mark", () => {
    const [segment] = segmentMarkdown("Hola {recipient}, trae la **entrada _azul_** hoy").filter(
      isSegment,
    );
    const runs = plainRuns((segment as Segment).nodes);
    expect(runs.filter(isSegment).every((run) => run.format === "text")).toBe(true);
    expect(runs.map((run) => (isSegment(run) ? run.payload.toUpperCase() : run)).join("")).toBe(
      "HOLA {recipient}, TRAE LA **ENTRADA _AZUL_** HOY",
    );
  });

  it("leaves text that only looks like Markdown untouched", () => {
    for (const text of ["2 * 3 * 4 personas", "usa mi_variable_larga aquí", "a < b & c", "¿[sic]?"])
      expect(rebuild(text, (payload) => payload)).toBe(text);
  });

  it("stays fast on hostile input", () => {
    const started = performance.now();
    for (const unit of ["`", "` a", "**a", "[a", "> ", "_a ", "a@", "((", " "])
      segmentMarkdown(unit.repeat(Math.floor(20_000 / unit.length)));
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
