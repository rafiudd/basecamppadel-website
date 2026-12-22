/** Stroke icons used across the admin (24×24 viewBox, currentColor). */

type IconProps = { size?: number; strokeWidth?: number; className?: string };

function Icon({ size = 20, strokeWidth = 1.8, className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`flex-none ${className ?? ""}`}
    >
      {children}
    </svg>
  );
}

const make = (paths: React.ReactNode, defaults: IconProps = {}) =>
  function NamedIcon(props: IconProps) {
    return <Icon {...defaults} {...props}>{paths}</Icon>;
  };

export const TrashIcon = make(
  <>
    <polyline points="4 7 20 7" />
    <path d="M9 7V4h6v3" />
    <path d="M6 7l1 13h10l1-13" />
    <line x1="10" y1="11" x2="10" y2="17" />
    <line x1="14" y1="11" x2="14" y2="17" />
  </>,
  { size: 18 },
);
export const ResetIcon = make(
  <>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <polyline points="3 4 3 9 8 9" />
  </>,
  { size: 18 },
);
export const CloseIcon = make(
  <>
    <line x1="6" y1="6" x2="18" y2="18" />
    <line x1="18" y1="6" x2="6" y2="18" />
  </>,
  { size: 18 },
);
export const EyeIcon = make(
  <>
    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </>,
  { size: 18 },
);
export const EyeOffIcon = make(
  <>
    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
    <line x1="2" y1="2" x2="22" y2="22" />
  </>,
  { size: 18 },
);
export const ArrowUpRightIcon = make(
  <>
    <line x1="7" y1="17" x2="17" y2="7" />
    <polyline points="8 7 17 7 17 16" />
  </>,
  { size: 12, strokeWidth: 2.4 },
);
export const CheckIcon = make(<polyline points="5 12 10 17 19 7" />, { size: 16 });
export const PlusIcon = make(
  <>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </>,
  { size: 18, strokeWidth: 2.2 },
);
export const CopyIcon = make(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a1 1 0 0 1 1-1h10" />
  </>,
  { size: 16 },
);
export const EditIcon = make(
  <>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <line x1="13" y1="7" x2="17" y2="11" />
  </>,
);
export const LinkIcon = make(
  <>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </>,
);
export const PlayIcon = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <polygon points="10,8 16,12 10,16" fill="currentColor" stroke="none" />
  </>,
  { size: 22 },
);
export const TrophyIcon = make(
  <>
    <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
    <path d="M16 5h3v2a3 3 0 0 1-3 3" />
    <path d="M8 5H5v2a3 3 0 0 0 3 3" />
    <line x1="12" y1="13" x2="12" y2="17" />
    <path d="M8 20h8l-1-3H9z" />
  </>,
  { size: 22 },
);
export const PeopleIcon = make(
  <>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
    <circle cx="17.5" cy="9" r="2.3" />
    <path d="M16 14.2c2.6.4 4.5 2.6 4.5 5.3" />
  </>,
  { size: 22 },
);
export const StarIcon = make(<polygon points="12 3 14.8 9 21 9.6 16.3 13.8 17.7 20 12 16.8 6.3 20 7.7 13.8 3 9.6 9.2 9" />, { size: 22 });
export const PinIcon = make(
  <>
    <path d="M12 21s-7-6.5-7-11a7 7 0 0 1 14 0c0 4.5-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </>,
  { size: 22 },
);
export const WalletIcon = make(
  <>
    <rect x="3" y="6" width="18" height="14" rx="2" />
    <path d="M3 10h18" />
    <path d="M16 15h2" />
    <path d="M6 6V5a2 2 0 0 1 2-2h8" />
  </>,
);
export const UserIcon = make(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
  </>,
);
export const ChevronDownIcon = make(<polyline points="6 9 12 15 18 9" />, { size: 14, strokeWidth: 2.5 });
export const FilterIcon = make(<polygon points="3 5 21 5 14 13 14 19 10 21 10 13" />, { size: 18 });
export const SearchIcon = make(
  <>
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.5" y2="16.5" />
  </>,
  { size: 18 },
);
export const ShuffleIcon = make(
  <>
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="14" y1="14" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </>,
  { size: 18, strokeWidth: 2 },
);
export const PhoneIcon = make(
  <>
    <rect x="7" y="2" width="10" height="20" rx="2" />
    <line x1="11" y1="18" x2="13" y2="18" />
  </>,
  { size: 18 },
);
export const FormatIcon = make(
  <>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <line x1="4" y1="10" x2="20" y2="10" />
    <line x1="10" y1="10" x2="10" y2="20" />
  </>,
  { size: 18 },
);
export const ListIcon = make(
  <>
    <line x1="8" y1="6" x2="20" y2="6" />
    <line x1="8" y1="12" x2="20" y2="12" />
    <line x1="8" y1="18" x2="20" y2="18" />
    <circle cx="4" cy="6" r="1" fill="currentColor" />
    <circle cx="4" cy="12" r="1" fill="currentColor" />
    <circle cx="4" cy="18" r="1" fill="currentColor" />
  </>,
  { size: 18 },
);
export const ChartIcon = make(
  <>
    <line x1="6" y1="20" x2="6" y2="13" />
    <line x1="12" y1="20" x2="12" y2="6" />
    <line x1="18" y1="20" x2="18" y2="10" />
  </>,
  { size: 18 },
);
export const BracketIcon = make(
  <>
    <path d="M3 5h5v6H3" />
    <path d="M3 13h5v6H3" />
    <path d="M8 8h4v8H8" />
    <line x1="12" y1="12" x2="21" y2="12" />
  </>,
  { size: 18 },
);

export const CoachingIcon = make(
  <>
    <path d="M5 4h11l3 3v13H5z" />
    <line x1="9" y1="10" x2="15" y2="10" />
    <line x1="9" y1="14" x2="15" y2="14" />
  </>,
  { size: 22 },
);

export const UploadIcon = make(
  <>
    <path d="M12 3v12" />
    <polyline points="7 8 12 3 17 8" />
    <path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" />
  </>,
  { size: 18 },
);
export const ImageIcon = make(
  <>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
    <path d="M21 15l-5-5-11 11" />
  </>,
  { size: 18 },
);

export const DotsHorizontalIcon = make(
  <>
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    <circle cx="5" cy="12" r="1.5" fill="currentColor" />
    <circle cx="19" cy="12" r="1.5" fill="currentColor" />
  </>,
  { size: 18 },
);

export const KelasIcon = make(
  <>
    <path d="M2 9l10-5 10 5-10 5z" />
    <path d="M6 11v5c0 1.6 2.7 3 6 3s6-1.4 6-3v-5" />
    <line x1="22" y1="9" x2="22" y2="14" />
  </>,
  { size: 22 },
);


export const SparkIcon = make(
  <>
    <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z" />
    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
  </>,
  { size: 18 },
);
