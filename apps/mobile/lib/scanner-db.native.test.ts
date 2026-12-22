let mockLegacyRosterExists = true;
const mockExecStatements: string[] = [];
const mockRunStatements: Array<{ sql: string; args: unknown[] }> = [];

class FakeDatabase {
  async execAsync(sql: string): Promise<void> {
    mockExecStatements.push(sql);
  }

  async runAsync(sql: string, ...args: unknown[]): Promise<{ changes: number }> {
    mockRunStatements.push({ sql, args });
    return { changes: 1 };
  }

  async getAllAsync<T>(sql = ""): Promise<T[]> {
    const table = sql.match(/table_info\(([^)]+)\)/)?.[1];
    const columns: Record<string, string[]> = {
      scanner_people: ["user_id", "ticket_token", "badge_id", "encrypted_payload"],
      revoked_badges: ["badge_id"],
      revoked_tickets: ["ticket_token"],
      scanner_activities: [
        "id",
        "name",
        "category",
        "requires_scan",
        "starts_at",
        "primary_language",
        "name_i18n",
        "description_i18n",
      ],
      scanner_activity_states: ["user_id", "activity_id", "scan_count"],
      scanner_metadata: ["key", "value"],
      pending_scans: [
        "id",
        "kind",
        "created_by_user_id",
        "encrypted_payload",
        "status",
        "attempts",
        "last_error",
        "created_at",
        "acknowledged_at",
        "clock_corrected",
      ],
      scanner_sync_errors: [
        "id",
        "scan_id",
        "created_by_user_id",
        "kind",
        "error_type",
        "message",
        "occurred_at",
      ],
    };
    return (columns[table ?? ""] ?? []).map((name) => ({ name })) as T[];
  }

  async withTransactionAsync(work: () => Promise<void>): Promise<void> {
    await work();
  }

  async withExclusiveTransactionAsync(
    work: (transaction: FakeDatabase) => Promise<void>,
  ): Promise<void> {
    await work(this);
  }

  async closeAsync(): Promise<void> {}
}

const mockDatabase = new FakeDatabase();

jest.mock("expo-file-system", () => ({
  Directory: class {
    private path: string;
    constructor(...parts: Array<string | { uri: string }>) {
      this.path = parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
    }
    get uri() {
      // Android's Directory.uri getter constructs java.io.File(URI), even
      // when the directory contains no database and nobody has signed in.
      if (!this.path.startsWith("file://")) throw new Error("URI is not absolute");
      return this.path;
    }
    exists = true;
    create() {}
  },
  File: class {
    uri: string;
    constructor(...parts: Array<string | { uri: string }>) {
      this.uri = parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
    }
    get exists() {
      if (!this.uri.startsWith("file://")) throw new Error("URI is not absolute");
      return mockLegacyRosterExists && this.uri.endsWith("/cache/hackos-scanner-roster.db");
    }
    lastModified = null;
    name = "file";
    async copy() {}
    delete() {
      mockLegacyRosterExists = false;
    }
  },
  Paths: {
    cache: { uri: "file:///data/user/0/md.dani.hackos/cache" },
    document: { uri: "file:///data/user/0/md.dani.hackos/files" },
  },
}));

jest.mock("expo-sqlite", () => ({
  defaultDatabaseDirectory: "/data/user/0/md.dani.hackos/files/SQLite",
  deleteDatabaseAsync: jest.fn(),
  openDatabaseAsync: jest.fn(async () => mockDatabase),
}));

jest.mock("./scanner-crypto", () => ({
  decryptJson: jest.fn(),
  encryptJson: jest.fn(async (payload: unknown) => {
    const name = (payload as { name?: string }).name;
    return `encrypted-${name ?? ""}`;
  }),
  getQueueKey: jest.fn(),
  getRosterKey: jest.fn(async () => "roster-key"),
  resetQueueKey: jest.fn(),
  resetRosterKey: jest.fn(),
}));

jest.mock("./scanner-model", () => ({ revokedBadgesFromSnapshot: jest.fn(() => []) }));
jest.mock("./scanner-roster-backup", () => ({
  clearRosterBackup: jest.fn(),
  loadRosterBackup: jest.fn(async () => null),
  saveRosterBackup: jest.fn(async () => undefined),
}));

