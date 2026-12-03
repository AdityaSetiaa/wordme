import { Suspense } from "react";
import { OfflineView } from "@/src/components/offline-view";

export default function OfflinePage() {
  return <Suspense fallback={<h1>Offline library</h1>}><OfflineView /></Suspense>;
}
