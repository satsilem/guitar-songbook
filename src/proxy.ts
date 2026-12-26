import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// First gate only: is a session cookie there at all? requireSession() checks it is real.
export function proxy(request: NextRequest) {
  // A server action checks the session itself. Redirecting its request here would break the
  // open page, and with it a song that is typed but not saved.
  const isAction = request.method === "POST" && request.headers.has("next-action");
  if (isAction || getSessionCookie(request, { cookiePrefix: "gsa" })) return NextResponse.next();
  return NextResponse.redirect(new URL("/sign-in", request.url));
}

export const config = {
  matcher: ["/((?!sign-in|api/auth/|_next/static|_next/image|favicon.ico|icon|apple-icon|manifest).*)"],
};
