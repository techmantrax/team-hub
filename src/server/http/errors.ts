/**
 * One error shape for every API response:
 * { "error": { "code", "message", "field"?, "request_id" } }
 * Unknown errors become a generic 500 so internals never leak to the client.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type ErrorBody = {
  error: { code: string; message: string; field?: string; request_id: string };
};

export function toErrorBody(error: unknown, requestId: string): { status: number; body: ErrorBody } {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.field ? { field: error.field } : {}),
          request_id: requestId,
        },
      },
    };
  }
  return {
    status: 500,
    body: { error: { code: "INTERNAL", message: "Something went wrong.", request_id: requestId } },
  };
}

export function errorResponse(error: unknown, requestId: string): Response {
  const { status, body } = toErrorBody(error, requestId);
  return Response.json(body, { status, headers: { "x-request-id": requestId } });
}
