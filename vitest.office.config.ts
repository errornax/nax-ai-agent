import { defineConfig } from "vitest/config";
import path from "node:path";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set TEST_DATABASE_URL to the dedicated local office test database before running office integration tests.");
}
let parsedUrl: URL;
try {
  parsedUrl = new URL(databaseUrl);
} catch {
  throw new Error("Office integration tests require a valid isolated local test database URL.");
}

if (
  !["postgres:", "postgresql:"].includes(parsedUrl.protocol) ||
  parsedUrl.hostname !== "127.0.0.1" ||
  parsedUrl.port !== "5439" ||
  parsedUrl.pathname !== "/nax_test"
) {
  throw new Error("Refusing office integration tests unless the database is 127.0.0.1:5439/nax_test.");
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/office-live.test.ts"],
    fileParallelism: false,
    env: { DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
