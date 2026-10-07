import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono, Shrikhand } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { StarboardProvider } from "@/lib/starboard-context";
import { AUTH_BYPASS_USER_ID } from "@/lib/auth-bypass";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500"],
  preload: false,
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

const DEFAULT_BG = "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";
const SB_SCRIPT = `(function(){try{var s=localStorage.getItem("sb-settings");var d=s?JSON.parse(s):null;if(d){window.__sbSettings=d}var bg=d&&d.backgroundImage?d.backgroundImage:"${DEFAULT_BG}";var l=document.createElement("link");l.rel="preload";l.as="image";l.href=bg;document.head.appendChild(l);document.documentElement.style.setProperty("--sb-bg","url("+bg+")")}catch(e){}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning style={{ background: "#0b0e14" }} className={`h-full antialiased dark ${dmSans.variable} ${jetbrainsMono.variable} ${shrikhand.variable}`}>
      <body className="min-h-full flex">
        <div aria-hidden="true" style={{ display: "none" }}
          dangerouslySetInnerHTML={{ __html: "<script>" + SB_SCRIPT + "<\/script>" }}
        />
        {AUTH_BYPASS_USER_ID ? (
          <StarboardProvider>{children}</StarboardProvider>
        ) : (
          <ClerkProvider>
            <StarboardProvider>{children}</StarboardProvider>
          </ClerkProvider>
        )}
      </body>
    </html>
  );
}
