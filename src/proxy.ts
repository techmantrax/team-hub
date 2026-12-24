import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { isBypassAllowed } from "@/server/auth/bypass-rule";

/**
 * Optimistic check only: no session cookie -> go to /sign-in.
 * The real check (valid session, active person, role) happens on the server
 * in src/server/auth/current-user.ts for every page and action.
 */
export function proxy(request: NextRequest) {
  if (isBypassAllowed({ DEV_AUTH_BYPASS: process.env.DEV_AUTH_BYPASS, VERCEL_ENV: process.env.VERCEL_ENV })) {
    return NextResponse.next();
  }
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!sign-in|api/auth|api/github|api/inngest|health|_next/static|_next/image|favicon.ico).*)"],
};
