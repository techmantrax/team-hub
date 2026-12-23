import { describe, expect, it } from "vitest";
import { checkReadiness } from "@/server/health/readiness";
import { AppError, toErrorBody } from "@/server/http/errors";

describe("error format", () => {
  it("shapes a known error with code, message, field and request id", () => {
    expect(toErrorBody(new AppError(400, "INVALID_ROLE", "Role must be admin or member.", "role"), "req-1")).toEqual({
      status: 400,
      body: { error: { code: "INVALID_ROLE", message: "Role must be admin or member.", field: "role", request_id: "req-1" } },
    });
  });

  it("hides unknown errors behind a generic 500", () => {
    const { status, body } = toErrorBody(new Error("connection string mongodb://user:pass@host"), "req-2");
    expect(status).toBe(500);
    expect(body.error).toEqual({ code: "INTERNAL", message: "Something went wrong.", request_id: "req-2" });
  });
});

describe("readiness", () => {
  it("is 200 when MongoDB answers", async () => {
    const response = await checkReadiness("req-3", async () => undefined);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", checks: { mongodb: "ok" } });
  });

  it("is 503 in the standard error shape when MongoDB does not answer", async () => {
    const response = await checkReadiness("req-4", async () => {
      throw new Error("timeout");
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: { code: "NOT_READY", message: "Database is not reachable.", request_id: "req-4" },
    });
  });
});
