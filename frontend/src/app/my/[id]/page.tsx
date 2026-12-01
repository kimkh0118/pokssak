import type { Metadata } from "next";
import { Suspense } from "react";
import { AssetDetail } from "@/components/AssetDetail";

export const metadata: Metadata = { title: "내 자산" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense><AssetDetail id={id} /></Suspense>;
}
