/**
 * A table header cell that sorts its column on click. Its icon is two stacked chevrons: both faint
 * when the column isn't the sort, the active direction's chevron in volt when it is.
 */
export function SortableTh({
  label,
  active,
  dir,
  onSort,
  className = "",
}: {
  label: string;
  /** This column is the current sort */
  active: boolean;
  /** 1 = ascending, -1 = descending (only read when active) */
  dir: 1 | -1;
  onSort: () => void;
  /** Extra classes for the <th> (padding, alignment) */
  className?: string;
}) {
  const on = (d: 1 | -1) => (active && dir === d ? "text-volt" : "text-current opacity-35");
  return (
    <th className={className} aria-sort={active ? (dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex items-center gap-1 bg-transparent border-0 p-0 uppercase tracking-wider font-semibold text-xs cursor-pointer hover:text-snow ${
          active ? "text-snow" : "text-inherit"
        }`}
      >
        {label}
        <svg aria-hidden width="10" height="14" viewBox="0 0 10 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
          <polyline points="2 5.5 5 2.5 8 5.5" className={on(1)} />
          <polyline points="2 8.5 5 11.5 8 8.5" className={on(-1)} />
        </svg>
      </button>
    </th>
  );
}
