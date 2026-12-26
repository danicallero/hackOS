import { ask, byId, reasonOf, request } from "./ask.js";
import { element } from "./form.js";

/**
 * @import { CampaignBatchFile, CampaignBatchManifest } from "@hackos/shared/campaign-render"
 * @import { LabExportLine } from "../exports.js"
 */

/**
 * @param {Response} response
 * @returns {AsyncGenerator<LabExportLine>}
 */
async function* linesOf(response) {
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = (await reader?.read()) ?? { done: true, value: "" };
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) yield JSON.parse(line);
  }
}

/** @param {number} bytes */
const sizeOf = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** @param {Pick<CampaignBatchManifest, "status" | "totals">} end */
function summaryOf({ status, totals }) {
  const ready = `${totals.rendered} of ${totals.files} files ready`;
  if (status === "canceled") return `Canceled: ${ready}`;
  return status === "failed" ? `${ready}, ${totals.failed} failed` : `Done: ${ready}`;
}

/**
 * The export of the piece in the form, with a row for each file.
 * @param {readonly string[]} formatIds
 * @param {() => object | null} pieceNow
 */
export function createExport(formatIds, pieceNow) {
  const formats = byId("export-formats", HTMLElement);
  const outputs = byId("export-outputs", HTMLElement);
  const start = byId("export-start", HTMLButtonElement);
  const cancel = byId("export-cancel", HTMLButtonElement);
  const status = byId("export-status", HTMLElement);
  const list = byId("export-files", HTMLElement);

  /** @type {Map<string, { bar: HTMLProgressElement, state: HTMLElement, row: HTMLElement }>} */
  const rows = new Map();
  let id = "";
  let running = false;
  let chosen = false;

  formats.append(
    ...formatIds.map((value) =>
      element("label", {}, element("input", { type: "checkbox", value }), ` ${value}`),
    ),
  );
  formats.addEventListener("change", () => {
    chosen = true;
  });

  /** @param {HTMLElement} group */
  const checkedIn = (group) =>
    [...group.querySelectorAll("input")].filter((box) => box.checked).map(({ value }) => value);

  /** @param {string} file */
  function rowOf(file) {
    const found = rows.get(file);
    if (found) return found;
    const bar = element("progress", { max: 100 });
    bar.setAttribute("aria-label", file);
    const state = element("p");
    const row = element("li", {}, element("span", {}, file), bar, state);
    rows.set(file, { bar, state, row });
    list.append(row);
    return { bar, state, row };
  }

  /**
   * @param {string} file
   * @param {CampaignBatchFile} outcome
   */
  function finish(file, outcome) {
    const { row, bar, state } = rowOf(file);
    bar.remove();
    if (outcome.status === "rendered") {
      const link = element("a", { download: file }, file);
      link.href = `/api/exports/${encodeURIComponent(id)}/${encodeURIComponent(file)}`;
      row.firstElementChild?.replaceChildren(link);
      state.textContent = sizeOf(outcome.result.bytes);
      return;
    }
    state.className = outcome.error ? "problem" : "hint";
    state.textContent = outcome.error ?? "Canceled";
  }

  /** @param {LabExportLine} line */
  function show(line) {
    switch (line.type) {
      case "opened":
        id = line.id;
        rows.clear();
        list.replaceChildren();
        cancel.hidden = false;
        break;
      case "started":
        rowOf(line.file);
        // Only this line is announced: the percentages stay in the bars.
        status.textContent = `Exporting file ${line.done + 1} of ${line.total}`;
        break;
      case "progress":
        rowOf(line.file).bar.value = line.percent;
        break;
      case "retrying":
        rowOf(line.file).bar.removeAttribute("value");
        rowOf(line.file).state.textContent = "It failed; trying once more";
        break;
      case "finished":
        finish(line.file, line.outcome);
        break;
      case "ended":
        status.textContent = summaryOf(line);
        break;
      case "broken":
        status.textContent = line.message;
    }
  }

  /** @param {boolean} next */
  function setRunning(next) {
    running = next;
    // Not `disabled`, which would drop the keyboard focus it has just been pressed with.
    start.setAttribute("aria-disabled", String(next));
    if (next) return;
    if (document.activeElement === cancel) start.focus();
    cancel.hidden = true;
    for (const { bar } of rows.values()) bar.remove();
  }

  async function run() {
    if (running) return;
    const piece = pieceNow();
    const choice = { formats: checkedIn(formats), outputs: checkedIn(outputs) };
    if (!piece || choice.formats.length === 0 || choice.outputs.length === 0) {
      status.textContent = "Choose at least one format and a kind of file";
      return;
    }
    setRunning(true);
    status.textContent = "Checking the piece";
    try {
      const body = JSON.stringify({ ...piece, ...choice });
      const response = await request("/api/exports", { method: "POST", body });
      for await (const line of linesOf(response)) show(line);
    } catch (error) {
      status.textContent = reasonOf(error);
    }
    setRunning(false);
  }

  start.addEventListener("click", run);
  cancel.addEventListener("click", async () => {
    status.textContent = "Canceling";
    // Its answer says nothing new, and a lab that is gone shows in the export itself.
    await ask(`/api/exports/${encodeURIComponent(id)}/cancel`, { method: "POST" }).catch(() => {});
  });

  return {
    /**
     * Follows the format of the preview until the person chooses their own.
     * @param {string} format
     */
    follow(format) {
      if (chosen) return;
      for (const box of formats.querySelectorAll("input")) box.checked = box.value === format;
    },
  };
}