import * as SQLite from "expo-sqlite";
import { encryptJson } from "./scanner-crypto";
import { applyScannerSnapshot, enqueueLocalScan, wipeAttendanceRoster } from "./scanner-db.native";
import type { ScannerSnapshot } from "./scanner-types";

function snapshot(name: string): ScannerSnapshot {
  return {
    generatedAt: `2026-01-01T00:00:0${name === "A" ? "1" : "2"}.000Z`,
    people: [
      {
        userId: name === "A" ? 1 : 2,
        email: `${name.toLowerCase()}@example.test`,
        role: "Participant",
        hasCapabilities: false,
        isEnterpriseJudge: false,
        eventAccess: true,
        ticketToken: `ticket-${name}`,
        badgeId: `badge-${name}`,
        revokedBadgeIds: [],
        name,
        surname: "User",
        dni: null,
        accepted: true,
        confirmed: true,
        intolerances: [],
        foodIntoleranceNotes: null,
        notes: null,
        lastPresenceKind: null,
        lastPresenceAt: null,
      },
    ],
    activities: [
      {
        id: name === "A" ? 10 : 20,
        name: `Activity ${name}`,
        category: "activity",
        requiresScan: true,
        startsAt: null,
        primaryLanguage: "en",
        nameI18n: {},
        descriptionI18n: {},
      },
    ],
    activityStates: [
      { userId: name === "A" ? 1 : 2, activityId: name === "A" ? 10 : 20, count: 0 },
    ],
  };
}

describe("native scanner roster generation fencing", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockExecStatements.length = 0;
    mockRunStatements.length = 0;
    jest.mocked(encryptJson).mockImplementation(async (payload: unknown) => {
      const name = (payload as { name?: string }).name;
      return `encrypted-${name ?? ""}`;
    });
  });

  it("does not install a delayed account-A snapshot after sign-out and account-B sync", async () => {
    let releaseA!: () => void;
    const aEncryptionStarted = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    let aStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      aStarted = resolve;
    });
    jest.mocked(encryptJson).mockImplementation(async (payload: unknown) => {
      const name = (payload as { name?: string }).name;
      if (name === "A") {
        aStarted();
        await aEncryptionStarted;
      }
      return `encrypted-${name ?? ""}`;
    });

    const accountASnapshot = applyScannerSnapshot(snapshot("A"), 1);
    await started;
    const signOut = wipeAttendanceRoster(1);
    const accountBSnapshot = applyScannerSnapshot(snapshot("B"), 2);
    releaseA();

    await Promise.all([accountASnapshot, signOut, accountBSnapshot]);

    const installedSnapshots = mockRunStatements.filter(({ sql }) =>
      sql.includes("INSERT INTO scanner_people"),
    );
    expect(installedSnapshots).toHaveLength(1);
    expect(installedSnapshots[0]?.args).toContain("encrypted-B");
    expect(installedSnapshots[0]?.args).not.toContain("encrypted-A");
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledWith("hackos-scanner-roster.db");
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalledWith(
      "hackos-scanner-roster.db",
      undefined,
      "cache://",
    );
  });

  it("does not create the ownerless legacy database on a fresh queue", async () => {
    jest.mocked(SQLite.openDatabaseAsync).mockClear();

    await enqueueLocalScan(
      { kind: "accreditation", ticketToken: "ticket-A", badgeId: "badge-A", method: "manual" },
      7,
    );

    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledWith("hackos-scanner-queue.db");
  });

  it("stores a native Date timestamp as text in scanner metadata", async () => {
    const generatedAt = new Date("2026-01-01T00:00:03.000Z");
    const revivedSnapshot = {
      ...snapshot("A"),
      generatedAt,
    } as unknown as ScannerSnapshot;

    await applyScannerSnapshot(revivedSnapshot, 7);

    const metadataInsert = mockRunStatements.find(({ sql }) =>
      sql.includes("INSERT INTO scanner_metadata"),
    );
    expect(metadataInsert?.args).toEqual([generatedAt.toISOString()]);
  });

  it("commits scannable activities before a delayed roster encryption completes", async () => {
    let releaseEncryption!: () => void;
    const encryptionGate = new Promise<void>((resolve) => {
      releaseEncryption = resolve;
    });
    jest.mocked(encryptJson).mockImplementation(async () => {
      await encryptionGate;
      return "encrypted-A";
    });

    const write = applyScannerSnapshot(snapshot("A"), 1);
    // Database initialization performs several async schema checks before it
    // reaches the activity transaction; wait for that observable boundary,
    // not an arbitrary number of microtasks.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (mockRunStatements.some(({ sql }) => sql.includes("INSERT INTO scanner_activities")))
        break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(
      mockRunStatements.some(
        ({ sql, args }) =>
          sql.includes("INSERT INTO scanner_activities") && args.includes("Activity A"),
      ),
    ).toBe(true);
    expect(mockRunStatements.some(({ sql }) => sql.includes("INSERT INTO scanner_people"))).toBe(
      false,
    );

    releaseEncryption();
    await write;
  });
});

