/**
 * Realistic mock data seed for local/dev testing and app-store screenshots.
 * Idempotent per-module — safe to re-run and safe to run a subset. Every
 * seeded person/company uses a real-looking name but an `@example.com`
 * email (RFC 2606 reserved — never a real inbox, never delivers mail), so
 * the data reads naturally in the UI while staying trivially identifiable
 * and prunable by that domain.
 *
 * Usage:
 *   pnpm --filter @hackos/api seed:mock                       # everything
 *   pnpm --filter @hackos/api seed:mock -- --only users        # one module
 *   pnpm --filter @hackos/api seed:mock -- --only users,enterprises,projects
 *
 * Modules: users, enterprises, applications, projects, tickets
 * (enterprises depends on users; applications depends on users; projects
 * depends on users+enterprises; tickets depends on applications). Running a
 * later module without its dependencies present is a no-op for the rows
 * that need them.
 *
 * `applications` reuses the real participant application form (by its Participant role grant)
 * when one already exists in the target database, generating responses
 * that match its actual template — otherwise it creates a small fallback
 * form so the module still works against a bare schema.
 */
import { CAPABILITIES } from "@hackos/shared/capabilities";
import pg from "pg";
import { DEFAULT_DATABASE_URL } from "./default-database-url.js";
import participants from "./seed-mock-participants.json" with { type: "json" };

const MODULES = ["users", "enterprises", "applications", "projects", "tickets"] as const;
type Module = (typeof MODULES)[number];

function selectedModules(): Module[] {
  const i = process.argv.indexOf("--only");
  if (i === -1) return [...MODULES];
  const requested = (process.argv[i + 1] ?? "").split(",").map((s) => s.trim());
  const invalid = requested.filter((m) => !MODULES.includes(m as Module));
  if (invalid.length > 0) {
    throw new Error(`Unknown module(s): ${invalid.join(", ")}. Valid: ${MODULES.join(", ")}`);
  }
  return MODULES.filter((m) => requested.includes(m));
}

const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
const client = new pg.Client({ connectionString: url });
await client.connect();

// ── shared fixtures ─────────────────────────────────────────────────────

