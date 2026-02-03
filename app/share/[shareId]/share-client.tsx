"use client";

import { useRouter } from "next/navigation";
import { SharedProjectView } from "@/aether/components/SharedProjectView";

export default function ShareClient({ shareId }: { shareId: string }) {
  const router = useRouter();
  return <SharedProjectView shareId={shareId} onBack={() => router.push("/")} />;
}

