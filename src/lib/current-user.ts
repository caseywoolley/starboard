import { auth } from "@clerk/nextjs/server";

/**
 * Returns the authenticated Clerk user id for the current request, or null if
 * the request isn't signed in. Every API route replaces the old hardcoded
 * "dev-user" with this value so each user only ever reads/writes their own data.
 */
export async function getAuthUserId(): Promise<string | null> {
  const { userId } = await auth();
  return userId ?? null;
}