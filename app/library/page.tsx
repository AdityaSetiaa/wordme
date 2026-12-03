import { Suspense } from "react";
import { Library } from "@/src/components/library";

export default function LibraryPage() {
  return <Suspense fallback={<p role="status">Loading library…</p>}><Library /></Suspense>;
}
