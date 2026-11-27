import { MountainMark } from "@/components/Logo";

/** "BASECAMP PADEL" mark + wordmark of the admin side menu and phone header, with the role label under it. */
export function AdminBrand({ roleLabel }: { roleLabel?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <MountainMark size={28} />
      <span className="font-display font-bold text-base leading-none whitespace-nowrap">
        BASECAMP <span className="text-coral">PADEL</span>
        {roleLabel && <span className="block mt-1 font-sans font-medium text-xs text-snow/65">{roleLabel}</span>}
      </span>
    </span>
  );
}

/**
 * The admin shell: side menu (desktop), phone header, and the content column. Shared by the admin layout
 * and its loading skeleton so the two always line up.
 */
export function AdminFrame({
  brand,
  nav,
  sideFooter,
  headerEnd,
  bottomNav,
  children,
}: {
  brand: React.ReactNode;
  nav: React.ReactNode;
  sideFooter?: React.ReactNode;
  headerEnd?: React.ReactNode;
  bottomNav?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-ink text-snow font-sans md:flex">
      <aside className="hidden md:flex flex-col flex-none w-60 sticky top-0 h-screen border-r border-snow/10">
        <div className="flex-none px-5 pt-5 pb-6">{brand}</div>
        <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4">{nav}</div>
        {sideFooter && (
          <div className="flex-none border-t border-snow/10 px-5 py-4 flex flex-col gap-3 text-caption text-snow/65">{sideFooter}</div>
        )}
      </aside>
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <header className="md:hidden flex-none flex items-center justify-between gap-3 min-h-14 pl-4 pr-2 py-2 border-b border-snow/10">
          {brand}
          {headerEnd}
        </header>
        <main className="flex-1 px-4 pt-5 pb-24 md:px-8 md:pt-8 md:pb-12 max-w-360 w-full box-border mx-auto">{children}</main>
      </div>
      {bottomNav}
    </div>
  );
}
