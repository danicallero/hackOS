/**
 * @import { CampaignPublicFact } from "@hackos/shared/campaign-render"
 * @import { RequestParts } from "../../render.js"
 * @import { LabField, LabImage, LabTemplate } from "../describe.js"
 */

/**
 * What the person has filled in for one template.
 * @typedef {object} Draft
 * @property {Record<string, string>} fields
 * @property {Record<string, { id: string, label: string }>} images
 * @property {Set<CampaignPublicFact>} confirmed
 */

/**
 * @typedef {object} FormActions
 * @property {() => void} changed
 * @property {(name: string, file: File) => Promise<void>} pickImage
 */

/** Past this many characters a text gets a box that grows, not a single line. */
const ONE_LINE = 48;

/**
 * @template {keyof HTMLElementTagNameMap} Tag
 * @param {Tag} tag
 * @param {Record<string, unknown>} [properties]
 * @param {(Node | string)[]} children
 */
export function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

/**
 * The facts the piece tells with what is filled in now.
 * @param {LabTemplate} template
 * @param {Draft} draft
 */
export function revealed({ reveals, fields }, draft) {
  const byField = fields.flatMap(({ name, reveals: fact }) =>
    fact && draft.fields[name]?.trim() ? [fact] : [],
  );
  return [...new Set([...reveals, ...byField])];
}

/**
 * @param {HTMLSelectElement} select
 * @param {readonly string[]} values
 */
export function fillSelect(select, values) {
  select.replaceChildren(...values.map((value) => element("option", { value }, value)));
}

/**
 * Draws the controls of a template from what it declares.
 * @param {HTMLElement} container
 * @param {LabTemplate} template
 * @param {Draft} draft
 * @param {FormActions} actions
 */
export function drawForm(container, template, draft, actions) {
  /** @type {Map<string, { control: HTMLElement, problem: HTMLElement }>} */
  const parts = new Map();

  /**
   * @param {string} part
   * @param {HTMLElement} control
   */
  function withProblem(part, control) {
    const problem = element("p", { className: "problem", id: `${part}-problem` });
    control.setAttribute("aria-describedby", problem.id);
    parts.set(part, { control, problem });
    return problem;
  }

  /** @param {LabField} field */
  function fieldRow(field) {
    const id = `fields.${field.name}`;
    const count = element("span");
    const control = fieldControl(field);
    control.id = id;
    control.value = draft.fields[field.name] ?? "";
    control.required = field.required;
    const showCount = () => {
      if (field.maxLength) count.textContent = `${control.value.length}/${field.maxLength}`;
    };
    showCount();
    control.addEventListener("input", () => {
      draft.fields[field.name] = control.value;
      showCount();
      if (field.reveals) drawFacts();
      actions.changed();
    });
    const label = element("label", { htmlFor: id }, labelOf(field));
    const head = element("div", { className: "head" }, label, count);
    return element("div", {}, head, control, withProblem(id, control));
  }

  /** @param {LabImage} image */
  function imageRow(image) {
    const id = `images.${image.name}`;
    const input = element("input", { type: "file", id, accept: "image/png,image/jpeg,image/webp" });
    const picked = element("p", { className: "picked" });
    const drawPicked = () => {
      const current = draft.images[image.name];
      const remove = element("button", { type: "button" }, "Remove");
      remove.setAttribute("aria-label", `Remove ${image.name} image`);
      remove.addEventListener("click", () => {
        delete draft.images[image.name];
        input.value = "";
        drawPicked();
        input.focus();
        actions.changed();
      });
      picked.replaceChildren(...(current ? [current.label, remove] : ["No image"]));
    };
    drawPicked();
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      await actions.pickImage(image.name, file);
      drawPicked();
    });
    const label = element(
      "label",
      { htmlFor: id },
      labelOf({ ...image, name: `${image.name} image` }),
    );
    return element("div", {}, label, input, withProblem(id, input), picked);
  }

  const facts = element("div");
  function drawFacts() {
    const shown = revealed(template, draft);
    for (const fact of draft.confirmed) if (!shown.includes(fact)) draft.confirmed.delete(fact);
    const drawn = [...facts.querySelectorAll("input")].map(({ value }) => value);
    if (drawn.join() === shown.join()) return;
    facts.replaceChildren(
      ...(shown.length > 0
        ? [
            element(
              "fieldset",
              {},
              element("legend", {}, "This piece reveals"),
              ...shown.map(factRow),
            ),
          ]
        : []),
    );
  }

  /** @param {CampaignPublicFact} fact */
  function factRow(fact) {
    const checked = draft.confirmed.has(fact);
    const control = element("input", { type: "checkbox", value: fact, checked });
    control.addEventListener("change", () => {
      if (control.checked) draft.confirmed.add(fact);
      else draft.confirmed.delete(fact);
      actions.changed();
    });
    const label = element("label", {}, control, ` ${fact}: already public`);
    return element("div", {}, label, withProblem(`confirmedPublic.${fact}`, control));
  }

  drawFacts();
  container.replaceChildren(
    ...template.fields.map(fieldRow),
    ...template.images.map(imageRow),
    facts,
  );

  /**
   * Puts the message beside every control it is about, and says which ones have it.
   * @param {string} message
   * @param {RequestParts} about
   */
  return function showProblem(message, about) {
    const names = Object.entries(about).flatMap(([kind, list]) =>
      list.map((name) => `${kind}.${name}`),
    );
    const marked = [];
    for (const [name, { control, problem }] of parts) {
      const wrong = names.includes(name);
      problem.textContent = wrong ? message : "";
      control.setAttribute("aria-invalid", String(wrong));
      if (wrong) marked.push(name.slice(name.indexOf(".") + 1));
    }
    return marked;
  };
}

/** @param {{ name: string, required: boolean }} part */
const labelOf = ({ name, required }) => (required ? `${name} (required)` : name);

/** @param {LabField} field */
function fieldControl({ values, maxLength }) {
  if (values) {
    const select = element("select");
    fillSelect(select, ["", ...values]);
    return select;
  }
  return maxLength && maxLength <= ONE_LINE
    ? element("input", { type: "text", autocomplete: "off" })
    : element("textarea", { rows: 3 });
}
