import { describe, expect, it } from "vitest";
import {
  assertIsolatedTestDatabaseUrl,
  TestDatabaseGuardError,
} from "@/lib/testing/test-database-guard";

const ISOLATED = "postgresql://placeholder:placeholder@127.0.0.1:5432/nax_isolated_test";
const APP = "postgresql://placeholder:placeholder@127.0.0.1:5432/nax_dev";

describe("isolated PostgreSQL test URL guard", () => {
  it("refuses a missing URL", () => {
    expect(() => assertIsolatedTestDatabaseUrl(undefined, { databaseUrl: APP })).toThrow(
      TestDatabaseGuardError,
    );
    expect(() => assertIsolatedTestDatabaseUrl("  ", { databaseUrl: APP })).toThrow(
      /TEST_DATABASE_URL is required/,
    );
  });

  it("refuses SQLite files and the development database", () => {
    expect(() => assertIsolatedTestDatabaseUrl("file:./integration-test.db")).toThrow(/SQLite/);
    expect(() => assertIsolatedTestDatabaseUrl("file:./dev.db")).toThrow(/SQLite/);
    expect(() =>
      assertIsolatedTestDatabaseUrl("postgresql://placeholder:placeholder@127.0.0.1:5432/dev.db"),
    ).toThrow(/SQLite/);
  });

  it("refuses production, preview, and development names", () => {
    for (const name of ["production", "preview", "development", "prod", "dev", "neondb", "main"]) {
      expect(() =>
        assertIsolatedTestDatabaseUrl(
          `postgresql://placeholder:placeholder@127.0.0.1:5432/nax_isolated_test_${name}`,
        ),
      ).toThrow(/production, preview, or development/);
    }
  });

  it("refuses a database that is not marked isolated_test", () => {
    expect(() => assertIsolatedTestDatabaseUrl(APP)).toThrow(/isolated_test/);
  });

  it("refuses a URL that names the application database", () => {
    const shared = "postgresql://other:other@127.0.0.1:5432/nax_isolated_test?sslmode=require";
    expect(() =>
      assertIsolatedTestDatabaseUrl(shared, {
        databaseUrl: "postgresql://placeholder:placeholder@127.0.0.1:5432/nax_isolated_test",
      }),
    ).toThrow(/separate from DATABASE_URL/);
    expect(() =>
      assertIsolatedTestDatabaseUrl(ISOLATED, {
        directUrl: ISOLATED,
      }),
    ).toThrow(/separate from DATABASE_URL/);
  });

  it("accepts a distinct isolated test database and does not fall back", () => {
    expect(assertIsolatedTestDatabaseUrl(ISOLATED, { databaseUrl: APP, directUrl: APP })).toBe(ISOLATED);
    expect(assertIsolatedTestDatabaseUrl(ISOLATED, { databaseUrl: undefined, directUrl: undefined })).toBe(
      ISOLATED,
    );
  });
});
