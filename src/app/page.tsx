import { HomeV2 } from "@/components/home/v2/HomeV2";

export const revalidate = 30;

/** `/` — Homepage V2 (Basecamp AI). The previous homepage lives on as HomeV1 in src/components/home/v1, unrouted. */
export default function HomePage() {
  return <HomeV2 />;
}
