const INVALID = '[aria-invalid="true"]';
const FOCUSABLE = "input:not([type=hidden]), textarea, button, [tabindex='0']";

/** Takes the person to the first field that failed. Waits a frame, so the errors just set are drawn. */
export function focusFirstInvalid(root: ParentNode | null | undefined) {
  requestAnimationFrame(() => {
    const invalid = [...(root ?? document).querySelectorAll<HTMLElement>(INVALID)].find(
      (element) => !element.closest("[hidden]"),
    );
    const target = invalid?.matches("fieldset, [role=group]")
      ? invalid.querySelector<HTMLElement>(FOCUSABLE)
      : invalid;
    target?.focus();
  });
}
