/** Radix menus and selects call pointer and scroll methods that jsdom does not implement. */
export function stubRadixPointerMethods() {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
}
