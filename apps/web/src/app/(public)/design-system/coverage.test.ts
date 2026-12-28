import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// H72: a shared component is covered when a documentation file renders it (`<Name`) or it is listed
// here with the reason it cannot be shown alone.
const SRC = resolve(process.cwd(), "src");
const DOCS = join(SRC, "app/(public)/design-system");

const INTERNAL: Record<string, string> = {
  Calendar: "opens inside DateTimeInput",
  Fold: "what Collapsible and Accordion open with",
  TimeList: "opens inside DateTimeInput",
  SelectionBar: "ListToolbar shows it while rows are selected; its page draws that state",
  SelectionStatus: "announces the count of ListToolbar's selection bar; shown inside it",
  NewTabNote: "text only screen readers get; the LinkButton page tells when to use it",
  FixedDigits: "fixed-width digit cells used only by the TV clock and countdown",
  AuthFrame: "owns the window with its header and footer; the sign-in pattern shows it in a frame",
  FooterMascot: "stands on the AuthFrame footer; the sign-in pattern shows it",
  Emilia: "the standing mascot; the sign-in pattern and the motion page show it",
  Part: "one movable piece of a mascot drawing",
  CardMascot: "looks over the card on a phone; AuthFrame places it",
  AuthLoading: "placeholder card while an invitation or link is checked",
  AuthCardFooter: "link to another card's route; the AuthCard page changes cards in place",
  AuthTextField: "plain field behind AuthEmailField and AuthNameFields",
  AuthFormError: "ContextualError inside AuthForm",
  AppShell: "authenticated shell: wraps every page, shown whole by the patterns",
  AuthGuard: "redirect gate with no markup of its own",
  MaintenanceGate: "swaps the whole app for the maintenance screen",
  RouteFocus: "moves focus after navigation; renders nothing",
  InAppHistoryTracker: "records navigation for back links; renders nothing",
  UnsavedChangesProvider: "context provider for the leave-page guard",
  SkipLink: "first tab stop of AppShell; the accessibility notes describe it",
  Toaster: "mounted once in the root layout; the Toast page fires toasts through it",
  PendingRemovalScreen: "whole-screen route for accounts pending removal; reads the session",
  PublicContentShell: "public route frame; reads the session and pathname",
  AppSidebar: "session-bound navigation; its page shows the same parts with fixed data",
  NotificationSidebarTrigger: "session-bound control inside AppSidebar",
  UserMenu: "session and edition bound; part of AppSidebar",
  QuickArrival: "capability-bound arrivals launcher; part of AppShell",
  CommandPalette: "capability-bound global palette; part of AppShell",
  ShellNotice: "chooses the session's shell banner; the Banner page gives its order",
  RetryButton:
    "the Retry of StaleDataNotice, LoadFailure and ContextualError, shown on their pages",
  ToastUndoLabel: "the Undo button of a toast; the Toast page shows it",
  VerificationBanner: "session-bound shell banner; the Banner page shows ShellBanner",
  EditionNotice: "edition-bound shell banner; the Banner page shows ShellBanner",
  PageState: "reads the session for its way back; the empty-state page shows its body",
  DefaultBack: "context a shell fills with the back link; renders nothing",
  AccessDenied: "PageState with the shared title",
  StateColumn: "layout behind PageState and FullPageError",
  PageInstructions: "reads the signed-in account to remember its open state",
  ObjectViewsNav: "session-bound view switcher; documented as UnderlineNav",
  HomeSectionHeader: "session-bound section header; documented as UnderlineNav",
  ProjectsSectionHeader: "session-bound section header; documented as UnderlineNav",
  HelpDeskSectionHeader: "session-bound section header; documented as UnderlineNav",
  ToolbarSortProvider: "the page layout's side of the toolbar order, set by DataTable",
  ToolbarSortSlot: "the list toolbar's side of the toolbar order, set by DataTable",
  ComboboxTrigger: "trigger slot of ComboboxShell; shown through MultiSelect",
  ComboboxAnchor: "anchor slot of ComboboxShell; shown through MultiSelect",
  FieldTrigger: "field of the pickers; shown through TimezonePicker and MultiSelect",
  Confetti: "decorative pieces of the onboarding completion",
  ConfettiBurst: "decorative pieces; shown through Celebration",
  OptionBox: "check box of a multiple choice; shown through MultiSelect and DropdownMenu",
  InlineCellEditor: "frame and error of an open cell; shown through InlineTextCell",
  CellError: "reason under a cell whose save failed; shown through InlineSelectCell",
  ValueTrigger: "closed value of a property row; shown through PropertyList and InlineTextCell",
  InlineEmptyScope: "context provider that sizes EmptyState; renders nothing",
  Sketch: "hand-drawn frame of EmptyArt and the footer mascot; shown on the drawings page",
  RowLabel: "label side of a form row; shown through FieldRow",
  Pager: "range and arrows shared by RangePager and DataTable; shown through them",
  FullPageSpinner: "fills the whole window while the session loads",
  Dot: "bare tone marker inside StatusBadge; shown on its page",
  DirectoryPicker:
    "reads the session and loads universities and degrees from the API; ComboboxShell shows its parts",
  CityPicker: "searches cities through the API",
  LibraryPicker: "loads an event library through the API",
  LibraryManager: "edits an event library through the API",
  SavedTranslationReviewProvider: "opens TranslationReview above the pages",
  TranslationReview: "requests translations through the API",
  TranslateButton: "requests translations through the API",
  SponsorPageSettings: "edits sponsor pages through the API",
  WalletButtons: "issues wallet passes through the API",
  AudienceRolesStatus:
    "failed, loading or empty role list, drawn with ContextualError and SkeletonRows",
  RsvpAudienceRows: "audience rows bound to the RSVP settings model",
  BuilderRowMenu: "question actions of the builders; shown through JudgingFormEditor",
  BuilderRowPreview: "drag copy of BuilderRow; exists only during a drag",
  FaqItemsDisplay: "sponsor FAQ model",
  Dialog: "banned outside Modal and AlertModal, which wrap it and are documented",
  DataTableRow: "alias of TableRow, documented with the table",
  CookieNotice: "mounted once in the root layout; it is visible on every page",
  Brand: "brand artwork is not open-licensed; surfaces consume it through tokens",
  BrandMark: "brand artwork is not open-licensed; surfaces consume it through tokens",
  EventLockup: "brand artwork is not open-licensed; surfaces consume it through tokens",
  PublicFooter: "carries the brand mascot and is mounted once by the public shell",
  HeaderActions: "places page actions in the shell header; draws no markup of its own",
  SettingsLayout: "ties SettingsNav to the route; the settings pattern shows its nav and sections",
  FullPageError: "fills the whole window; rendered by the error routes",
  HeroBackdrop: "fixed to the window top behind a record hero",
  AmbientBackdrop: "fixed to the window top behind a record hero",
  OverlayClose: "close button of Dialog and Sheet, shown by them",
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : [];
  });
}

