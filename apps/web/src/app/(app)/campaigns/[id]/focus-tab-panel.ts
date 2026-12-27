/** For a control that goes away when pressed: the keyboard stays in the tab it was in. */
export function focusTabPanel(control: HTMLElement): void {
  control.closest<HTMLElement>('[role="tabpanel"]')?.focus();
}
