import { db } from "@/lib/db";
import { links, smartCollections, facetDefinitions, linkFacets, userSettings, domainFavicons } from "@/db/schema";
import { eq } from "drizzle-orm";

const TEMP_USER_ID = "dev-user";

export async function GET() {
  const [allLinks, allCollections, allFacets, allLinkFacets, settingsRow, allDomainFavicons] = await Promise.all([
    db.select().from(links).where(eq(links.userId, TEMP_USER_ID)).all(),
    db.select().from(smartCollections).where(eq(smartCollections.userId, TEMP_USER_ID)).all(),
    db.select().from(facetDefinitions).where(eq(facetDefinitions.userId, TEMP_USER_ID)).all(),
    db.select().from(linkFacets).all(),
    db.select().from(userSettings).where(eq(userSettings.userId, TEMP_USER_ID)).get(),
    db.select().from(domainFavicons).where(eq(domainFavicons.userId, TEMP_USER_ID)).all(),
  ]);

  const normalizeJson = (val: any) => (typeof val === "string" ? JSON.parse(val) : val);

  return Response.json({
    links: allLinks,
    collections: allCollections.map((c) => ({
      ...c,
      filterRules: normalizeJson(c.filterRules),
      displaySettings: normalizeJson(c.displaySettings),
      layoutPosition: c.layoutPosition ? normalizeJson(c.layoutPosition) : null,
    })),
    facets: allFacets,
    linkFacets: allLinkFacets,
    settings: settingsRow ?? null,
    domainFavicons: allDomainFavicons,
  });
}
