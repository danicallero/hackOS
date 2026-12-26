import "dotenv/config";
import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

const baseDatabaseUrl = new URL(
  process.env.TEST_DATABASE_URL ?? "postgres://hackos:hackos@localhost:5433/hackos_test",
);

// H53: every shard is one database and one serial Vitest run. A CI runner has four CPUs, enough for
// two of them at once.
const SHARDS = 8;
const JOBS = 4;
// Starting the app for a file takes about as long as this many tests.
const FILE_COST = 4;

const bucketFor = (shardNumber) => `${process.env.S3_BUCKET ?? "hackos"}-shard-${shardNumber}`;

// #992: exact paths, never Vitest substring filters.
async function discoverTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return discoverTests(path);
      return entry.isFile() && entry.name.endsWith(".test.ts") ? [path] : [];
    }),
  );
  return files.flat().sort();
}

/**
 * Longest first, each to the shard with the least work so far. The suites that read Mailpit clear one
 * shared inbox, so they stay together.
 */
async function balance(files) {
  const units = new Map();
  for (const file of files) {
    const source = await readFile(file, "utf8");
    const unit = /mailpit/i.test(source) ? "mailpit" : file;
    const { paths, cost } = units.get(unit) ?? { paths: [], cost: 0 };
    const tests = source.match(/\b(?:it|test)(?:\.\w+)*\(/g)?.length ?? 0;
    units.set(unit, { paths: [...paths, file], cost: cost + tests + FILE_COST });
  }
  const shards = Array.from({ length: SHARDS }, () => ({ paths: [], cost: 0 }));
  for (const unit of [...units.values()].sort((a, b) => b.cost - a.cost)) {
    const lightest = shards.reduce((least, shard) => (shard.cost < least.cost ? shard : least));
    lightest.paths.push(...unit.paths);
    lightest.cost += unit.cost;
  }
  return shards.map((shard) => shard.paths);
}

const shards = await balance(await discoverTests("test"));

const requestedJob = process.env.API_TEST_JOB;
const job = requestedJob === undefined ? null : Number(requestedJob);
if (job !== null && (!Number.isInteger(job) || job < 1 || job > JOBS)) {
  throw new Error(`API_TEST_JOB must be an integer from 1 to ${JOBS}`);
}
const selectedShards = shards
  .map((paths, index) => ({ paths, index }))
  .filter(({ index }) => job === null || index % JOBS === job - 1);

// H54: local shards need the same storage isolation as CI. User/project IDs
// restart in each database, so a removal must never delete a sibling's files.
const storage = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "hackos",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "hackos-secret",
  },
  maxAttempts: 1,
});
try {
  await Promise.all(
    selectedShards.map(async ({ index }) => {
      const Bucket = bucketFor(index);
      try {
        await storage.send(new HeadBucketCommand({ Bucket }), {
          abortSignal: AbortSignal.timeout(5_000),
        });
      } catch (error) {
        if (error.$metadata?.httpStatusCode !== 404) throw error;
        await storage.send(new CreateBucketCommand({ Bucket }), {
          abortSignal: AbortSignal.timeout(5_000),
        });
      }
    }),
  );
} finally {
  storage.destroy();
}

function databaseUrlFor(shardNumber) {
  const url = new URL(baseDatabaseUrl);
  const baseName = decodeURIComponent(url.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(baseName)) {
    throw new Error(`Unsafe TEST_DATABASE_URL database name: ${baseName}`);
  }
  url.pathname = `/${baseName}_shard_${shardNumber}`;
  return url.toString();
}

function valkeyUrlFor(shardNumber) {
  const url = new URL(
    process.env.TEST_VALKEY_URL ?? process.env.VALKEY_URL ?? "redis://localhost:6379/0",
  );
  const firstDatabase = Number(url.pathname.slice(1) || "0");
  if (!Number.isInteger(firstDatabase) || firstDatabase < 0 || firstDatabase + shards.length > 16) {
    throw new Error(
      `The API test Valkey base database must leave room for all ${shards.length} shards (0–15)`,
    );
  }
  url.pathname = `/${firstDatabase + shardNumber}`;
  return url.toString();
}

function runShard(paths, shardNumber) {
  const started = Date.now();
  console.log(`[api shard ${shardNumber + 1}/${shards.length}] START ${paths.length} test files`);
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "vitest", "run", "--reporter=verbose"], {
      env: {
        ...process.env,
        API_TEST_SHARD_FILES: JSON.stringify(paths),
        TEST_DATABASE_URL: databaseUrlFor(shardNumber),
        TEST_DATABASE_EPHEMERAL: "true",
        TEST_VALKEY_URL: valkeyUrlFor(shardNumber),
        VALKEY_URL: valkeyUrlFor(shardNumber),
        S3_BUCKET: bucketFor(shardNumber),
      },
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      console.log(
        `[api shard ${shardNumber + 1}/${shards.length}] END ${signal ?? `exit ${code}`}; elapsed=${((Date.now() - started) / 1000).toFixed(1)}s`,
      );
      if (code === 0) resolve();
      else reject(new Error(`API test shard ${shardNumber} failed (${signal ?? `exit ${code}`})`));
    });
  });
}

// H53: collect every shard's result before exiting, including after a failure.
const results = await Promise.allSettled(
  selectedShards.map(({ paths, index }) => runShard(paths, index)),
);
const failures = results.filter((result) => result.status === "rejected");
if (failures.length > 0) {
  throw new AggregateError(
    failures.map((result) => result.reason),
    "API integration tests failed",
  );
}