function slug(part: string): string {
  return part
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

function emailFor(first: string, last: string): string {
  return `${slug(first)}.${slug(last)}@example.com`;
}

function phoneFor(i: number): string {
  const n = 611000000 + i * 1013;
  const s = n.toString();
  return `+34 ${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 9)}`;
}

function dniFor(i: number): string {
  const digits = (i + 1).toString().padStart(8, "0");
  const letters = "TRWAGMYFPDXBNJZSQVHLCKE";
  return `${digits}${letters[Number(digits) % 23]}`;
}

const UNIVERSITIES = [
  "Universidade da Coruña",
  "Universidade de Santiago de Compostela",
  "Universidade de Vigo",
  "Universitat Politècnica de Catalunya",
  "Universidad Politécnica de Madrid",
];

const STAFF = [
  { first: "Marta", last: "Blanco" },
  { first: "Rubén", last: "Otero" },
  { first: "Carmen", last: "Freire" },
];

const JUDGES = [
  { first: "Alejandro", last: "Vidal" },
  { first: "Patricia", last: "Nogueira" },
  { first: "Ignacio", last: "Cabrera" },
  { first: "Beatriz", last: "Seoane" },
];

const SPONSOR_REPS = [
  { first: "Laura", last: "Domínguez" },
  { first: "Tomás", last: "Iglesias" },
  { first: "Sara", last: "Pombo" },
];

type Participant = {
  first: string;
  last: string;
  universityIndex: number;
  studies:
    | "high_school"
    | "vocational_training"
    | "bachelors_degree"
    | "masters_degree"
    | "phd"
    | "other";
  major: string;
  gradYear: string;
  city: string;
  gender: "male" | "female" | "other";
  dob: string;
  motivation: string;
  firstHackathon: boolean;
  firstHackUDC: boolean;
  language: "en" | "es" | "gl";
};

const PARTICIPANTS = participants as Participant[];

const SPONSOR_COMPANIES = [
  {
    name: "Nimbus Cloud Systems",
    website: "https://nimbuscloud.example",
    blurb: "Managed cloud infrastructure and observability tooling.",
  },
  {
    name: "Solventra Robotics",
    website: "https://solventra.example",
    blurb: "Robotics kits and embedded platforms for makers and industry.",
  },
  {
    name: "Brightline Analytics",
    website: "https://brightline.example",
    blurb: "Data pipelines and analytics for growing product teams.",
  },
];

const CHALLENGES = [
  {
    title: "Best Use of AI",
    description:
      "Open to any project that puts AI or ML at the center of solving a real problem, not just bolted on as a feature.",
    criteria:
      "Judged on the creativity and effectiveness of the AI/ML approach, and whether it meaningfully improves the experience over a non-AI version.",
  },
  {
    title: "Best Hardware Hack",
    description:
      "For teams who got their hands dirty with sensors, microcontrollers, or anything that isn't purely software.",
    criteria:
      "Judged on technical execution of the hardware integration and how well it's demonstrated live.",
  },
  {
    title: "Best Beginner Hack",
    description:
      "For teams where most members are at their first or second hackathon — polish matters less than what you learned.",
    criteria:
      "Judged on scope appropriate to experience level, what the team learned, and clarity of the demo.",
  },
];

const PROJECTS = [
  {
    name: "EcoRoute",
    tagline:
      "A cycling route planner that optimizes for air quality and traffic safety instead of just distance.",
    repoSlug: "ecoroute",
  },
  {
    name: "StudyBuddy AI",
    tagline: "Turns lecture notes and slides into flashcards and practice quizzes automatically.",
    repoSlug: "studybuddy-ai",
  },
  {
    name: "SafeWalk",
    tagline:
      "A wearable + companion app that alerts chosen contacts if you go off your usual route walking home.",
    repoSlug: "safewalk",
  },
  {
    name: "CampusConnect",
    tagline:
      "Helps first-year students find study groups and clubs matching their course schedule.",
    repoSlug: "campusconnect",
  },
];

// ── helpers ──────────────────────────────────────────────────────────────

interface SeedUser {
  email: string;
  name: string;
  surname: string;
  language?: "en" | "es" | "gl";
  dni?: string;
}

async function upsertUsers(users: SeedUser[], roleId?: number): Promise<void> {
  const unique = [...new Map(users.map((user) => [user.email, user])).values()];
  if (!unique.length) return;
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO users (email, name, surname, email_verified, language, dni)
     SELECT email, name, surname, true, language, dni
       FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
         AS u(email, name, surname, language, dni)
     ON CONFLICT (email) DO UPDATE SET updated_at = now() RETURNING id`,
    [
      unique.map((u) => u.email),
      unique.map((u) => u.name),
      unique.map((u) => u.surname),
      unique.map((u) => u.language ?? "en"),
      unique.map((u) => u.dni ?? null),
    ],
  );
  if (roleId != null)
    await client.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT id, $2 FROM unnest($1::int[]) AS t(id) ON CONFLICT DO NOTHING`,
      [rows.map((row) => row.id), roleId],
    );
}

async function ensureRole(name: string, capabilities: string[]): Promise<number> {
  const role = await client.query(
    `INSERT INTO roles (name, position, event_access)
     SELECT $1, COALESCE(MAX(position), 0) + 1, true FROM roles
     ON CONFLICT (name) DO UPDATE SET event_access = true
     RETURNING id`,
    [name],
  );
  const roleId = role.rows[0].id;
  if (capabilities.length)
    await client.query(
      `INSERT INTO role_capabilities (role_id, capability, state)
       SELECT $1, capability, 'allow' FROM unnest($2::text[]) AS t(capability)
       ON CONFLICT (role_id, capability) DO UPDATE SET state = 'allow'`,
      [roleId, [...new Set(capabilities)]],
    );
  return roleId;
}

/** #1021: identify fixture participants independently of their assigned roles. */
async function seededParticipants(): Promise<{ id: number; email: string }[]> {
  const res = await client.query(
    `SELECT id, email FROM users
     WHERE email = ANY($1)
     ORDER BY email`,
    [PARTICIPANTS.map((p) => emailFor(p.first, p.last))],
  );
  return res.rows;
}

// ── users ────────────────────────────────────────────────────────────────

