import { describe, expect, it } from "vitest";
import { runCareersCron } from "../../src/careers";
import { createTestDb, testEnv } from "../helpers/db";

describe("runCareersCron", () => {
  it("is a no-op until the I1 crawler lands", async () => {
    const { db, dispose } = createTestDb();
    expect(await runCareersCron(testEnv(db))).toEqual({ fetches: 0, rechecked: 0 });
    await dispose();
  });
});
