import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ChoiceCard, ChoiceGroup } from "./choice-card";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Answers() {
  const [answer, setAnswer] = useState("Yes");
  return (
    <ChoiceGroup label="Join?">
      {["Yes", "Never", "Later"].map((title) => (
        <ChoiceCard
          key={title}
          icon={CheckIcon}
          title={title}
          body={`Body of ${title}`}
          checked={answer === title}
          disabled={title === "Never"}
          onSelect={() => setAnswer(title)}
        />
      ))}
    </ChoiceGroup>
  );
}

it("moves the answer with the arrow keys, past disabled choices and around the ends", async () => {
  const user = userEvent.setup();
  act(() => root.render(<Answers />));
  const radio = (name: string) => getByRole(host, "radio", { name });
  const press = (key: string) => act(async () => user.keyboard(`{${key}}`));

  act(() => radio("Yes").focus());
  await press("ArrowDown");
  expect(document.activeElement).toBe(radio("Later"));
  expect(radio("Later").getAttribute("aria-checked")).toBe("true");

  await press("ArrowRight");
  expect(radio("Yes").getAttribute("aria-checked")).toBe("true");
  await press("ArrowUp");
  expect(radio("Later").getAttribute("aria-checked")).toBe("true");
});
