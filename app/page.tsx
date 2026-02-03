import { redirect } from "next/navigation";

type HomePageProps = {
  searchParams?: Promise<{ share?: string }>;
};

export default async function Home({ searchParams }: HomePageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  if (resolvedSearchParams.share) {
    redirect(`/share/${encodeURIComponent(resolvedSearchParams.share)}`);
  }
  redirect("/studio");

  return null;
}
