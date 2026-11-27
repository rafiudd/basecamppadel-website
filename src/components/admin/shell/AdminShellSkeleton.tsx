import { Skeleton } from "@/components/ui/Skeleton";
import AdminLoading from "@/app/admin/loading";
import { AdminBrand, AdminFrame } from "./AdminFrame";
import { ADMIN_NAV_GROUPS } from "./nav";

/** One placeholder per side-menu item (the full admin menu — the role isn't known yet while this shows). */
const NAV_ITEM_COUNT = ADMIN_NAV_GROUPS.reduce((n, g) => n + g.items.length, 0);

/** The admin shell with placeholders in the menu and the generic admin content skeleton, shown while the auth check runs. */
export function AdminShellSkeleton() {
  return (
    <AdminFrame
      brand={<AdminBrand />}
      nav={
        <div className="flex flex-col gap-2">
          {Array.from({ length: NAV_ITEM_COUNT }, (_, i) => (
            <Skeleton key={i} tone="dark" className="h-9 w-full" />
          ))}
        </div>
      }
    >
      <AdminLoading />
    </AdminFrame>
  );
}
