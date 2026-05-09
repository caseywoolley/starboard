import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono, Shrikhand } from "next/font/google";
import "./globals.css";
import { QueryProvider, type DehydratedState } from "@/components/query-provider";
import { dehydrate, QueryClient } from "@tanstack/react-query";
import { headers } from "next/headers";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const shrikhand = Shrikhand({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Starboard",
  description: "Capture, curate, and rate the internet — your way",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const queryClient = new QueryClient();

  try {
    const headersList = await headers();
    const host = headersList.get("host") ?? "localhost:3000";
    const proto = headersList.get("x-forwarded-proto") ?? "http";
    const baseUrl = `${proto}://${host}`;

    await Promise.allSettled([
      queryClient.prefetchQuery({
        queryKey: ["collections"],
        queryFn: () =>
          fetch(`${baseUrl}/api/collections`).then((r) => {
            if (!r.ok) throw new Error("collections fetch failed");
            return r.json();
          }),
      }),
      queryClient.prefetchQuery({
        queryKey: ["settings"],
        queryFn: () =>
          fetch(`${baseUrl}/api/settings`).then((r) => {
            if (!r.ok) throw new Error("settings fetch failed");
            return r.json();
          }),
      }),
      queryClient.prefetchQuery({
        queryKey: ["facets"],
        queryFn: () =>
          fetch(`${baseUrl}/api/facets`).then((r) => {
            if (!r.ok) throw new Error("facets fetch failed");
            return r.json();
          }),
      }),
    ]);
  } catch {
    // Best-effort — client fetches if SSR fails
  }

  const dehydratedState: DehydratedState = dehydrate(queryClient);

  return (
    <html
      lang="en"
      className={`h-full antialiased dark ${dmSans.variable} ${jetbrainsMono.variable} ${shrikhand.variable}`}
    >
      <body className="min-h-full flex">
        <QueryProvider dehydratedState={dehydratedState}>{children}</QueryProvider>
      </body>
    </html>
  );
}
