"use client";

import { usePathname } from "next/navigation";
import { isAdminPath } from "@/lib/accountRules";

/**
 * Picks the root loading fallback by path. The root loading.tsx can also catch a hard refresh of an
 * /admin page (e.g. while a dynamic route like /admin/events/[id] loads), and the public homepage
 * skeleton there is disorienting — so /admin gets the admin shell instead. Both trees are rendered on
 * the server and only chosen here.
 */
export function RouteFallback({ admin, children }: { admin: React.ReactNode; children: React.ReactNode }) {
  return isAdminPath(usePathname() ?? "") ? admin : children;
}
