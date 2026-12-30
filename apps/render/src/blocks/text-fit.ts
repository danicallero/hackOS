/**
 * #1420: how wide a text is before Chrome draws it, so a template can shrink the ones that
 * would leave their block. The widths are the fonts' own advances for the characters from
 * space to tilde, in thousandths of the font size, read from the files the brand library
 * loads (`arvo-bold.woff2` and `@fontsource/inter`). Kerning is left out:
 * Arvo's only narrows, but Inter's widens some pairs (WW, tt) by up to 0.024 of the size, so
 * an Inter text that must end where measured is drawn with `font-kerning: none`.
 */
const ADVANCES = {
  arvoBold:
    "200 340 318 751 608 895 653 166 352 352 492 600 260 376 258 394 633 398 575 531 601 " +
    "589 568 581 576 562 263 263 424 486 404 582 1107 728 677 759 717 674 628 799 923 396 " +
    "335 808 657 1145 829 791 684 798 747 608 698 762 747 1151 770 750 630 327 380 327 " +
    "600 500 378 625 637 576 684 579 398 632 677 386 303 708 381 1053 713 608 668 651 542 " +
    "538 391 688 614 927 603 606 557 438 290 438 442",
  interRegular:
    "281 288 466 633 642 982 644 300 365 365 501 662 288 460 288 360 631 407 610 618 646 " +
    "593 620 566 619 620 288 302 662 662 662 511 966 690 654 730 722 601 590 746 743 269 " +
    "571 672 565 903 753 765 639 765 644 642 646 744 690 985 682 679 629 365 360 365 471 " +
    "456 323 562 612 571 612 583 370 613 591 242 242 549 242 876 591 600 612 612 376 528 " +
    "327 591 562 818 546 562 552 426 333 426 662",
  interSemibold:
    "252 321 523 644 650 1004 663 326 373 373 540 673 319 465 319 379 660 423 623 636 666 " +
    "612 640 576 640 640 319 329 673 673 673 543 999 728 659 737 722 605 588 749 746 277 " +
    "580 703 565 922 759 769 645 773 652 650 660 736 728 1020 720 713 652 373 379 373 481 " +
    "469 351 574 624 583 624 591 389 625 612 262 262 569 262 900 612 609 624 624 397 549 " +
    "353 612 587 839 569 588 566 455 359 455 673",
  interBold:
    "237 338 552 649 655 1016 672 339 377 377 559 679 334 468 334 388 674 431 630 646 676 " +
    "622 649 582 651 649 334 343 679 679 679 560 1016 747 662 740 722 607 587 750 747 281 " +
    "584 719 565 932 762 771 648 777 657 655 667 732 747 1038 738 731 664 377 388 377 487 " +
    "476 365 581 630 588 630 596 398 632 623 271 271 580 271 913 623 613 630 630 407 560 " +
    "366 623 600 850 580 602 573 469 372 469 679",
  interExtrabold:
    "219 358 586 655 660 1029 683 354 382 382 583 686 353 471 353 400 692 441 638 657 688 634 " +
    "662 588 664 662 353 360 686 686 686 579 1036 770 665 744 723 610 585 752 749 286 590 738 " +
    "565 943 766 773 652 782 662 660 677 727 770 1059 761 752 679 382 400 382 493 484 382 588 " +
    "638 595 638 601 410 639 635 283 283 593 283 927 635 619 638 638 420 573 382 635 615 863 " +
    "594 618 581 486 388 486 686",
  interBlack:
    "199 381 625 662 666 1044 695 372 388 388 608 693 373 475 373 412 711 452 646 669 702 646 " +
    "675 595 679 675 373 378 693 693 693 601 1059 795 668 748 723 613 584 754 750 291 596 759 " +
    "565 956 770 775 656 787 668 666 687 722 795 1082 786 775 694 388 412 388 500 493 401 597 " +
    "646 603 646 606 422 647 649 296 296 606 296 943 649 625 646 646 434 588 399 649 632 877 " +
    "609 636 590 505 405 505 693",
} as const;

