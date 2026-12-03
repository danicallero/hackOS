/**
 * Invented teams for the judging demo (H39). Project answers fill the event's
 * own project form, whatever questions it has, so a demo project reads like a
 * real one.
 */

import { projectDescriptionField } from "@hackos/shared/forms";
import type { Question } from "@hackos/shared/questions";
import type { TemplateField } from "@/lib/applications";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { JudgingDemoForm } from "@/lib/judging-demo-form";
import type { NativeProject, ProjectDefinition } from "@/lib/native-projects";
import type { I18nText } from "@/lib/types";
import {
  DEMO_CHALLENGE_ID,
  DEMO_OTHER_CHALLENGE_ID,
  type DemoTeam,
  type JudgingDemoContent,
} from "./engine";

interface DemoProject {
  repoId: number;
  slug: string;
  name: string;
  summary: MessageKey;
  description: MessageKey;
  technologies: string[];
  members: [name: string, surname: string][];
  activity: { commits: number; pullRequests: number; merged: number };
  /** Also entered in the demo's second challenge. */
  otherChallenge?: boolean;
  callCount?: number;
  busyMinutes?: number;
}

/** Queue order. Names and people are made up. */
const PROJECTS: DemoProject[] = [
  {
    repoId: 1,
    slug: "orballo",
    name: "Orballo",
    summary: "judgingDemoOrballoSummary",
    description: "judgingDemoOrballoDescription",
    technologies: ["Python", "FastAPI", "React"],
    members: [
      ["Antía", "Lago"],
      ["Brais", "Outeiro"],
      ["Noa", "Ferreiro"],
    ],
    activity: { commits: 38, pullRequests: 6, merged: 5 },
  },
  {
    repoId: 2,
    slug: "marea-viva",
    name: "Marea Viva",
    summary: "judgingDemoMareaSummary",
    description: "judgingDemoMareaDescription",
    technologies: ["TypeScript", "Next.js", "PostgreSQL"],
    members: [
      ["Iria", "Pombal"],
      ["Xoel", "Rial"],
      ["Carme", "Souto"],
      ["Uxío", "Lema"],
    ],
    activity: { commits: 52, pullRequests: 9, merged: 8 },
    otherChallenge: true,
  },
  {
    repoId: 3,
    slug: "pataca",
    name: "Pataca",
    summary: "judgingDemoPatacaSummary",
    description: "judgingDemoPatacaDescription",
    technologies: ["Kotlin", "Firebase"],
    members: [
      ["Lois", "Varela"],
      ["Sabela", "Mirás"],
    ],
    activity: { commits: 24, pullRequests: 3, merged: 3 },
  },
  {
    repoId: 4,
    slug: "faro",
    name: "Faro",
    summary: "judgingDemoFaroSummary",
    description: "judgingDemoFaroDescription",
    technologies: ["Svelte", "Go", "SQLite"],
    members: [
      ["Martiño", "Castro"],
      ["Aldara", "Vence"],
      ["Roi", "Cancela"],
    ],
    activity: { commits: 41, pullRequests: 7, merged: 6 },
    otherChallenge: true,
  },
  {
    repoId: 5,
    slug: "bolboreta",
    name: "Bolboreta",
    summary: "judgingDemoBolboretaSummary",
    description: "judgingDemoBolboretaDescription",
    technologies: ["Python", "PyTorch", "Expo"],
    members: [
      ["Helena", "Barral"],
      ["Anxo", "Teixeira"],
    ],
    activity: { commits: 19, pullRequests: 2, merged: 2 },
    busyMinutes: 5,
    otherChallenge: true,
  },
  {
    repoId: 6,
    slug: "lareira",
    name: "Lareira",
    summary: "judgingDemoLareiraSummary",
    description: "judgingDemoLareiraDescription",
    technologies: ["Rust", "MQTT", "Vue"],
    members: [
      ["Tareixa", "Doval"],
      ["Breogán", "Seixas"],
      ["Mencía", "Arca"],
    ],
    activity: { commits: 33, pullRequests: 5, merged: 4 },
  },
  {
    repoId: 7,
    slug: "muineira",
    name: "Muiñeira",
    summary: "judgingDemoMuineiraSummary",
    description: "judgingDemoMuineiraDescription",
    technologies: ["JavaScript", "Web Audio"],
    members: [
      ["Icía", "Roca"],
      ["Estevo", "Pardo"],
    ],
    activity: { commits: 27, pullRequests: 4, merged: 4 },
    callCount: 1,
  },
];

