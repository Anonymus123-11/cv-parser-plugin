/** Icon SVG nội tuyến — không dùng emoji, không phụ thuộc thư viện icon. */

type IconProps = { size?: number; className?: string };

function Svg({
  size = 18,
  className,
  children,
}: IconProps & { children: React.ReactNode }): React.ReactElement {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconAlert({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <path d="M10 2.8 2.6 16.2h14.8L10 2.8Z" />
      <path d="M10 7.6v3.9" />
      <path d="M10 14.1h.01" />
    </Svg>
  );
}

export function IconCheck({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <path d="M3.6 10.4 7.5 14.3 16.4 5.4" />
    </Svg>
  );
}

export function IconArrowRight({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <path d="M3.5 10h13" />
      <path d="M11.8 5.2 16.6 10l-4.8 4.8" />
    </Svg>
  );
}

export function IconDownload({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <path d="M10 2.8v9.4" />
      <path d="M6.2 8.6 10 12.4l3.8-3.8" />
      <path d="M3.4 15.6h13.2" />
    </Svg>
  );
}

export function IconSpinner({ size = 16, className }: IconProps): React.ReactElement {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10" cy="10" r="7" opacity="0.25" />
      <path d="M17 10a7 7 0 0 0-7-7" />
    </svg>
  );
}

export function IconInfo({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 9v4.4" />
      <path d="M10 6.6h.01" />
    </Svg>
  );
}

export function IconCopy({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <rect x="7" y="7" width="9.4" height="9.4" rx="1.6" />
      <path d="M12.6 7V5.2A1.6 1.6 0 0 0 11 3.6H5.2A1.6 1.6 0 0 0 3.6 5.2V11a1.6 1.6 0 0 0 1.6 1.6H7" />
    </Svg>
  );
}

export function IconTrash({ size, className }: IconProps): React.ReactElement {
  return (
    <Svg size={size} className={className}>
      <path d="M3.8 5.6h12.4" />
      <path d="M8 5.6V3.9h4v1.7" />
      <path d="M5.4 5.6 6.2 16h7.6l.8-10.4" />
    </Svg>
  );
}
