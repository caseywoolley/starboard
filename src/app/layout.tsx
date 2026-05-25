import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono, Shrikhand } from "next/font/google";
import "./globals.css";
import { StarboardProvider } from "@/lib/starboard-context";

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

const SB_SCRIPT = `(function(){try{var s=localStorage.getItem("sb-settings");if(s){var d=JSON.parse(s);window.__sbSettings=d;if(d.backgroundImage){var l=document.createElement("link");l.rel="preload";l.as="image";l.href=d.backgroundImage;document.head.appendChild(l);document.documentElement.style.setProperty("--sb-bg","url("+d.backgroundImage+")")}}}catch(e){})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`h-full antialiased dark ${dmSans.variable} ${jetbrainsMono.variable} ${shrikhand.variable}`}>
      <body className="min-h-full flex">
        <div aria-hidden="true" style={{ display: "none" }}
          dangerouslySetInnerHTML={{ __html: "<script>" + SB_SCRIPT + "<\/script>" }}
        />
        <StarboardProvider>{children}</StarboardProvider>
      </body>
    </html>
  );
}
