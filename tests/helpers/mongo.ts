import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll } from "vitest";
import { resetEnvCacheForTests } from "@/server/config/env";
import { closeDbForTests } from "@/server/db/mongo";

/** Starts a throwaway single-node replica set (same as Atlas: transactions work) for one test file. */
export function setupTestMongo(): void {
  let replSet: MongoMemoryReplSet | undefined;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGODB_URI = replSet.getUri();
    resetEnvCacheForTests();
    await closeDbForTests();
  });

  afterAll(async () => {
    await closeDbForTests();
    await replSet?.stop();
  });
}