async function seedUsers(): Promise<void> {
  const admin = await client.query(`SELECT id FROM users WHERE email = 'admin@hackos.local'`);
  const adminId = admin.rows[0]?.id ?? null;

  await client.query(
    `INSERT INTO universities (name, proposed_by) SELECT name, $2 FROM unnest($1::text[]) AS t(name)
     ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name`,
    [[...new Set(UNIVERSITIES)], adminId],
  );

  const staffRole = await ensureRole("mock:staff", [
    CAPABILITIES.USERS_READ,
    CAPABILITIES.ACCREDIT_SCAN,
    CAPABILITIES.PRESENCE_SCAN,
    CAPABILITIES.ACTIVITY_SCAN,
    CAPABILITIES.LOGISTICS_STATS,
    CAPABILITIES.QUEUE_OPERATE,
  ]);
  const judgeRole = await ensureRole("mock:judge", [CAPABILITIES.JUDGE_PANEL]);
  const sponsorRole = await ensureRole("mock:sponsor", []);

  for (const [people, roleId] of [
    [STAFF, staffRole],
    [JUDGES, judgeRole],
    [SPONSOR_REPS, sponsorRole],
  ] as const) {
    await upsertUsers(
      people.map((person) => ({
        email: emailFor(person.first, person.last),
        name: person.first,
        surname: person.last,
      })),
      roleId,
    );
  }
  await upsertUsers(
    PARTICIPANTS.map((person, index) => ({
      email: emailFor(person.first, person.last),
      name: person.first,
      surname: person.last,
      language: person.language,
      dni: dniFor(index),
    })),
  );

  console.log(
    `users: ${PARTICIPANTS.length} participants, ${STAFF.length} staff, ${JUDGES.length} judges, ${SPONSOR_REPS.length} sponsor reps, ${UNIVERSITIES.length} universities`,
  );
}

// ── enterprises ──────────────────────────────────────────────────────────

async function seedEnterprises(): Promise<void> {
  const sponsorUsers = await client.query(
    `SELECT u.id, u.email FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id
     WHERE r.name = 'mock:sponsor' AND ur.event_key = current_edition() AND u.email LIKE '%@example.com'
     ORDER BY u.email`,
  );
  if (sponsorUsers.rows.length === 0) {
    console.log("enterprises: skipped — no sponsor rep users found, run the `users` module first");
    return;
  }

  const companies = SPONSOR_COMPANIES.map((company, i) => ({
    ...company,
    priority: i + 1,
    directorId: sponsorUsers.rows[i % sponsorUsers.rows.length].id as number,
  }));
  const enterprises = await client.query<{ id: number; name: string }>(
    `INSERT INTO enterprises (name, website, priority, director_id)
     SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::int[])
     ON CONFLICT (event_key, name) DO UPDATE SET priority = EXCLUDED.priority, website = EXCLUDED.website
     RETURNING id, name`,
    [
      companies.map((c) => c.name),
      companies.map((c) => c.website),
      companies.map((c) => c.priority),
      companies.map((c) => c.directorId),
    ],
  );
  const enterpriseIds = new Map(enterprises.rows.map((row) => [row.name, row.id]));
  const links = companies.map((c) => ({
    enterpriseId: enterpriseIds.get(c.name) as number,
    userId: c.directorId,
  }));
  const linked = await client.query(
    `INSERT INTO sponsors (enterprise_id, user_id)
     SELECT t.enterprise_id, t.user_id FROM unnest($1::int[], $2::int[]) AS t(enterprise_id, user_id)
      WHERE NOT EXISTS (
        SELECT 1 FROM sponsors s WHERE s.enterprise_id = t.enterprise_id AND s.user_id = t.user_id
      )`,
    [links.map((l) => l.enterpriseId), links.map((l) => l.userId)],
  );
  const createdSponsors = linked.rowCount ?? 0;

  console.log(
    `enterprises: ${SPONSOR_COMPANIES.length} companies, ${createdSponsors} sponsor links`,
  );
}

// ── applications ─────────────────────────────────────────────────────────

type FormField = {
  key: string;
  kind: string;
  label?: { en?: string; es?: string; gl?: string };
  options?: { value: string; label?: { en?: string; es?: string; gl?: string } }[];
  required?: boolean;
  validation?: { text_condition?: string };
};

function labelOf(field: FormField): string {
  return (field.label?.en ?? field.key).toLowerCase();
}

