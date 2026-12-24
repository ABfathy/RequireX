import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { type NextRequest, NextResponse } from "next/server";

import { isLocalAuth } from "@/lib/auth/mode";

const isProtectedRoute = createRouteMatcher(["/app(.*)"]);

function isAuthPage(path: string) {
  // SSO callbacks must run to completion to establish the session.
  return (
    (path.startsWith("/sign-in") || path.startsWith("/sign-up")) &&
    !path.includes("/sso-callback")
  );
}

/** Local single-user mode: no sign-in exists, so auth pages go to the app. */
function localProxy(req: NextRequest) {
  if (isAuthPage(req.nextUrl.pathname)) {
    return NextResponse.redirect(new URL("/app", req.url));
  }
  return NextResponse.next();
}

const clerkProxy = clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();

  // Redirect signed-in users away from auth pages so pressing Back never
  // lands on a stale sign-in/sign-up form.
  if (isAuthPage(req.nextUrl.pathname) && userId) {
    return NextResponse.redirect(new URL("/", req.url));
  }

  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export default isLocalAuth ? localProxy : clerkProxy;

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
