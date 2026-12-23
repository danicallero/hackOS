import { getByRole, getByText, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { answersMoveLabel, MergeDialog, type MergeRequest, type MergeValue } from "./merge-dialog";

// H12, H16, H61

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${Object.values(values).join(" ")}` : key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

const VALUES: MergeValue[] = [
  { id: 1, name: "UDC", usage: 27 },
  { id: 2, name: "Universidade da Coruña", usage: 214 },
  { id: 3, name: "Univ. Coruña", usage: 8 },
];

let host: HTMLDivElement;
let root: Root;
const onMerge = vi.fn();
const onClose = vi.fn();

function render(request: MergeRequest, values = VALUES) {
  act(() =>
    root.render(
      <MergeDialog
        request={request}
        onClose={onClose}
        values={values}
        title={(count) => `title ${count}`}
        usageLabel={(value) => `${value.usage} answers`}
        moveLabel={(sources, target) => answersMoveLabel(t as never, sources, target)}
        errorMessage="failed"
        onMerge={onMerge}
      />,
    ),
  );
  return getByRole(document.body, "alertdialog");
}
const press = (dialog: HTMLElement, role: string, name: string | RegExp) =>
  act(async () => userEvent.click(getByRole(dialog, role, { name })));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  onMerge.mockReset().mockResolvedValue({});
  onClose.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("chooses the most used value and says what moves for the one chosen", async () => {
  const dialog = render({ ids: [1, 2, 3] });
  expect(getByText(dialog, "title 3")).toBeDefined();
  expect(queryByRole(dialog, "combobox")).toBeNull();
  const most = getByRole(dialog, "radio", { name: /Universidade da Coruña/ }) as HTMLInputElement;
  expect(most.checked).toBe(true);
  expect(dialog.textContent).toContain("mergeAnswersMove 35 Universidade da Coruña");
  await press(dialog, "radio", /UDC/);
  expect(dialog.textContent).toContain("mergeAnswersMove 222 UDC");
  await press(dialog, "button", "mergeAction");
  expect(onMerge).toHaveBeenCalledWith(VALUES[0], [VALUES[1], VALUES[2]]);
  expect(onClose).toHaveBeenCalled();
});

it("opens from one value, says that another is missing and adds it from the search", async () => {
  const dialog = render({ ids: [1] });
  await press(dialog, "button", "mergeAction");
  expect(getByRole(dialog, "alert").textContent).toBe("mergeNeedsAnother");
  expect(onMerge).not.toHaveBeenCalled();
  await press(dialog, "combobox", "mergeAddValue");
  await act(async () =>
    userEvent.click(getByRole(document.body, "option", { name: "Univ. Coruña" })),
  );
  expect(queryByRole(dialog, "alert")).toBeNull();
  await press(dialog, "button", "mergeAction");
  expect(onMerge).toHaveBeenCalledWith(VALUES[0], [VALUES[2]]);
});

it("stays open with the reason when the merge fails, and drops a value that is gone", async () => {
  onMerge.mockRejectedValue(new ApiError(500, "internal", "Server copy"));
  const request = { ids: [1, 2] };
  const dialog = render(request);
  await press(dialog, "button", "mergeAction");
  expect(getByRole(dialog, "alert").textContent).toBeTruthy();
  expect(dialog.textContent).not.toContain("Server copy");
  expect(onClose).not.toHaveBeenCalled();
  render(request, VALUES.slice(0, 1));
  expect(queryByRole(dialog, "radio", { name: /Universidade/ })).toBeNull();
  expect(getByRole(dialog, "combobox")).toBeDefined();
});
