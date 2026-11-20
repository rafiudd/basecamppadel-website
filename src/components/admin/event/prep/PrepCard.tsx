import { CheckIcon, CloseIcon } from "@/components/ui/icons";

/**
 * A Persiapan card: status header, body, and an optional money footer (DP, coach fee) behind a
 * hairline. `aligned` cards sit in a parent grid with rows [auto 1fr auto] and use its rows (subgrid),
 * so side-by-side cards keep their headers, bodies and footers on the same lines.
 */
export function PrepCard({
  title,
  ready,
  badge,
  footer,
  aligned,
  children,
}: {
  title: string;
  ready: boolean;
  badge: string;
  footer?: React.ReactNode;
  aligned?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`bg-ink-3 rounded-card p-4 md:p-5 min-w-0 gap-4 ${aligned ? "grid md:grid-rows-subgrid md:row-span-3 content-start" : "flex flex-col"}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap pb-3.5 border-b border-snow/8">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-full flex items-center justify-center flex-none ${ready ? "bg-win text-ink" : "bg-coral/18 text-coral-soft"}`}
          >
            {ready ? <CheckIcon /> : <CloseIcon size={14} strokeWidth={2.5} />}
          </span>
          <h3 className="m-0 font-display font-bold text-base">{title}</h3>
        </div>
        <span className={`rounded-full px-2.5 py-0.75 text-xs font-bold ${ready ? "bg-win/20 text-win-soft" : "bg-coral/18 text-coral-soft"}`}>
          {badge}
        </span>
      </div>
      {aligned ? <div className="flex flex-col gap-4 min-w-0">{children}</div> : children}
      {footer ? <div className="pt-4 border-t border-snow/15 flex flex-col gap-3 min-w-0">{footer}</div> : aligned && <div aria-hidden="true" />}
    </section>
  );
}