function componentExports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const direct = [...text.matchAll(/export (?:default )?(?:function|const) ([A-Z][a-z]\w*)/g)].map(
    (match) => match[1],
  );
  const listed = [...text.matchAll(/export \{([^}]*)\}/g)].flatMap((match) =>
    match[1]
      .split(",")
      .map((name) => name.trim().split(" as ").pop() ?? "")
      .filter((name) => /^[A-Z][a-z]/.test(name)),
  );
  return [...new Set([...direct, ...listed])].filter((name) => !name.endsWith("Context"));
}

/** Subfolders of a shared folder hold shared components too. */
const files = (dir: string) =>
  sources(join(SRC, dir)).map((path) => relative(join(SRC, dir), path));

const documentation = sources(DOCS)
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const rendered = (name: string) => new RegExp(`<${name}[\\s/>.]`).test(documentation);

describe("design-system coverage", () => {
  const modules = [
    ...["components/ui", "components/common", "components/layout", "components/auth"].flatMap(
      (dir) =>
        files(dir)
          .filter((file) => file.endsWith(".tsx"))
          .map((file) => ({ dir, file, names: componentExports(join(SRC, dir, file)) }))
          .filter((module) => module.names.length > 0),
    ),
    ...[
      ["components/forms", "questionnaire-builder.tsx"],
      ["components/forms", "judging-form-editor.tsx"],
      ["components/forms", "sponsor-page-settings.tsx"],
      ["app/(app)/help-desk", "section-header.tsx"],
    ].map(([dir, file]) => ({ dir, file, names: componentExports(join(SRC, dir, file)) })),
  ];

  it("renders every shared component or explains why it cannot be shown", () => {
    const missing = modules.flatMap(({ dir, file, names }) => {
      // Primitives are compound, so one rendered part documents the file.
      const open =
        dir === "components/ui"
          ? names.some((name) => rendered(name) || name in INTERNAL)
            ? []
            : [names[0]]
          : names.filter((name) => !rendered(name) && !(name in INTERNAL));
      return open.map((name) => `${dir}/${file}: ${name}`);
    });
    expect(missing).toEqual([]);
  });

  it("lists only components that exist", () => {
    const all = new Set(modules.flatMap((module) => module.names));
    expect(Object.keys(INTERNAL).filter((name) => !all.has(name))).toEqual([]);
  });

  it("does not keep a rendered component on the internal list", () => {
    expect(Object.keys(INTERNAL).filter((name) => rendered(name))).toEqual([]);
  });
});