/** Judged before the demo starts: it is what "open evaluation" finds in the search. */
const EVALUATED: DemoProject = {
  repoId: 8,
  slug: "codice",
  name: "Códice",
  summary: "judgingDemoCodiceSummary",
  description: "judgingDemoCodiceDescription",
  technologies: ["TypeScript", "Node.js"],
  members: [
    ["Olalla", "Freire"],
    ["Cibrán", "Novo"],
  ],
  activity: { commits: 30, pullRequests: 5, merged: 5 },
};

const ALL_PROJECTS = [...PROJECTS, EVALUATED];

/** Same text in the three slots: the demo is built for the language on screen. */
function localized(text: string): I18nText {
  return { en: text, es: text, gl: text };
}

function demoPanel(t: Translate): Question[] {
  return [
    {
      key: "innovation",
      kind: "scale",
      label: localized(t("judgingDemoCriterionInnovation")),
      min: 0,
      max: 10,
      required: true,
    },
    {
      key: "execution",
      kind: "scale",
      label: localized(t("judgingDemoCriterionExecution")),
      min: 0,
      max: 10,
      required: true,
    },
    {
      key: "works",
      kind: "boolean",
      label: localized(t("judgingDemoCriterionWorks")),
      required: false,
    },
    {
      key: "feedback",
      kind: "long_text",
      label: localized(t("judgingDemoCriterionFeedback")),
      maxLength: 1000,
      required: false,
    },
  ];
}

function demoTeam(project: DemoProject): DemoTeam {
  return {
    repoId: project.repoId,
    name: project.name,
    members: project.members.map(([name, surname], index) => ({
      userId: null,
      email: `${project.slug}-${index + 1}@example.com`,
      name,
      surname,
    })),
    callCount: project.callCount,
    busyMinutes: project.busyMinutes,
  };
}

/** Answers a judge could have given to any judging form. */
function demoScores(panel: Question[], t: Translate): Record<string, unknown> {
  return Object.fromEntries(
    panel.map((question) => [question.key, demoScore(question, t)] as const),
  );
}

function demoScore(question: Question, t: Translate): unknown {
  switch (question.kind) {
    case "scale":
    case "integer":
    case "float": {
      const min = question.min ?? 0;
      const max = question.max ?? min + 10;
      return Math.min(max, Math.max(min, Math.round(min + (max - min) * 0.7)));
    }
    case "boolean":
      return true;
    case "single_choice":
      return question.options[0]?.value;
    case "multi_choice":
      return question.options.slice(0, 1).map((option) => option.value);
    case "short_text":
    case "long_text":
      return t("judgingDemoEvaluatedNotes").slice(0, question.maxLength);
  }
}

/** `form` is a judging form to try; without one, the demo has its own. */
export function buildDemoContent(t: Translate, form?: JudgingDemoForm): JudgingDemoContent {
  const panel = form?.questions ?? demoPanel(t);
  return {
    roomName: t("judgingDemoRoom"),
    otherRoomName: t("judgingDemoOtherRoom"),
    challengeTitle: form?.title || t("judgingDemoChallenge"),
    enterpriseName: t("judgingDemoEnterprise"),
    panel,
    teams: [
      ...PROJECTS.map(demoTeam),
      {
        ...demoTeam(EVALUATED),
        evaluated: {
          minutesAgo: 12,
          scores: demoScores(panel, t),
          notes: t("judgingDemoEvaluatedNotes"),
        },
      },
    ],
  };
}

export function demoProjectActivity(repoId: number) {
  return ALL_PROJECTS.find((project) => project.repoId === repoId)?.activity ?? null;
}

export function isInOtherChallenge(repoId: number): boolean {
  return ALL_PROJECTS.some((project) => project.repoId === repoId && project.otherChallenge);
}

const SHORT_ANSWERS = [
  "judgingDemoShortAnswerA",
  "judgingDemoShortAnswerB",
  "judgingDemoShortAnswerC",
] as const satisfies readonly MessageKey[];

const LONG_ANSWERS = [
  "judgingDemoLongAnswerA",
  "judgingDemoLongAnswerB",
  "judgingDemoLongAnswerC",
] as const satisfies readonly MessageKey[];

/** A Creative Commons film by the Blender Foundation, not a participant's video. */
const DEMO_VIDEO_URL = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
const DEMO_PDF = "/judging-demo/presentation.pdf";
const DEMO_IMAGES = ["/judging-demo/screen-1.png", "/judging-demo/screen-2.png"];
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

function siteUrl(project: DemoProject, path = ""): string {
  return `https://${project.slug}.example.com${path}`;
}

