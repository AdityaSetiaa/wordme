import { Suspense } from "react";
import { notFound } from "next/navigation";
import { validMode } from "@/src/features/practice/contracts";
import { PracticeSession } from "@/src/components/practice-session";

async function Mode({ params }: Pick<PageProps<"/practice/[mode]">, "params">) {
  const { mode } = await params;
  if (!validMode(mode)) notFound();
  return <PracticeSession mode={mode} />;
}

export default function PracticePage({ params }: PageProps<"/practice/[mode]">) {
  return <Suspense fallback={<h1>Practice</h1>}><Mode params={params} /></Suspense>;
}
