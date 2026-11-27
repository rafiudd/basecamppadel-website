import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getAdminUser } from "@/lib/auth";
import { accountHome, canOpenAdminPath, type StaffRole } from "@/lib/accountRules";
import { AdminSideNav } from "@/components/admin/shell/AdminSideNav";
import { AdminBottomNav } from "@/components/admin/shell/AdminBottomNav";
import { AdminAccountMenu } from "@/components/admin/shell/AdminAccountMenu";
import { Toaster } from "@/components/ui/Toast";
import { SignOutForm } from "@/components/admin/shell/SignOutForm";
import { AdminShellSkeleton } from "@/components/admin/shell/AdminShellSkeleton";
import { AdminBrand, AdminFrame } from "@/components/admin/shell/AdminFrame";

export const metadata = { title: "Admin — Basecamp Padel", robots: { index: false } };
export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<StaffRole, string> = { admin: "Admin", coach: "Coach", scorekeeper: "Score Keeper" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* own boundary: the auth check suspends this layout on a hard refresh, which would otherwise
          fall through to the root loading.tsx (that one also shows the admin shell on /admin paths) */}
      <Suspense fallback={<AdminShellSkeleton />}>
        <AdminContent>{children}</AdminContent>
      </Suspense>
      <Toaster />
    </>
  );
}

async function AdminContent({ children }: { children: React.ReactNode }) {
  const { user, role } = await getAdminUser();
  const headersList = await headers();
  const pathname = headersList.get("x-pathname") ?? "";

  // /admin/login renders without the shell
  if (!user) {
    if (pathname && !pathname.startsWith("/admin/login")) {
      redirect(`/admin/login?next=${encodeURIComponent(pathname)}`);
    }
    return <>{children}</>;
  }

  // User biasa (atau akun staf yang dinonaktifkan): dilarang masuk area admin sama sekali
  if (!role) {
    redirect("/");
  }

  // Coach hanya area coaching, score keeper hanya area live; /admin/users hanya admin
  const home = accountHome(role);
  if (pathname && !canOpenAdminPath(role, pathname)) {
    redirect(home);
  }

  const brand = (
    <Link href={home} className="no-underline text-snow">
      <AdminBrand roleLabel={ROLE_LABEL[role]} />
    </Link>
  );

  return (
    <AdminFrame
      brand={brand}
      nav={<AdminSideNav role={role} />}
      sideFooter={
        <>
          <span className="truncate" title={user.email ?? ""}>{user.email}</span>
          <Link href="/" className="text-snow/80 no-underline hover:text-volt whitespace-nowrap">Lihat situs ↗</Link>
          <SignOutForm className="btn w-full min-h-10 px-4.5 py-2.5 tracking-button whitespace-nowrap" />
        </>
      }
      headerEnd={<AdminAccountMenu email={user.email ?? ""} isAdmin={role === "admin"} />}
      bottomNav={<AdminBottomNav role={role} />}
    >
      {children}
    </AdminFrame>
  );
}