/** An invented answer of the kind a question asks for; undefined for uploads. */
function demoAnswer(
  field: TemplateField,
  project: DemoProject,
  isDescription: boolean,
  textIndex: number,
  t: Translate,
): unknown {
  if (field.project_video) return DEMO_VIDEO_URL;
  if (isDescription) return t(project.description);
  switch (field.kind) {
    case "text":
    case "textarea": {
      if (field.judging_link || field.validation?.text_condition === "url")
        return siteUrl(project, `/${encodeURIComponent(field.key)}`);
      if (field.validation?.text_condition === "email") return `${project.slug}@example.com`;
      const pool = field.kind === "text" ? SHORT_ANSWERS : LONG_ANSWERS;
      const text =
        field.kind === "text" && textIndex === 0
          ? t(project.summary)
          : t(pool[(textIndex + project.repoId) % pool.length] ?? pool[0]);
      const limit = field.validation?.max_length;
      return limit ? text.slice(0, limit) : text;
    }
    case "select":
      return field.options?.[project.repoId % (field.options.length || 1)]?.value;
    case "multiselect":
      return field.options
        ?.slice(0, field.validation?.max_selected ?? 2)
        .map((option) => option.value);
    case "library":
      return project.technologies;
    case "checkbox":
      return true;
    case "number": {
      const min = field.validation?.min ?? 1;
      return Math.min(field.validation?.max ?? Number.POSITIVE_INFINITY, min + project.repoId);
    }
    case "birth_year":
      return 2004;
    case "date":
      return "2004-05-17";
    case "phone":
      return "+34 600 000 000";
    case "university":
      return "Universidade da Coruña";
    case "degree":
      return t("judgingDemoDegree");
    case "city":
      return "A Coruña";
    case "file":
    case "images":
      return undefined;
  }
}

function demoFiles(
  field: TemplateField,
  project: DemoProject,
  origin: string,
): NonNullable<NativeProject["files"]> {
  if (field.kind !== "file" && field.kind !== "images") return [];
  const accepted = field.allowed_file_types ?? [];
  const isImage =
    field.kind === "images" ||
    (accepted.length > 0 &&
      accepted.every((type) => IMAGE_EXTENSIONS.includes(type.toLowerCase())));
  const paths = field.kind === "images" ? DEMO_IMAGES : isImage ? [DEMO_IMAGES[0]!] : [DEMO_PDF];
  return paths.map((path) => ({
    objectKey: `demo/${project.slug}/${field.key}${path}`,
    fieldKey: field.key,
    fileName: path.split("/").at(-1) ?? path,
    mimeType: isImage ? "image/png" : "application/pdf",
    url: `${origin}${path}`,
    thumbnailUrl: null,
  }));
}

/** A demo project answering `definition`; null for an unknown id. */
export function buildDemoProject(
  repoId: number,
  definition: ProjectDefinition,
  t: Translate,
  origin: string,
  challengeTitle = t("judgingDemoChallenge"),
): NativeProject | null {
  const project = ALL_PROJECTS.find((candidate) => candidate.repoId === repoId);
  if (!project) return null;
  const { template, sections } = definition;
  const descriptionKey = projectDescriptionField(template)?.key;
  const responses: Record<string, unknown> = {};
  const textCount = { text: 0, textarea: 0 };
  for (const field of template) {
    const isDescription = field.key === descriptionKey;
    const kind = field.kind === "text" || field.kind === "textarea" ? field.kind : null;
    const value = demoAnswer(field, project, isDescription, kind ? textCount[kind] : 0, t);
    if (kind && !isDescription) textCount[kind] += 1;
    if (value !== undefined) responses[field.key] = value;
  }
  return {
    id: project.repoId,
    canEdit: false,
    name: project.name,
    description: t(project.description),
    githubUrl: siteUrl(project, "/code"),
    demoUrl: siteUrl(project),
    submissionStatus: "submitted",
    presentationTimingPreference: "no_preference",
    responses,
    revision: 1,
    formVersion: definition.version,
    template,
    sections,
    files: template.flatMap((field) => demoFiles(field, project, origin)),
    members: project.members.map(([name, surname], index) => ({
      userId: -(project.repoId * 10 + index),
      name,
      surname,
      status: "active",
      photoUrl: null,
    })),
    challenges: [
      { id: DEMO_CHALLENGE_ID, title: challengeTitle, mandatory: false },
      ...(project.otherChallenge
        ? [{ id: DEMO_OTHER_CHALLENGE_ID, title: t("judgingDemoOtherChallenge"), mandatory: false }]
        : []),
    ],
  };
}