function fieldValue(
  field: FormField,
  p: Participant,
  index: number,
  universityName: string,
): unknown {
  const label = labelOf(field);

  if (field.kind === "university") return universityName;

  if (field.kind === "select") {
    if (label.includes("studies")) return p.studies;
    if (label.includes("gender")) return p.gender;
    if (label.includes("graduate") || label.includes("year")) return p.gradYear;
    const opts = field.options ?? [];
    return opts[index % Math.max(opts.length, 1)]?.value ?? null;
  }

  if (field.kind === "date") return p.dob;
  if (field.kind === "textarea") return p.motivation;

  if (field.kind === "checkbox") {
    if (label.includes("terms") || label.includes("privacy") || label.includes("code of conduct"))
      return true;
    if (label.includes("first") && label.includes("hackudc")) return p.firstHackUDC;
    if (label.includes("first") && label.includes("hackathon")) return p.firstHackathon;
    return true;
  }

  if (field.kind === "file") {
    return {
      url: `https://storage.hackos.dev/cv/${slug(p.first)}-${slug(p.last)}.pdf`,
      filename: "cv.pdf",
    };
  }

  if (field.kind === "text") {
    if (label.includes("major") || label.includes("degree")) return p.major;
    if (label.includes("location") || label.includes("joining")) return p.city;
    if (label.includes("phone")) return phoneFor(index);
    if (label.includes("dni") || label.includes("passport") || label.includes("id"))
      return dniFor(index);
    if (field.validation?.text_condition === "url" || label.includes("github")) {
      if (label.includes("github")) return `https://github.com/${slug(p.first)}${slug(p.last)}`;
      if (label.includes("linkedin"))
        return `https://www.linkedin.com/in/${slug(p.first)}-${slug(p.last)}`;
      if (label.includes("site")) return `https://${slug(p.first)}${slug(p.last)}.example`;
      return `https://${slug(p.first)}${slug(p.last)}.example`;
    }
    return `${p.first} ${p.last}`;
  }

  return null;
}

const FALLBACK_APPLICATION_TEMPLATE: FormField[] = [
  {
    key: "major",
    kind: "text",
    label: {
      en: "What's your major/degree?",
      es: "¿Cuál es tu especialidad o titulación?",
      gl: "Cal é a túa especialidade ou titulación?",
    },
    required: true,
  },
  {
    key: "location",
    kind: "text",
    label: {
      en: "Where are you joining us from?",
      es: "¿Desde dónde te unes?",
      gl: "Dende onde te unes?",
    },
    required: true,
  },
  {
    key: "motivation",
    kind: "textarea",
    label: {
      en: "What motivates you to join?",
      es: "¿Qué te motiva a participar?",
      gl: "Que che motiva a participar?",
    },
    required: true,
  },
  {
    key: "github",
    kind: "text",
    label: { en: "GitHub", es: "GitHub", gl: "GitHub" },
    validation: { text_condition: "url" },
  },
];

/** H54: every response must bind to the application's current immutable form snapshot. */
async function ensureCurrentApplicationFormVersion(
  applicationId: number,
): Promise<number | string> {
  await client.query(
    `INSERT INTO application_form_versions (application_id, version, template, sections)
     SELECT id, current_form_version, template, sections
       FROM applications
      WHERE id = $1
     ON CONFLICT (application_id, version) DO NOTHING`,
    [applicationId],
  );
  const { rows } = await client.query<{ id: number | string }>(
    `SELECT fv.id
       FROM application_form_versions fv
       JOIN applications a ON a.id = fv.application_id
      WHERE a.id = $1
        AND fv.version = a.current_form_version
      LIMIT 1`,
    [applicationId],
  );
  if (rows[0]?.id == null) {
    throw new Error(`Expected current form version for application ${applicationId}`);
  }
  return rows[0].id;
}

