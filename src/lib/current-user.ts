import { auth } from "@clerk/nextjs/server";
import { AUTH_BYPASS_USER_ID } from "@/lib/auth-bypass";

/**
 * Returns the authenticated Clerk user id for the current request, or null if
 * the request isn't signed in. Every API route replaces the old hardcoded
 * "dev-user" with this value so each user only ever reads/writes their own data.
 */
export async function getAuthUserId(): Promise<string | null> {
  if (AUTH_BYPASS_USER_ID) return AUTH_BYPASS_USER_ID;
  const { userId } = await auth();
  return userId ?? null;
}
