import { ConnectExtension } from "./connect-extension";

export const metadata = { title: "Connect browser extension · Starboard" };

export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  return <ConnectExtension initialCode={typeof code === "string" ? code : ""} />;
}
