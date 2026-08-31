import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Clerk's sign-in/sign-up pages are served at these paths by Clerk itself.
const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isPublicRoute(req)) return;

  if (req.nextUrl.pathname.startsWith("/api")) {
    // GET /api/favicon/:domain is public — <img> tags can't send Clerk cookies
    // in all contexts (e.g. development instance, cross-origin).
    if (req.method === "GET" && /^\/api\/favicon\/[^/]+\/?$/.test(req.nextUrl.pathname)) {
      return;
    }

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return;
  }

  // Page navigations (including GET /) use Clerk's internal redirect-to-sign-in
  // path, which produces a NextResponse on the exported Web Handler. This avoids
  // the "TypeError: immutable" crash caused by returning plain web Response
  // objects (Response.redirect / Response.json) whose headers cannot be mutated
  // by clerkMiddleware.
  await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes and Clerk's proxy endpoint
    "/(api|trpc|__clerk)(.*)",
  ],
};
