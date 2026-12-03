import { Suspense } from "react";
import { WordDetail } from "@/src/components/word-detail";

async function Detail({ params }: Pick<PageProps<"/word/[id]">, "params">) {
  const { id } = await params;
  return <WordDetail id={id} />;
}

export default function WordPage({ params }: PageProps<"/word/[id]">) {
  return <Suspense fallback={<p role="status">Loading word…</p>}>
    <Detail params={params} />
  </Suspense>;
}