it.each([
  ["a fresh Android install before its first sign-in", false],
  ["an older Android roster", true],
])("clears both scanner stores during an environment switch with %s", async (_scenario, legacyRosterExists) => {
  mockLegacyRosterExists = legacyRosterExists;
  mockExecStatements.length = 0;
  await jest.isolateModulesAsync(async () => {
    const scanner = jest.requireActual<typeof import("./scanner-db.native")>("./scanner-db.native");
    await expect(
      Promise.all([scanner.wipeAttendanceRoster(), scanner.wipeAllOfflineScanQueues()]),
    ).resolves.toEqual([undefined, undefined]);
  });
  expect(mockLegacyRosterExists).toBe(false);
  expect(mockExecStatements.some((sql) => sql.includes("DELETE FROM scanner_people"))).toBe(true);
  expect(mockExecStatements.some((sql) => sql.includes("DELETE FROM pending_scans"))).toBe(true);
});

it("leaves the queue readable by older builds, which require its exact columns (H25)", async () => {
  const { DatabaseSync } = jest.requireActual<typeof import("node:sqlite")>("node:sqlite");
  const sqlite = new DatabaseSync(":memory:");
  const args = (values: unknown[]) => values as string[];
  const real = {
    execAsync: async (sql: string) => sqlite.exec(sql),
    runAsync: async (sql: string, ...values: unknown[]) => sqlite.prepare(sql).run(...args(values)),
    getAllAsync: async (sql: string, ...values: unknown[]) =>
      sqlite.prepare(sql).all(...args(values)),
    withTransactionAsync: async (work: () => Promise<void>) => work(),
    withExclusiveTransactionAsync: async (work: (db: unknown) => Promise<void>) => work(real),
    closeAsync: async () => undefined,
  };
  await jest.isolateModulesAsync(async () => {
    const isolated = jest.requireMock<typeof SQLite>("expo-sqlite");
    jest.mocked(isolated.openDatabaseAsync).mockResolvedValue(real as never);
    const scanner = jest.requireActual<typeof import("./scanner-db.native")>("./scanner-db.native");
    const payload = {
      kind: "accreditation",
      ticketToken: "T",
      badgeId: "B",
      method: "qr",
    } as const;
    await scanner.enqueueLocalScan(payload, 7, "scan-1");
    await scanner.failScan("scan-1", "http_409", 7);
    await scanner.amendRejectedScan("scan-1", 7, { payload, clockCorrected: true });
    expect(await scanner.pendingScans(7)).toEqual([
      expect.objectContaining({ id: "scan-1", clockCorrected: true, rejections: 2 }),
    ]);
    const columns = sqlite.prepare("PRAGMA table_info(pending_scans)").all();
    expect(columns.map((column) => column.name)).not.toContain("rejections");
    sqlite.exec("DELETE FROM pending_scans");
    expect(sqlite.prepare("SELECT * FROM scan_rejections").all()).toEqual([]);
  });
});
