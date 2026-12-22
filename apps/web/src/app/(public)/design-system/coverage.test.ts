import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// H72: a shared component is covered when a documentation file renders it (`<Name`) or it is listed
// here with the reason it cannot be shown alone.
const SRC = resolve(process.cwd(), "src");
const DOCS = join(SRC, "app/(public)/design-system");

const INTERNAL: Record<string, string> = {
  FixedDigits: "fixed-width digit cells used only by the TV clock and countdown",
  AppShell: "authenticated shell: wraps every page, shown whole by the patterns",
  AuthGuard: "redirect gate with no markup of its own",
  MaintenanceGate: "swaps the whole app for the maintenance screen",
  RouteFocus: "moves focus after navigation; renders nothing",
  InAppHistoryTracker: "records navigation for back links; renders nothing",
  UnsavedChangesProvider: "context provider for the leave-page guard",
  PageTitle: "sets document.title; renders nothing",
  SkipLink: "first tab stop of AppShell; the accessibility notes describe it",
  Toaster: "mounted once in the root layout; the Toast page fires toasts through it",
  PendingRemovalScreen: "whole-screen route for accounts pending removal; reads the session",
  PublicContentShell: "public route frame; reads the session and pathname",
  AppSidebar: "session-bound navigation; part of AppShell",
  NotificationSidebarTrigger: "session-bound control inside AppSidebar",
  UserMenu: "session and edition bound; part of AppSidebar",
  QuickArrival: "capability-bound arrivals launcher; part of AppShell",
  CommandPalette: "capability-bound global palette; part of AppShell",
  VerificationBanner: "session-bound shell banner; the Banner page shows ShellBanner",
  EditionNotice: "edition-bound shell banner; the Banner page shows ShellBanner",
  PageState: "reads the session for its way back; the empty-state page shows its body",
  AccessDenied: "PageState with the shared title",
  StateColumn: "layout behind PageState and FullPageError",
  PageInstructions: "reads the signed-in account to remember its open state",
  ObjectViewsNav: "session-bound view switcher; documented as UnderlineNav",
  HomeSectionHeader: "session-bound section header; documented as UnderlineNav",
  ProjectsSectionHeader: "session-bound section header; documented as UnderlineNav",
  HelpDeskSectionHeader: "session-bound section header; documented as UnderlineNav",
  ToolbarSortProvider: "the page layout's side of the toolbar order, set by DataTable",
  ToolbarSortSlot: "the list toolbar's side of the toolbar order, set by DataTable",
  ComboboxShell: "popover frame of the pickers; shown through TimezonePicker and MultiSelect",
  ComboboxTrigger: "trigger slot of ComboboxShell; shown through TimezonePicker",
  ComboboxAnchor: "anchor slot of ComboboxShell; shown through MultiSelect",
  ComboboxItem: "option row of ComboboxShell; shown through TimezonePicker",
  FieldTrigger: "field of the pickers; shown through TimezonePicker and MultiSelect",
  Confetti: "decorative pieces of the onboarding completion",
  FormColumns: "page frame of the long forms; the application and project forms are its only use",
  SectionProgress: "marks inside the FormColumns index",
  DraftSubmitBar: "bound to a form draft; the application and project forms are its only use",
  ConfettiBurst: "decorative pieces; shown through Celebration",
  OptionBox: "check box of a multiple choice; shown through MultiSelect and DropdownMenu",
  LimitedList: "body of LimitedSection; shown through it",
  InlineEmptyScope: "context provider that sizes EmptyState; renders nothing",
  Dot: "bare tone marker inside StatusDot; shown on the StatusDot page",
  DegreePicker: "loads the degree list for the session's university",
  UniversityPicker: "loads the university list from the API",
  CityPicker: "searches cities through the API",
  LibraryPicker: "loads an event library through the API",
  LibraryManager: "edits an event library through the API",
  TranslationReview: "requests translations through the API",
  TranslateButton: "requests translations through the API",
  SponsorPageSettings: "edits sponsor pages through the API",
  WalletButtons: "issues wallet passes through the API",
  FileUploadField: "uploads to the API",
  ProjectImagesField: "uploads project images to the API",
  RsvpAudienceRows: "audience rows bound to the RSVP settings model",
  PrizeBuilder: "judging setup builder bound to the judging model",
  TryJudgingForm: "judging setup preview bound to the judging model",
  SortableOverlay: "drag copy of a sortable item; exists only during a drag",
  BuilderList:
    "frame of the question builders; shown through JudgingPanelBuilder and QuestionsCard",
  BuilderRow: "question of the builders; shown through JudgingPanelBuilder and QuestionsCard",
  BuilderRowMenu: "question actions of the builders; shown through JudgingPanelBuilder",
  BuilderRowPreview: "drag copy of BuilderRow; exists only during a drag",
  JudgingPanelBuilder: "judging setup builder bound to the judging model",
  PublicationControls: "publication editor bound to the content model",
  PublicationFormFields: "publication editor bound to the content model",
  FaqItemsDisplay: "sponsor FAQ model",
  TimeGridRows: "rows of TimeGrid",
  TimeGrid: "planner canvas (T7 in docs/ui-standard.md), fed by schedule data",
  TemplateFieldControl:
    "needs an application template field definition; the application forms are its only use",
  QuestionField: "needs a judging question definition; the judging console is its only use",
  Dialog: "banned outside Modal and AlertModal, which wrap it and are documented",
  DataTableRow: "alias of TableRow, documented with the table",
  CookieNotice: "mounted once in the root layout; it is visible on every page",
  Brand: "brand artwork is not open-licensed; surfaces consume it through tokens",
  BrandMark: "brand artwork is not open-licensed; surfaces consume it through tokens",
  EventLockup: "brand artwork is not open-licensed; surfaces consume it through tokens",
  PublicFooter: "carries the brand mascot and is mounted once by the public shell",
  FileLink: "builds API download URLs and needs a stored file",
  GuestSpeakersField: "domain form bound to the speakers API",
  HeaderActions: "portals into the shell header, which the docs page does not have",
  SettingsLayout: "page-level layout with routing; the settings pattern shows it",
  DayHeading: "heading of TimeGrid",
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
      .map(
        (name) =>
          name
            .trim()
            .split(/\s+as\s+/)
            .pop() ?? "",
      )
      .filter((name) => /^[A-Z][a-z]/.test(name)),
  );
  return [...new Set([...direct, ...listed])].filter((name) => !name.endsWith("Context"));
}

const documentation = sources(DOCS)
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const rendered = (name: string) => new RegExp(`<${name}[\\s/>.]`).test(documentation);

describe("design-system coverage", () => {
  const modules = [
    ...["components/ui", "components/common", "components/layout"].flatMap((dir) =>
      readdirSync(join(SRC, dir))
        .filter((file) => file.endsWith(".tsx"))
        .map((file) => ({ dir, file, names: componentExports(join(SRC, dir, file)) }))
        .filter((module) => module.names.length > 0),
    ),
    ...[
      ["components/forms", "questionnaire-builder.tsx"],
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
