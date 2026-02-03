import { ComponentsBrowser } from "@/components/components-browser";
import { listComponentsSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

export default async function ComponentsPage() {
  const items = await listComponentsSupabase();

  return (
    <ComponentsBrowser initialItems={items} />
  );
}
