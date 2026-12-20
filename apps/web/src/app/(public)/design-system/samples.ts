import type { MessageKey } from "@/lib/i18n";

/** Synthetic records for the specimens: no application data is read or changed. */
export interface SamplePerson {
  id: string;
  name: string;
  email: string;
  role: string;
  confirmed: boolean;
  joined: string;
}

const NAMES = [
  "Ada Lovelace",
  "Grace Hopper",
  "Katherine Johnson",
  "Margaret Hamilton",
  "Radia Perlman",
  "Frances Allen",
  "Barbara Liskov",
  "Hedy Lamarr",
  "Annie Easley",
  "Evelyn Boyd Granville",
  "Mary Jackson",
  "Dorothy Vaughan",
  "Jean Bartik",
  "Kathleen Booth",
  "Sophie Wilson",
  "Lynn Conway",
  "Joan Clarke",
  "Karen Spärck Jones",
];

const ROLES = ["Participant", "Mentor", "Judge", "Sponsor"];

export const SAMPLE_PEOPLE: SamplePerson[] = NAMES.map((name, index) => ({
  id: String(index + 1),
  name,
  email: `${name.split(" ")[0].toLowerCase()}@example.com`,
  role: ROLES[index % ROLES.length],
  confirmed: index % 3 !== 1,
  joined: `2027-01-${String(28 - index).padStart(2, "0")}T10:${String(index * 3).padStart(2, "0")}:00Z`,
}));

export interface SampleRequest {
  id: string;
  title: string;
  author: string;
  topic: string;
  minutesAgo: number;
  body: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: "r1",
    title: "Docker build fails on ARM",
    author: "Grace Hopper",
    topic: "DevOps",
    minutesAgo: 4,
    body: "The image builds on our laptops but the board rejects it with exec format error.",
  },
  {
    id: "r2",
    title: "OAuth callback returns 400",
    author: "Radia Perlman",
    topic: "Backend",
    minutesAgo: 11,
    body: "Sign-in works locally, but the deployed callback answers 400 invalid_grant.",
  },
  {
    id: "r3",
    title: "Map tiles render blank",
    author: "Hedy Lamarr",
    topic: "Frontend",
    minutesAgo: 26,
    body: "The map loads its controls, but every tile stays grey after the first zoom.",
  },
  {
    id: "r4",
    title: "Which dataset for air quality?",
    author: "Annie Easley",
    topic: "Data",
    minutesAgo: 41,
    body: "We need hourly readings for A Coruña; the open portal only has daily means.",
  },
];

export interface SampleQueueEntry {
  id: string;
  project: string;
  team: string;
}

export const SAMPLE_DOOR: SampleQueueEntry[] = [
  { id: "q1", project: "Open Campus", team: "Ada Lovelace, Grace Hopper" },
];

export const SAMPLE_QUEUE: SampleQueueEntry[] = [
  { id: "q2", project: "GreenRoutes", team: "Katherine Johnson, Mary Jackson" },
  { id: "q3", project: "LocalLens", team: "Margaret Hamilton" },
  { id: "q4", project: "AquaSense", team: "Lynn Conway, Joan Clarke" },
];

export const SAMPLE_SIGNUPS = [
  { label: "Jan 4", n: 12 },
  { label: "Jan 11", n: 31 },
  { label: "Jan 18", n: 58 },
  { label: "Jan 25", n: 96 },
  { label: "Feb 1", n: 141 },
];

export const SAMPLE_BY_ROLE = ROLES.map((label, index) => ({ label, n: [312, 24, 18, 9][index] }));

/** The page's sibling views: one per page template, then the components. */
export const DESIGN_SYSTEM_VIEWS = [
  { id: "index", label: "designSystemViewIndex", anatomy: "designSystemAnatomyIndex" },
  { id: "record", label: "designSystemViewRecord", anatomy: "designSystemAnatomyRecord" },
  { id: "inbox", label: "designSystemViewInbox", anatomy: "designSystemAnatomyInbox" },
  { id: "settings", label: "designSystemViewSettings", anatomy: "designSystemAnatomySettings" },
  { id: "dashboard", label: "designSystemViewDashboard", anatomy: "designSystemAnatomyDashboard" },
  { id: "console", label: "designSystemViewConsole", anatomy: "designSystemAnatomyConsole" },
  { id: "components", label: "designSystemViewComponents", anatomy: null },
] as const satisfies readonly { id: string; label: MessageKey; anatomy: MessageKey | null }[];

export type DesignSystemView = (typeof DESIGN_SYSTEM_VIEWS)[number]["id"];

export const designSystemHref = (view: DesignSystemView, extra = "") =>
  `/design-system?view=${view}${extra}`;
