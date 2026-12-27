import { NextResponse, type NextRequest } from "next/server";
import { openNotification } from "@/server/activity/activity.service";
import { getCurrentPerson } from "@/server/auth/current-user";

/**
 * Opening a notification: marks it read, then goes to what it's about. Only the person it was
 * sent to can open it; anything else lands back on the list. Targets are our own paths or
 * GitHub URLs stored when the activity was recorded.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/notifications/[id]/open">) {
  const person = await getCurrentPerson();
  if (!person) return NextResponse.redirect(new URL("/login", request.url));
  const { id } = await params;
  const target = (await openNotification(person, id)) ?? "/notifications";
  const safe =
    target.startsWith("/") && !target.startsWith("//")
      ? new URL(target, request.url)
      : target.startsWith("https://github.com/")
        ? target
        : new URL("/notifications", request.url);
  return NextResponse.redirect(safe, 303);
}