async function seedApplications(): Promise<void> {
  const seeded = await client.query<{ id: number }>(
    `SELECT id FROM roles WHERE seed_key = 'participant' AND deleted_at IS NULL`,
  );
  const participantRoleId = seeded.rows[0]?.id ?? (await ensureRole("Hacker", []));
  const existing = await client.query(
    `SELECT a.id, a.name, a.template FROM applications a
     JOIN application_grants_roles agr ON agr.application_id = a.id
     WHERE agr.role_id = $1 ORDER BY a.id LIMIT 1`,
    [participantRoleId],
  );

  let applicationId: number;
  let template: FormField[];
  if (existing.rows.length > 0) {
    applicationId = existing.rows[0].id;
    template = existing.rows[0].template as FormField[];
  } else {
    const created = await client.query(
      `INSERT INTO applications (name, template, description, capacity)
       VALUES ('Participant Application', $1, 'Seed fallback participant application', 500)
       RETURNING id`,
      [JSON.stringify(FALLBACK_APPLICATION_TEMPLATE)],
    );
    applicationId = created.rows[0].id;
    template = FALLBACK_APPLICATION_TEMPLATE;
  }
  const formVersionId = await ensureCurrentApplicationFormVersion(applicationId);

  await client.query(
    `INSERT INTO application_grants_roles (application_id, role_id)
     VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [applicationId, participantRoleId],
  );

  const participantUsers = await client.query(
    `SELECT id, email FROM users WHERE email = ANY($1)
     ORDER BY email`,
    [PARTICIPANTS.map((p) => emailFor(p.first, p.last))],
  );
  if (participantUsers.rows.length === 0) {
    console.log(
      "applications: form ready, but no seeded participants found — run the `users` module first",
    );
    return;
  }

  const participantByEmail = new Map<string, Participant>(
    PARTICIPANTS.map((p) => [emailFor(p.first, p.last), p]),
  );

  const statuses = [
    "confirmed",
    "confirmed",
    "confirmed",
    "confirmed",
    "accepted",
    "rejected",
    "review",
  ];
  const submissions = participantUsers.rows.flatMap((row, i) => {
    const person = participantByEmail.get(row.email);
    if (!person) return [];
    const universityName = UNIVERSITIES[person.universityIndex] ?? UNIVERSITIES[0]!;
    const responses: Record<string, unknown> = {};
    for (const field of template)
      responses[field.key] = fieldValue(field, person, i, universityName);
    return [
      {
        userId: row.id as number,
        status: statuses[i % statuses.length],
        responses: JSON.stringify(responses),
      },
    ];
  });
  if (submissions.length) {
    await client.query(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses, submitted_at, confirmed_at)
       SELECT user_id, $2, $3, status::app_response_status, responses, now(), CASE WHEN status = 'confirmed' THEN now() END
         FROM unnest($1::int[], $4::text[], $5::jsonb[]) AS t(user_id, status, responses)
       ON CONFLICT (user_id, application_id) DO UPDATE SET
         application_form_version_id = EXCLUDED.application_form_version_id,
         status = EXCLUDED.status, responses = EXCLUDED.responses`,
      [
        submissions.map((s) => s.userId),
        applicationId,
        formVersionId,
        submissions.map((s) => s.status),
        submissions.map((s) => s.responses),
      ],
    );
    const confirmedIds = submissions.filter((s) => s.status === "confirmed").map((s) => s.userId);
    if (confirmedIds.length)
      await client.query(
        `INSERT INTO user_roles (user_id, role_id, source)
       SELECT user_id, $2, 'mock_application_confirmed' FROM unnest($1::int[]) AS t(user_id)
       ON CONFLICT DO NOTHING`,
        [confirmedIds, participantRoleId],
      );
  }
  const count = submissions.length;

  console.log(
    `applications: form #${applicationId} ("${existing.rows[0]?.name ?? "Participant Application"}"), ${count} responses`,
  );
}

// ── projects ─────────────────────────────────────────────────────────────

