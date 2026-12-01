import type { Metadata } from "next";
import { SharedResult } from "@/components/SharedResult";

export const metadata: Metadata = { title: "공유받은 결과", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SharedResult token={token} />;
}
