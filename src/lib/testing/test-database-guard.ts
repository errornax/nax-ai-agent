/**
 * Fail-closed check for an isolated PostgreSQL test database.
 *
 * The guard does not open a connection, create a database, or run a migration.
 * A missing URL, a file URL, a development database, a preview database, a
 * production database, or a URL that names the same database as the
 * application is refused. There is no fallback to DATABASE_URL or DIRECT_URL.
 */

export class TestDatabaseGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestDatabaseGuardError";
  }
}

const FORBIDDEN_NAME_TOKENS = new Set([
  "production",
  "preview",
  "development",
  "prod",
  "dev",
  "main",
  "neondb",
]);

export interface TestDatabaseBoundaries {
  databaseUrl?: string | undefined;
  directUrl?: string | undefined;
}

/**
 * Return the test URL when it names a separate disposable database.
 * The database name must contain the marker `isolated_test`.
 */
export function assertIsolatedTestDatabaseUrl(
  testUrl: string | undefined,
  boundaries: TestDatabaseBoundaries = {},
): string {
  if (testUrl == null || testUrl.trim() === "") {
    throw new TestDatabaseGuardError("TEST_DATABASE_URL is required. Refusing to run.");
  }

  const trimmed = testUrl.trim();
  if (
    /^file:/i.test(trimmed) ||
    /dev\.db/i.test(trimmed) ||
    /integration-test\.db/i.test(trimmed) ||
    /sqlite/i.test(trimmed)
  ) {
    throw new TestDatabaseGuardError("Refusing a file or SQLite database.");
  }

  const parsed = parsePostgresUrl(trimmed);
  const databaseName = databaseNameOf(parsed);
  if (!databaseName.includes("isolated_test")) {
    throw new TestDatabaseGuardError(
      "The test database name must contain the marker isolated_test.",
    );
  }

  const tokens = databaseName.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 0);
  if (tokens.some((token) => FORBIDDEN_NAME_TOKENS.has(token))) {
    throw new TestDatabaseGuardError(
      "Refusing a production, preview, or development database.",
    );
  }

  for (const other of [boundaries.databaseUrl, boundaries.directUrl]) {
    if (other && sameDatabase(parsed, other)) {
      throw new TestDatabaseGuardError(
        "TEST_DATABASE_URL must be separate from DATABASE_URL and DIRECT_URL.",
      );
    }
  }

  return trimmed;
}

function parsePostgresUrl(value: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new TestDatabaseGuardError("TEST_DATABASE_URL is not a PostgreSQL URL.");
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new TestDatabaseGuardError("TEST_DATABASE_URL must use the postgresql protocol.");
  }

  return parsed;
}

function databaseNameOf(parsed: URL): string {
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!name || name.includes("/")) {
    throw new TestDatabaseGuardError("TEST_DATABASE_URL must name one database.");
  }
  return name;
}

function sameDatabase(testUrl: URL, other: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(other.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    return false;
  }

  return (
    parsed.host.toLowerCase() === testUrl.host.toLowerCase() &&
    parsed.pathname.toLowerCase() === testUrl.pathname.toLowerCase()
  );
}
