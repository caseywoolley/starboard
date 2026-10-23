import { notFound } from "next/navigation";
import { ContactSheet } from "./contact-sheet";

// Dev-only visual matrix of the link layout rules (field combos × views × sizes).
export default function LayoutsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ContactSheet />;
}
