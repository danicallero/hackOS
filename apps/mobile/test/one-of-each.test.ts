import ts from "typescript";
import { countIn, sources } from "./source-files";

/** One component drawn for each platform is one component. */
const withoutPlatform = (path: string) => path.replace(/(\.(ios|android|native|web))?\.tsx?$/, "");

function componentNames(tree: ts.SourceFile) {
  return tree.statements.flatMap((node) =>
    ts.isFunctionDeclaration(node) && /^[A-Z]/.test(node.name?.text ?? "") ? [node.name!.text] : [],
  );
}

it("no two components share a name (H55)", () => {
  const files = new Map<string, Set<string>>();
  for (const { path, tree } of sources(["components"])) {
    for (const name of componentNames(tree)) {
      files.set(name, (files.get(name) ?? new Set()).add(withoutPlatform(path)));
    }
  }
  const repeated = [...files].filter(([, paths]) => paths.size > 1).map(([name]) => name);
  expect(repeated.sort()).toEqual([]);
});

/** A row that opens something takes `onPress`, so its name, chevron and highlight are always the same. */
function wrappedRows(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText() === "PressableFeedback" &&
      node.children.some(
        (child) => ts.isJsxSelfClosingElement(child) && child.tagName.getText() === "InfoRow",
      )
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("no InfoRow is wrapped in a control of its own (H55)", () => {
  expect(countIn(["app", "components"], wrappedRows)).toEqual({});
});

/** `undefined` takes the search away; anything else comes from `lib/use-header-search.ts` (R025). */
function searchBarsByHand(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText() === "headerSearchBarOptions" &&
      holdsLiteral(node.initializer)
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

function holdsLiteral(value: ts.Expression): boolean {
  if (ts.isConditionalExpression(value)) {
    return holdsLiteral(value.whenTrue) || holdsLiteral(value.whenFalse);
  }
  return ts.isObjectLiteralExpression(value);
}

it("the header's search is configured in one place (H55)", () => {
  expect(countIn(["app", "components", "lib"], searchBarsByHand)).toEqual({});
});

function searchFieldsByHand(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText() === "InkTextInput" &&
      node.attributes.properties.some((attribute) =>
        /^(placeholder|accessibilityLabel|returnKeyType)=.*search/i.test(attribute.getText()),
      )
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("a search inside a page is SearchField (H55)", () => {
  expect(countIn(["app", "components"], searchFieldsByHand)).toEqual({
    "components/search-field.tsx": 1,
  });
});

/** The library's own menu leaves its button without a name on iOS (#1974). */
function libraryMenus(tree: ts.SourceFile) {
  return tree.statements.filter(
    (node) =>
      ts.isImportDeclaration(node) &&
      node.moduleSpecifier.getText().includes("@expo/ui/community/menu") &&
      !node.importClause?.isTypeOnly,
  ).length;
}

it("every menu is app-menu's (H55)", () => {
  expect(countIn(["app", "components"], libraryMenus)).toEqual({});
});

const RULE_SIZE = /^(height|width|border(Top|Bottom|Left|Right|Start|End)?Width)$/;

/** Half a point is 1.5 pixels at 3x: between two rows it came out as two pixels, one or none. */
function halfPointRules(tree: ts.SourceFile) {
  let total = 0;
  const isHalf = (node: ts.Expression): boolean =>
    ts.isConditionalExpression(node)
      ? isHalf(node.whenTrue) || isHalf(node.whenFalse)
      : ts.isNumericLiteral(node) && Number(node.text) === 0.5;
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      RULE_SIZE.test(node.name.getText()) &&
      isHalf(node.initializer)
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("every line between rows is a whole pixel (H55)", () => {
  expect(countIn(["app", "components"], halfPointRules)).toEqual({});
});

/** A muted heading is the name of a group, and `GroupTitle` draws all of them. */
function mutedHeadings(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText() === "Text" &&
      /accessibilityRole="header"/.test(node.getText()) &&
      /color: \w+\.secondaryLabel/.test(node.getText())
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("the heading over a group is only written once (H55)", () => {
  expect(countIn(["app", "components"], mutedHeadings)).toEqual({
    // The day over the schedule, and a menu's own sections.
    "app/(tabs)/schedule/index.tsx": 1,
    "components/app-menu.tsx": 1,
    "components/native-ui.tsx": 1,
  });
});

/** A heading as large as the title of a page. */
function pageTitlesByHand(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      /Text$/.test(node.tagName.getText()) &&
      /accessibilityRole="header"/.test(node.getText()) &&
      /\btype\.(largeTitle|title)\b|\bSCREEN_TITLE\b|dynamicTypeRamp="(largeTitle|title1)"/.test(
        node.getText(),
      )
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("the title of a page is PageTitle (H55)", () => {
  expect(countIn(["app", "components"], pageTitlesByHand)).toEqual({
    // PageTitle itself, in the row of the buttons.
    "components/page-title.tsx": 1,
    // No page of the app is open yet.
    "components/auth-ui.tsx": 1,
    "components/onboarding-frame.tsx": 1,
    // A person's name, centred under or over their photo.
    "components/person-hero-page.tsx": 1,
    "components/profile-card.tsx": 1,
    "components/profile-page.tsx": 1,
    // On the row of the close button, over a page that opens out of a button.
    "components/reveal-overlay.tsx": 1,
  });
});

/** A company is `Logo`: a face would give it initials or a mascot instead of the building. */
function companiesAsFaces(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText() === "PersonAvatar" &&
      /logo|company|sponsor|enterprise|affiliation/i.test(node.attributes.getText())
    ) {
      total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("no company is drawn as a person (H44, H55)", () => {
  expect(countIn(["app", "components"], companiesAsFaces)).toEqual({});
});

/** A face of another size is a list of people drawn by hand, unless it is not in a list. */
function facesOfTheirOwnSize(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node) => {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === "PersonAvatar") {
      const size = node.attributes.properties.find(
        (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === "size",
      );
      if (!size?.getText().includes("PERSON_PHOTO")) total += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("every face in a list is one size (H55)", () => {
  expect(countIn(["app", "components"], facesOfTheirOwnSize)).toEqual({
    "components/activity-scanner-screen.tsx": 1,
    "components/avatar-stack.tsx": 1,
    "components/connection-celebration.tsx": 2,
    // The account in the tab bar and behind Others.
    "components/opaque-router-tabs.tsx": 2,
    "components/onboarding-share-step.tsx": 1,
    "components/person-hero-page.tsx": 1,
    "components/profile-photo-menu.tsx": 1,
    // `ProfileRow`, smaller in its compact form.
    "components/profile-rows.tsx": 1,
  });
});

function overlappedFaces(tree: ts.SourceFile) {
  const text = tree.getText();
  return /<PersonAvatar\b/.test(text) && /marginLeft:[^,}\n]*-(OVERLAP|space|\d)/.test(text)
    ? 1
    : 0;
}

it("overlapping faces are AvatarStack (H55)", () => {
  expect(countIn(["app", "components"], overlappedFaces)).toEqual({
    "components/avatar-stack.tsx": 1,
  });
});

type JsxTag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

function countTags(matches: (node: JsxTag) => boolean) {
  return (tree: ts.SourceFile) => {
    let total = 0;
    const visit = (node: ts.Node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && matches(node)) {
        total += 1;
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    return total;
  };
}

const tagged = (name: string) => (node: JsxTag) => node.tagName.getText() === name;

it("a settings row with a switch is ToggleRow (H55)", () => {
  expect(countIn(["app", "components"], countTags(tagged("AppSwitch")))).toEqual({
    "components/native-ui.tsx": 1,
    // A row dragged into order, a reminder under its day and the switch on the share card's glass.
    "components/live-activity-kinds-screen.tsx": 1,
    "components/networking-profile-screen.tsx": 1,
    "components/reminders-view.tsx": 1,
  });
});

it("a row that picks from a menu is MenuRow (H55)", () => {
  const picker = countTags(
    (node) =>
      node.tagName.getText() === "SymbolView" &&
      /name="chevron\.up\.chevron\.down"/.test(node.getText()),
  );
  expect(countIn(["app", "components"], picker)).toEqual({
    "components/native-ui.tsx": 1,
    // The kind of a link, a glyph beside its address.
    "components/social-links-editor.tsx": 1,
  });
});

it("a field keeps its name once filled: FieldRow (H55)", () => {
  expect(countIn(["app", "components"], countTags(tagged("InkTextInput")))).toEqual({
    // FieldInput.
    "components/native-ui.tsx": 1,
    "components/search-field.tsx": 1,
    // The title of a page while it is written.
    "components/title-input.tsx": 1,
    // Named by the heading of their dialog or editor.
    "components/alert-host.tsx": 1,
    "components/diary-note-editor.tsx": 1,
    "components/scanner-code-card.tsx": 1,
    "components/schedule-form-parts.tsx": 1,
    // A value written on its own profile row, and a link beside its kind.
    "components/profile-parts.tsx": 1,
    "components/social-links-editor.tsx": 1,
    // The boxes of a typed code.
    "components/delete-account-screen.tsx": 1,
  });
});

function unnamedFieldInputs(tree: ts.SourceFile) {
  let total = 0;
  const visit = (node: ts.Node, named: boolean) => {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === "FieldInput" && !named) {
      total += 1;
    }
    const inRow =
      named || (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "FieldRow");
    ts.forEachChild(node, (child) => visit(child, inRow));
  };
  visit(tree, false);
  return total;
}

it("every FieldInput is inside a FieldRow (H55)", () => {
  expect(countIn(["app", "components"], unnamedFieldInputs)).toEqual({});
});

/** The heading over a group is `GroupTitle`, the one on a content page `SectionTitle`. */
it("no heading is larger or bold by hand (H55)", () => {
  const headings = countTags(
    (node) =>
      /Text$/.test(node.tagName.getText()) &&
      /accessibilityRole="header"/.test(node.getText()) &&
      /\btype\.(headline|title2|title3|subhead)\b|dynamicTypeRamp="title3"/.test(node.getText()),
  );
  expect(countIn(["app", "components"], headings)).toEqual({
    "components/native-ui.tsx": 2, // GroupTitle and the empty state.
    "components/page-section.tsx": 1, // SectionTitle.
    // The title of a dialog, a sheet or a card over the page.
    "components/alert-host.tsx": 1,
    "components/form-card.tsx": 1,
    "components/nfc-read-card.tsx": 1,
    "components/scanner-code-card.tsx": 1,
    "components/sheet-scaffold.tsx": 1,
    // The title of a full-screen step.
    "components/notification-onboarding-screen.tsx": 1,
    "components/paged-tutorial.tsx": 1,
  });
});

const SIDE_MARGIN = /^(padding|paddingHorizontal|paddingLeft|paddingRight)$/;

/** A page that scrolls keeps the window's gutter (`theme/layout.ts`), which is not one number. */
function fixedPageMargins(tree: ts.SourceFile) {
  let total = 0;
  const isFixed = (node: ts.Expression): boolean =>
    ts.isBinaryExpression(node)
      ? isFixed(node.left) || isFixed(node.right)
      : (ts.isNumericLiteral(node) && node.text !== "0") || /^space\./.test(node.getText());
  const inStyle = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      SIDE_MARGIN.test(node.name.getText()) &&
      isFixed(node.initializer)
    ) {
      total += 1;
    }
    ts.forEachChild(node, inStyle);
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText() === "contentContainerStyle" &&
      !node.parent.properties.some((other) => other.getText() === "horizontal")
    ) {
      inStyle(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return total;
}

it("no page fixes its own side margin (H55, H59)", () => {
  expect(countIn(["app", "components"], fixedPageMargins)).toEqual({
    // The inside of a dialog card.
    "components/activity-scanner-screen.tsx": 1,
    "components/alert-host.tsx": 1,
    // Full-screen artwork, not a page of rows.
    "components/paged-tutorial.tsx": 1,
    "components/wallet-immersive.tsx": 1,
  });
});
