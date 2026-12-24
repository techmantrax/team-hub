import { Schema } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { connectDb } from "@/server/db/mongo";
import { modelGetter } from "@/server/db/model";
import { logger } from "@/server/log/logger";
import { getPersonModel } from "@/server/people/person.model";
import { ensureDevAdmin } from "@/server/people/people.service";
import { setupTestMongo } from "./helpers/mongo";

setupTestMongo();

describe("modelGetter", () => {
  // Must stay the first database work in this file: it starts from a fresh database.
  it("has the unique indexes in place when the getter resolves, and parallel first requests make one record", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => ensureDevAdmin("dev-admin")));
    expect(new Set(people.map((p) => p.id)).size).toBe(1);

    const People = await getPersonModel();
    expect(await People.countDocuments({ githubId: 0 })).toBe(1);
    const indexes = await People.collection.indexes();
    expect(indexes.find((i) => i.name === "githubId_1")?.unique).toBe(true);
  });

  it("logs an error but still returns the model when an index can't be built", async () => {
    const connection = await connectDb();
    await connection.collection("model_test_dupes").insertMany([{ code: "a" }, { code: "a" }]);
    const spy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const getModel = modelGetter(
      "ModelTestDupes",
      new Schema({ code: { type: String, unique: true } }, { collection: "model_test_dupes" }),
    );

    const Model = await getModel();
    expect(await Model.countDocuments()).toBe(2);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ event: "db_index_build_failed", model: "ModelTestDupes" }),
      expect.any(String),
    );

    spy.mockClear();
    await getModel();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
