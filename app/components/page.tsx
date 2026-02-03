import { ComponentsBrowser } from "@/components/components-browser";
import { listComponents } from "@/lib/components-storage";

export const dynamic = "force-dynamic";

export default async function ComponentsPage() {
  const items = await listComponents();

  return (
    <ComponentsBrowser initialItems={items} />
  );
}
