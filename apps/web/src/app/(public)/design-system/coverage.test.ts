import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// H72: the design system is the catalogue of every shared component. A shared component
// is covered when a documentation file renders it (`<Name`) or when it is listed here
// with the reason it cannot be shown on its own.
const SRC = resolve(process.cwd(), "src");
const DOCS = join(SRC, "app/(public)/design-system");

const INTERNAL: Record<string, string> = {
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
  PageInstructions: "reads the signed-in account to remember its open state",
  ObjectViewsNav: "session-bound view switcher; documented as UnderlineNav",
  HomeSectionHeader: "session-bound section header; documented as UnderlineNav",
  ProjectsSectionHeader: "session-bound section header; documented as UnderlineNav",
  HelpDeskSectionHeader: "session-bound section header; documented as UnderlineNav",
  DegreePicker: "loads the degree list for the session's university",
  UniversityPicker: "loads the university list from the API",
  CityPicker: "searches cities through the API",
  UserPicker: "searches accounts through the API",
  EntityCombobox: "searches records through the API",
  LibraryPicker: "loads an event library through the API",
  LibraryManager: "edits an event library through the API",
  SponsorPageSettings: "edits sponsor pages through the API",
  WalletButtons: "issues wallet passes through the API",
  FileUploadField: "uploads to the API",
  ProjectImagesField: "uploads project images to the API",
  RsvpAudienceRows: "audience rows bound to the RSVP settings model",
  TemplateFieldControl: "renders application template fields; documented through the form patterns",
  QuestionField: "renders judging questions; documented through the console pattern",
  PrizeBuilder: "judging setup builder bound to the judging model",
  TryJudgingForm: "judging setup preview bound to the judging model",
  JudgingPanelBuilder: "judging setup builder bound to the judging model",
  MultilingualInput: "judging setup field; LocalizedField is the shared one",
  PublicationControls: "publication editor bound to the content model",
  PublicationFormFields: "publication editor bound to the content model",
  FaqItemsDisplay: "sponsor FAQ model",
  MobileLinkRow: "MobileRow as a link; documented on MobileRow",
  SortableItem: "needs the sortable context DragHandle documents",
  TimeGridRows: "rows of TimeGrid",
  Dialog: "banned outside Modal and AlertModal, which wrap it and are documented",
  TimeGrid: "needs the schedule data model; the schedule pattern is its only use",
  DataTableRow: "alias of TableRow, documented with the table",
  CookieNotice: "mounted once in the root layout; it is visible on every page",
  Brand: "brand artwork is not open-licensed; surfaces consume it through tokens",
  BrandMark: "brand artwork is not open-licensed; surfaces consume it through tokens",
  EventLockup: "brand artwork is not open-licensed; surfaces consume it through tokens",
  PublicFooter: "carries the brand mascot and is mounted once by the public shell",
  ChartPanel: "needs chart data and export wiring; the dashboard pattern shows charts in context",
  DragHandle: "needs a sortable context; documented with SortableItem",
  InlineTextCell: "needs the editable-table grid; the index pattern edits through it",
  InlineSelectCell: "needs the editable-table grid; the index pattern edits through it",
  EditableRowActions: "needs the editable-table grid; RowActions documents the strip",
  FileLink: "builds API download URLs and needs a stored file",
  GuestSpeakersField: "domain form bound to the speakers API",
  HeaderActions: "portals into the shell header, which the docs page does not have",
  MobileRow: "mobile list row used inside the shell; needs its list context",
  MultiSelectProperty: "variant of PropertyList saving through the API",
  SettingsLayout: "page-level layout with routing; the settings pattern shows it",
  VersionHistoryPanel: "bound to a record's version API",
  DayHeading: "heading of TimeGrid",
  FullPageError: "fills the whole window; the Error pages entry shows its copy and actions",
  HeroBackdrop: "fixed to the window top; shown by the Record pattern",
  AmbientBackdrop: "fixed to the window top; shown by the Record pattern",
  SponsorLogo: "image element of CompanyMark",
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
  const modules = ["components/ui", "components/common", "components/layout"].flatMap((dir) =>
    readdirSync(join(SRC, dir))
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => ({ dir, file, names: componentExports(join(SRC, dir, file)) }))
      .filter((module) => module.names.length > 0),
  );

  it("renders every shared component or explains why it cannot be shown", () => {
    const missing = modules.flatMap(({ dir, file, names }) => {
      // Primitives are compound (Dialog, DialogContent…): one rendered part documents the file.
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
