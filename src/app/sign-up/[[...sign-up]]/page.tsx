import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign up · Starboard",
};

const clerkAppearance = {
  variables: {
    colorPrimary: "var(--sb-accent, #3b82f6)",
    colorBackground: "var(--sb-bg-surface, #111620)",
    colorInputBackground: "var(--sb-bg-raised, #171d2a)",
    colorText: "var(--sb-text-primary, #e2e8f0)",
    colorTextSecondary: "var(--sb-text-primary, #e2e8f0)",
    colorInputText: "var(--sb-text-primary, #e2e8f0)",
    colorNeutral: "var(--sb-text-primary, #e2e8f0)",
    borderRadius: "var(--sb-radius-md, 10px)",
  },
  elements: {
    card: {
      boxShadow: "0 0 0 1px var(--sb-border, #1e2636), 0 20px 40px rgba(0,0,0,0.4)",
    },
    rootBox: {
      boxShadow: "none",
    },
    cardBox: { boxShadow: "none" },
    formButtonPrimary: {
      backgroundColor: "var(--sb-accent, #3b82f6)",
    },
    headerTitle: { color: "var(--sb-text-primary, #e2e8f0)" },
    headerSubtitle: { color: "var(--sb-text-primary, #e2e8f0)" },
  },
} as const;

export default function SignUpPage() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center">
      <div className="w-full max-w-md px-4">
        <SignUp appearance={clerkAppearance} />
      </div>
    </main>
  );
}
