import { redirect } from "next/navigation";

/** The local AI studio moved to the admin area. */
export default async function AiLocalStudioMoved({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { job } = await searchParams;
  redirect(job ? `/admin/ai?job=${encodeURIComponent(job)}` : "/admin/ai");
}
