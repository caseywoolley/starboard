import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { isPublicApiRequest, isPublicPage } from "@/lib/public-routes";
import { AUTH_BYPASS_USER_ID } from "@/lib/auth-bypass";

const passthrough = () => NextResponse.next();

export default AUTH_BYPASS_USER_ID ? passthrough : clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;
  if (isPublicPage(pathname)) return;

  if (pathname.startsWith("/api")) {
    if (isPublicApiRequest(req.method, pathname)) return;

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
