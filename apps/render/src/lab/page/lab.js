import { drawForm, fillSelect, revealed } from "./form.js";
import { createStage } from "./stage.js";

/**
 * @import { LabCatalog, LabTemplate } from "../describe.js"
 * @import { LabProblem } from "../server.js"
 * @import { Draft } from "./form.js"
 */

/** Long enough to skip the middle of a word, short enough to feel immediate. */
const TYPING_PAUSE_MS = 120;

/**
 * @template {HTMLElement} Kind
 * @param {string} id
 * @param {new () => Kind} kind
 */
function byId(id, kind) {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`No #${id}`);
  return found;
}

const templates = byId("template", HTMLSelectElement);
const formats = byId("format", HTMLSelectElement);
const locales = byId("locale", HTMLSelectElement);
const controls = byId("controls", HTMLElement);
const problem = byId("problem", HTMLElement);
const facts = byId("facts", HTMLElement);
const safe = byId("safe", HTMLInputElement);
const stageElement = byId("stage", HTMLElement);

/** A request the lab refused, with what to show and where. */
class Refusal extends Error {
  /** @param {LabProblem} problem */
  constructor({ message, parts }) {
    super(message);
    this.parts = parts;
  }
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function ask(path, init) {
  const response = await fetch(path, init);
  const body = await response.json();
  if (!response.ok) throw new Refusal(body);
  return body;
}

/** @type {LabCatalog} */
const catalog = await ask("/api/catalog");
/** @type {Map<string, Promise<Draft>>} */
const drafts = new Map();
/** @type {{ template: LabTemplate, draft: Draft } | null} */
let current = null;
/** @type {ReturnType<typeof drawForm> | null} */
let showProblem = null;
let timer = 0;
let asking = new AbortController();

const formatNow = () => {
  const format = catalog.formats[formats.value];
  if (!format) throw new Error(`No format ${formats.value}`);
  return format;
};

const stage = createStage(stageElement, (scale) => {
  const { width, height } = formatNow();
  const still = current ? ` · still at ${current.template.stillAtSeconds} s` : "";
  facts.textContent = `${width} × ${height} · ${Math.round(scale * 100)}%${still}`;
});

/** @param {Blob} image */
const upload = async (image) =>
  /** @type {string} */ ((await ask("/api/images", { method: "POST", body: image })).id);

/**
 * A plain card with the image's name, so a template that needs one opens with a preview.
 * @param {string} name
 * @returns {Promise<Blob>}
 */
function sampleImage(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 600;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw the sample image");
  context.fillStyle = "#e3e6eb";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#5b606b";
  context.font = "600 160px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name, canvas.width / 2, canvas.height / 2, canvas.width - 80);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No sample image"))));
  });
}

/**
 * @param {LabTemplate} template
 * @returns {Promise<Draft>}
 */
async function sampleDraft({ fields, images }) {
  const samples = images
    .filter(({ required }) => required)
    .map(async ({ name }) => {
      const id = await upload(await sampleImage(name));
      return /** @type {const} */ ([name, { id, label: "Sample image" }]);
    });
  return {
    fields: Object.fromEntries(fields.map(({ name, sample }) => [name, sample])),
    images: Object.fromEntries(await Promise.all(samples)),
    confirmed: new Set(),
  };
}

/** @param {unknown} error */
function explain(error) {
  if (error instanceof Refusal) {
    const marked = showProblem?.(error.message, error.parts) ?? [];
    problem.textContent = marked.length > 0 ? `Check ${marked.join(", ")}` : error.message;
  } else {
    problem.textContent = "The lab does not answer. Is the command still running?";
  }
  stage.outdate();
}

async function preview() {
  if (!current) return;
  asking.abort();
  asking = new AbortController();
  const { signal } = asking;
  const { template, draft } = current;
  // An empty control is a field left out: the renderer refuses "" where it expects a value.
  const filled = Object.entries(draft.fields).filter(([, value]) => value.trim());
  const body = JSON.stringify({
    request: {
      template: template.id,
      format: formats.value,
      locale: locales.value,
      fields: Object.fromEntries(filled),
      confirmedPublic: revealed(template, draft).filter((fact) => draft.confirmed.has(fact)),
    },
    images: Object.fromEntries(Object.entries(draft.images).map(([name, { id }]) => [name, id])),
  });
  try {
    const { id } = await ask("/api/preview", { method: "POST", body, signal });
    if (signal.aborted) return;
    showProblem?.("", {});
    problem.textContent = "";
    await stage.show(id, formatNow(), template.stillAtSeconds);
  } catch (error) {
    if (!signal.aborted) explain(error);
  }
}

function previewSoon() {
  clearTimeout(timer);
  timer = window.setTimeout(preview, TYPING_PAUSE_MS);
}

async function openTemplate() {
  const template = catalog.templates.find(({ id }) => id === templates.value);
  if (!template) return;
  clearTimeout(timer);
  asking.abort();
  stage.clear();
  current = null;
  const opening = drafts.get(template.id) ?? sampleDraft(template);
  drafts.set(template.id, opening);
  try {
    const draft = await opening;
    // Another template, or its samples again, may have been chosen meanwhile.
    if (templates.value !== template.id || drafts.get(template.id) !== opening) return;
    current = { template, draft };
    showProblem = drawForm(controls, template, draft, { changed: previewSoon, pickImage });
    await preview();
  } catch (error) {
    drafts.delete(template.id);
    explain(error);
  }

  /**
   * @param {string} name
   * @param {File} file
   */
  async function pickImage(name, file) {
    try {
      const id = await upload(file);
      const draft = await opening;
      draft.images[name] = { id, label: file.name };
      previewSoon();
    } catch (error) {
      explain(
        error instanceof Refusal
          ? new Refusal({ message: error.message, parts: { images: [name] } })
          : error,
      );
    }
  }
}

fillSelect(
  templates,
  catalog.templates.map(({ id }) => id),
);
fillSelect(formats, Object.keys(catalog.formats));
fillSelect(locales, catalog.locales);
templates.addEventListener("change", openTemplate);
formats.addEventListener("change", preview);
locales.addEventListener("change", preview);
safe.addEventListener("change", () => stageElement.classList.toggle("safe-shown", safe.checked));
byId("form", HTMLFormElement).addEventListener("submit", (event) => event.preventDefault());
byId("reset", HTMLButtonElement).addEventListener("click", () => {
  drafts.delete(templates.value);
  void openTemplate();
});
await openTemplate();
