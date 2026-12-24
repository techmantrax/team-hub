import { connection } from "next/server";
import { checkReadiness } from "@/server/health/readiness";
import { newRequestId } from "@/server/log/logger";

/** Readiness: MongoDB answers a ping. Returns 503 in the standard error shape if not. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  return checkReadiness(newRequestId(request.headers));
}
