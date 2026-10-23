// Local/dev-only escape hatch for running the app without Clerk keys (e.g. a
// cloud dev box or screenshots). Requires an explicit opt-in and is ignored by
// production builds (`next build` / Vercel always set NODE_ENV=production).
export const AUTH_BYPASS_USER_ID: string | null =
  process.env.NODE_ENV !== "production" && process.env.STARBOARD_DEV_AUTH_BYPASS === "1"
    ? process.env.STARBOARD_DEV_USER_ID || "dev-user"
    : null;
