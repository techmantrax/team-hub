import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only: no session cookie -> go to /sign-in.
 * The real check (valid session, active person, role) happens on the server
 * in src/server/auth/current-user.ts for every page and action.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!sign-in|api/auth|health|_next/static|_next/image|favicon.ico).*)"],
};