export type MeasuredFont = keyof typeof ADVANCES;
/** The width of a character in ems, or null when the font lists none for it. */
export type Advances = (char: string) => number | null;
export type FontAdvances = Record<MeasuredFont, Advances>;

const FIRST = 32;
/** A line never breaks at a no-break space, in the browser or here. */
const BREAKS = /[^\S\u00a0]+/;

function listed(widths: readonly number[]): Advances {
  return (char) => {
    const mirrored = { "¡": "!", "¿": "o" }[char] ?? char;
    const width = widths[(mirrored.codePointAt(0) ?? 0) - FIRST];
    return width === undefined ? null : width / 1000;
  };
}

const HACKOS_ADVANCES = Object.fromEntries(
  Object.entries(ADVANCES).map(([font, list]) => [font, listed(list.split(" ").map(Number))]),
) as FontAdvances;

let advances = HACKOS_ADVANCES;

/** #2138: measures with the edition's fonts what `compose` writes, which must not be async. */
export function measuredWith<T>(own: Partial<FontAdvances>, compose: () => T): T {
  advances = { ...HACKOS_ADVANCES, ...own };
  try {
    return compose();
  } finally {
    advances = HACKOS_ADVANCES;
  }
}

/**
 * The text's width as a multiple of the font size. In Arvo and Inter an accent adds nothing to its
 * letter; in an edition's font it can, as in the í of Arial, so each character has its own width.
 */
export function textWidth(font: MeasuredFont, text: string, letterSpacing = 0): number {
  const advance = advances[font];
  let width = 0;
  for (const char of text.normalize("NFC")) {
    const drawn = advance(char);
    if (drawn !== null) {
      width += drawn + letterSpacing;
      continue;
    }
    for (const part of char.normalize("NFKD").replace(/\p{M}/gu, "")) {
      // An unknown character counts as a full em, wider than nearly every letter.
      width += (advance(part) ?? 1) + letterSpacing;
    }
  }
  return width;
}

/** The largest whole size, up to `max`, at which the text fits a line of `room`. */
export function fitSize(
  font: MeasuredFont,
  text: string,
  { max, room, letterSpacing = 0 }: { max: number; room: number; letterSpacing?: number },
): number {
  const width = textWidth(font, text, letterSpacing);
  return width > 0 ? Math.max(1, Math.min(max, Math.floor(room / width))) : max;
}

interface Wrap {
  size: number;
  room: number;
  letterSpacing?: number;
}

/** The lines of a text when wrapped between words. */
export function wrapped(
  font: MeasuredFont,
  text: string,
  { size, room, letterSpacing = 0 }: Wrap,
): string[] {
  const space = textWidth(font, " ", letterSpacing) * size;
  const lines: string[] = [];
  let used = 0;
  for (const word of text.split(BREAKS).filter(Boolean)) {
    const width = textWidth(font, word, letterSpacing) * size;
    if (lines.length === 0 || used + space + width > room) {
      lines.push(word);
      used = width;
    } else {
      lines.push(`${lines.pop()} ${word}`);
      used += space + width;
    }
  }
  return lines;
}

/** How many lines the text takes when wrapped between words. */
export const wrappedLines = (font: MeasuredFont, text: string, wrap: Wrap): number =>
  Math.max(1, wrapped(font, text, wrap).length);

/** The largest whole size, up to `max`, that takes at most `lines` lines and cuts no word. */
export function fitLines(
  font: MeasuredFont,
  text: string,
  {
    max,
    room,
    lines,
    letterSpacing = 0,
  }: { max: number; room: number; lines: number; letterSpacing?: number },
): number {
  const words = text.split(BREAKS).filter(Boolean);
  let size = Math.min(
    max,
    ...words.map((word) => fitSize(font, word, { max, room, letterSpacing })),
  );
  while (size > 1 && wrappedLines(font, text, { size, room, letterSpacing }) > lines) size -= 1;
  return size;
}
