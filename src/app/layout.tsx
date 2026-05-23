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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full antialiased dark ${dmSans.variable} ${jetbrainsMono.variable} ${shrikhand.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
        const url = localStorage.getItem("sb-bg-url") || "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&q=80";
        document.documentElement.style.setProperty("--sb-inline-bg", "url(" + url + ")");
      })()`,
          }}
        />
      </head>
      <body
        className="min-h-full flex"
        style={{
          backgroundImage: "var(--sb-inline-bg, none)",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundAttachment: "fixed",
        }}
      >
        <StarboardProvider>{children}</StarboardProvider>
      </body>
    </html>
  );
}
