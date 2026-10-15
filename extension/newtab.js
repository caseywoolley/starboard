// Open the Starboard staging app in this tab.
//
// We use location.replace instead of location.href so the new-tab page is
// removed from history: pressing Back after landing on the app does not loop
// back through this redirect page.
//
// An <iframe> would break Clerk sign-in: SameSite=Lax cookies are not sent to
// a cross-site subframe of a chrome-extension:// page, so we must navigate
// top-level instead.
const TARGET = "https://starboard-staging.vercel.app/";
location.replace(TARGET);
