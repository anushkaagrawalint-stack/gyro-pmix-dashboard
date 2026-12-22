import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken } from "./lib/session";

// Public paths that never require a session.
const PUBLIC = ["/login", "/forgot"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const session = verifyToken(req.cookies.get(SESSION_COOKIE)?.value);

  // Not signed in and visiting a protected page → send to login.
  if (!session && !isPublic) {
    const url = new URL("/login", req.nextUrl);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Note: we deliberately do NOT auto-redirect a signed-in visitor away from /login.
  // The sign-in page must always be reachable so a new user who opens their welcome
  // link on a browser with someone else's cached session can still sign in as themselves
  // (logging in replaces the cookie). The only auto-redirect is unauthenticated → /login.

  return NextResponse.next();
}

// Run on everything except API routes (guarded in their handlers), Next internals and static assets.
export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico)$).*)"],
};