async function seedProjects(): Promise<void> {
  const admin = await client.query(`SELECT id FROM users WHERE email = 'admin@hackos.local'`);
  const adminId = admin.rows[0]?.id;
  if (!adminId) {
    console.log("projects: skipped — bootstrap admin not found, run the base seed first");
    return;
  }

  const sponsors = await client.query(
    `SELECT s.id, e.name FROM sponsors s
     JOIN enterprises e ON e.id = s.enterprise_id
     WHERE e.name = ANY($1)
     ORDER BY e.name`,
    [SPONSOR_COMPANIES.map((c) => c.name)],
  );

  const existingChallenges = await client.query<{ id: number; title: string }>(
    `SELECT DISTINCT ON (title) id, title FROM challenges WHERE title = ANY($1::text[]) ORDER BY title, id`,
    [CHALLENGES.map((c) => c.title)],
  );
  const challengeIdByTitle = new Map(existingChallenges.rows.map((row) => [row.title, row.id]));
  const missingChallenges = CHALLENGES.map((challenge, i) => ({ challenge, i })).filter(
    ({ challenge }) => !challengeIdByTitle.has(challenge.title),
  );
  if (missingChallenges.length > 0) {
    if (sponsors.rows.length === 0) {
      console.log("projects: skipped — no sponsors found, run the `enterprises` module first");
      return;
    }
    const created = await client.query<{ id: number; title: string }>(
      `INSERT INTO challenges (author, title, description, criteria, visibility)
       SELECT t.author, t.title, t.description, t.criteria, 'visible'
         FROM unnest($1::int[], $2::text[], $3::text[], $4::text[])
              AS t(author, title, description, criteria)
       RETURNING id, title`,
      [
        missingChallenges.map(({ i }) => sponsors.rows[i % sponsors.rows.length].id as number),
        missingChallenges.map(({ challenge }) => challenge.title),
        missingChallenges.map(({ challenge }) => challenge.description),
        missingChallenges.map(({ challenge }) => challenge.criteria),
      ],
    );
    for (const row of created.rows) challengeIdByTitle.set(row.title, row.id);
  }
  const challengeIds = CHALLENGES.map((c) => challengeIdByTitle.get(c.title) as number);

  // #1021: every demo queue needs a room pooled into its owning enterprise.
  const roomNames = challengeIds.map((_, index) =>
    index === 0 ? "Main Hall" : `Demo Room ${index + 1}`,
  );
  const existingRooms = await client.query<{ id: number; name: string }>(
    `SELECT DISTINCT ON (name) id, name FROM rooms WHERE name = ANY($1::text[]) ORDER BY name, id`,
    [roomNames],
  );
  const roomIdByName = new Map(existingRooms.rows.map((row) => [row.name, row.id]));
  const missingRooms = roomNames.filter((name) => !roomIdByName.has(name));
  if (missingRooms.length > 0) {
    const created = await client.query<{ id: number; name: string }>(
      `INSERT INTO rooms (name, location, status)
       SELECT name, 'CITIC Building, Ground Floor', 'active' FROM unnest($1::text[]) AS t(name)
       RETURNING id, name`,
      [missingRooms],
    );
    for (const row of created.rows) roomIdByName.set(row.name, row.id);
  }
  const roomIds = roomNames.map((name) => {
    const id = roomIdByName.get(name);
    if (!id) throw new Error("Could not create the mock room");
    return id;
  });
  await client.query(
    `INSERT INTO room_queue_state (room_id) SELECT unnest($1::int[]) ON CONFLICT DO NOTHING`,
    [roomIds],
  );
  await client.query(
    `INSERT INTO room_enterprises (room_id, enterprise_id)
     SELECT t.room_id, qg.enterprise_id
       FROM unnest($1::int[], $2::int[]) AS t(room_id, challenge_id)
       JOIN queue_group_challenges qgc ON qgc.challenge_id = t.challenge_id
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
     ON CONFLICT (room_id) DO UPDATE SET enterprise_id = EXCLUDED.enterprise_id`,
    [roomIds, challengeIds],
  );
  await client.query(
    `INSERT INTO room_queue_groups (room_id, queue_group_id)
     SELECT t.room_id, qgc.queue_group_id
       FROM unnest($1::int[], $2::int[]) AS t(room_id, challenge_id)
       JOIN queue_group_challenges qgc ON qgc.challenge_id = t.challenge_id
     ON CONFLICT (room_id) DO UPDATE SET queue_group_id = EXCLUDED.queue_group_id`,
    [roomIds, challengeIds],
  );

  const participants = await seededParticipants();
  const teamSize = 4;
  const existingRepos = await client.query<{ id: number; name: string }>(
    `SELECT DISTINCT ON (name) id, name FROM repos WHERE name = ANY($1::text[]) ORDER BY name, id`,
    [PROJECTS.map((p) => p.name)],
  );
  const repoIdByName = new Map(existingRepos.rows.map((row) => [row.name, row.id]));
  const missingProjects = PROJECTS.filter((project) => !repoIdByName.has(project.name));
  if (missingProjects.length > 0) {
    const created = await client.query<{ id: number; name: string }>(
      `INSERT INTO repos (name, description, github_url, submission_status, submitted_at, created_by)
       SELECT t.name, t.description, t.github_url, 'submitted', now(), $4
         FROM unnest($1::text[], $2::text[], $3::text[]) AS t(name, description, github_url)
       RETURNING id, name`,
      [
        missingProjects.map((p) => p.name),
        missingProjects.map((p) => p.tagline),
        missingProjects.map((p) => `https://github.com/hackudc-demo/${p.repoSlug}`),
        adminId,
      ],
    );
    for (const row of created.rows) repoIdByName.set(row.name, row.id);
  }
  const memberRepoIds: number[] = [];
  const memberUserIds: number[] = [];
  const entryRepoIds: number[] = [];
  const entryChallengeIds: number[] = [];
  PROJECTS.forEach((project, i) => {
    const repoId = repoIdByName.get(project.name);
    if (!repoId) return;
    for (const member of participants.slice(i * teamSize, i * teamSize + teamSize)) {
      memberRepoIds.push(repoId);
      memberUserIds.push(member.id);
    }
    const challengeId = challengeIds[i % Math.max(challengeIds.length, 1)];
    if (!challengeId) return;
    entryRepoIds.push(repoId);
    entryChallengeIds.push(challengeId);
  });
  const repoCount = PROJECTS.filter((p) => repoIdByName.has(p.name)).length;
  await client.query(
    `INSERT INTO submissions (repo_id, user_id)
     SELECT * FROM unnest($1::int[], $2::int[]) ON CONFLICT DO NOTHING`,
    [memberRepoIds, memberUserIds],
  );
  await client.query(
    `INSERT INTO project_challenges (repo_id, challenge_id)
     SELECT * FROM unnest($1::int[], $2::int[]) ON CONFLICT DO NOTHING`,
    [entryRepoIds, entryChallengeIds],
  );
  const entries = await client.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status)
     SELECT t.challenge_id, t.repo_id, 'waiting'
       FROM unnest($1::int[], $2::int[]) AS t(challenge_id, repo_id)
     ON CONFLICT (challenge_id, repo_id) DO NOTHING`,
    [entryChallengeIds, entryRepoIds],
  );
  const queueCount = entries.rowCount ?? 0;

  console.log(
    `projects: ${challengeIds.length} challenges, ${challengeIds.length} rooms, ${repoCount} repos, ${queueCount} queue entries`,
  );
}

// ── tickets ──────────────────────────────────────────────────────────────

async function seedTickets(): Promise<void> {
  const confirmed = await client.query(
    `SELECT DISTINCT u.id AS user_id FROM users u
      JOIN user_event_access uea ON uea.user_id = u.id
     WHERE u.email LIKE '%@example.com'
       AND u.account_state = 'active' AND u.anonymized_at IS NULL`,
  );
  if (confirmed.rows.length === 0) {
    console.log(
      "tickets: skipped — no event-access users found, run the `users` or `applications` module first",
    );
    return;
  }

  const userIds = confirmed.rows.map((row) => row.user_id as number);
  const tokens = userIds.map(
    (id) => `seed-ticket-${id}-${Math.random().toString(36).slice(2, 10)}`,
  );
  const inserted = await client.query(
    `INSERT INTO tickets (user_id, token)
     SELECT user_id, token FROM unnest($1::int[], $2::text[]) AS t(user_id, token)
     ON CONFLICT (user_id, event_key) DO NOTHING RETURNING user_id`,
    [userIds, tokens],
  );
  const count = inserted.rowCount ?? 0;

  console.log(`tickets: ${count} issued (${confirmed.rows.length - count} already existed)`);
}

// ── runner ───────────────────────────────────────────────────────────────

const runners: Record<Module, () => Promise<void>> = {
  users: seedUsers,
  enterprises: seedEnterprises,
  applications: seedApplications,
  projects: seedProjects,
  tickets: seedTickets,
};

try {
  const modules = selectedModules();
  console.log(`Seeding mock data: ${modules.join(", ")}`);
  for (const mod of modules) {
    await client.query("BEGIN");
    try {
      await runners[mod]();
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
  console.log("Done.");
} finally {
  await client.end();
}
