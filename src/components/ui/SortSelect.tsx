import { inputClass } from "@/components/ui/Field";

/**
 * "Urutkan: …" dropdown: the sort control of a list, or of a table on phones (where the column
 * headers, SortableTh, aren't shown). Each option's label is shown after "Urutkan: ".
 */
export function SortSelect<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Width/visibility classes on top of the standard input look */
  className?: string;
}) {
  return (
    <select aria-label="Urutkan" value={value} onChange={(e) => onChange(e.target.value as T)} className={`${inputClass} ${className}`}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          Urutkan: {o.label}
        </option>
      ))}
    </select>
  );
}
