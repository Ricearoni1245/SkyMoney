import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";

function readEnvValue(filePath: string, key: string): string | undefined {
  if (!existsSync(filePath)) return undefined;
  const content = readFileSync(filePath, "utf8");
  const line = content
    .split(/\r?\n/)
    .find((raw) => raw.trim().startsWith(`${key}=`));
  if (!line) return undefined;
  const value = line.slice(line.indexOf("=") + 1).trim();
  return value.length > 0 ? value : undefined;
}

function resolveDatabaseUrl(): string {
  const normalizeHost = (url: string) => url.replace("@postgres:", "@127.0.0.1:");

  if (process.env.TEST_DATABASE_URL?.trim()) return normalizeHost(process.env.TEST_DATABASE_URL.trim());
  if (process.env.BACKUP_DATABASE_URL?.trim())
    return normalizeHost(process.env.BACKUP_DATABASE_URL.trim());

  const envPaths = [resolve(process.cwd(), ".env"), resolve(process.cwd(), "..", ".env")];
  for (const envPath of envPaths) {
    const testUrl = readEnvValue(envPath, "TEST_DATABASE_URL");
    if (testUrl) return normalizeHost(testUrl);
    const backupUrl = readEnvValue(envPath, "BACKUP_DATABASE_URL");
    if (backupUrl) return normalizeHost(backupUrl);
    const dbUrl = readEnvValue(envPath, "DATABASE_URL");
    if (dbUrl) return normalizeHost(dbUrl);
  }

  if (process.env.DATABASE_URL?.trim()) return normalizeHost(process.env.DATABASE_URL.trim());

  return "postgres://app:app@127.0.0.1:5432/skymoney_test";
}

function parseDbName(url: string): string {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!dbName) throw new Error(`DATABASE_URL has no database name: ${url}`);
  return dbName;
}

function assertSafeDbTarget(url: string): void {
  const requireTestDbName = process.env.REQUIRE_TEST_DB_NAME === "1";
  const protectedNamesRaw =
    process.env.PROTECTED_DB_NAMES ??
    process.env.EXPECTED_PROD_DB_NAME ??
    "skymoney,postgres,template0,template1";
  const protectedNames = new Set(
    protectedNamesRaw
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
  const dbName = parseDbName(url);

  if (protectedNames.has(dbName)) {
    throw new Error(
      `Refusing to run DB tests against protected database '${dbName}'. ` +
        "Set TEST_DATABASE_URL to a dedicated test database."
    );
  }

  if (requireTestDbName && !/(test|ci|sandbox|staging|shadow|tmp)/i.test(dbName)) {
    throw new Error(
      `Refusing to run DB tests against '${dbName}' because it does not look like a test database. ` +
        "Set REQUIRE_TEST_DB_NAME=0 only for intentional local exceptions."
    );
  }
}

process.env.NODE_ENV = process.env.NODE_ENV || "test";
process.env.DATABASE_URL = resolveDatabaseUrl();
assertSafeDbTarget(process.env.DATABASE_URL);
process.env.PORT = process.env.PORT || "8081";
process.env.HOST ??= "127.0.0.1";
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || "";
process.env.AUTH_DISABLED = process.env.AUTH_DISABLED || "1";
process.env.SEED_DEFAULT_BUDGET = process.env.SEED_DEFAULT_BUDGET || "1";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
process.env.COOKIE_SECRET =
  process.env.COOKIE_SECRET || "test-cookie-secret-32-chars-abcdef";

export const prisma = new PrismaClient();

// hard reset for a single user
export async function resetUser(userId: string) {
  await prisma.allocation.deleteMany({ where: { userId } });
  await prisma.transaction.deleteMany({ where: { userId } });
  await prisma.incomeEvent.deleteMany({ where: { userId } });
  await prisma.fixedPlan.deleteMany({ where: { userId } });
  await prisma.variableCategory.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
}

beforeAll(async () => {
  // Optional schema bootstrap for CI/local environments that can run Prisma CLI.
  if (process.env.TEST_APPLY_SCHEMA === "1") {
    try {
      execSync("npx prisma migrate deploy", { stdio: "inherit" });
    } catch {
      execSync("npx prisma db push --skip-generate --accept-data-loss", { stdio: "inherit" });
    }
  }

  // Ensure a clean slate: wipe all tables to avoid cross-file leakage
  await prisma.$transaction([
    prisma.emailToken.deleteMany({}),
    prisma.allocation.deleteMany({}),
    prisma.transaction.deleteMany({}),
    prisma.incomeEvent.deleteMany({}),
    prisma.fixedPlan.deleteMany({}),
    prisma.variableCategory.deleteMany({}),
    prisma.user.deleteMany({}),
  ]);
});

afterAll(async () => {
  await prisma.$disconnect();
});
