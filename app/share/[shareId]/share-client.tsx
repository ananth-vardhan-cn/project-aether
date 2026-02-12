"use client";

import { useRouter } from "next/navigation";
import { SharedProjectView } from "@/aether/components/SharedProjectView";

export default function ShareClient({ shareId, initialPath }: { shareId: string; initialPath?: string }) {
  const router = useRouter();
  return <SharedProjectView shareId={shareId} initialPath={initialPath} onBack={() => router.push("/")} />;
}
