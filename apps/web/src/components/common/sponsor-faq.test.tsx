import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FaqItemsDisplay } from "./sponsor-faq";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "es" }) }));

it("shows FAQ content in the reader's language (H58)", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <FaqItemsDisplay
        items={[
          {
            kind: "text",
            heading: { en: "Question", es: "Pregunta", gl: "Pregunta" },
            body: { en: "Answer", es: "Respuesta", gl: "Resposta" },
          },
        ]}
      />,
    ),
  );
  expect(container.textContent).toContain("Pregunta");
  expect(container.textContent).toContain("Respuesta");
  act(() => root.unmount());
});
