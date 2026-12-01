interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 38, className = "" }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 shadow-sm ${className}`}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="#0F766E" />
      <g transform="rotate(-35 19.5 20.5)">
        <rect
          x="9.5"
          y="14.5"
          width="20"
          height="12"
          rx="6"
          stroke="#FFFFFF"
          strokeWidth="2.3"
        />
        <path d="M19.5 14.5V26.5" stroke="#FFFFFF" strokeWidth="2.1" />
        <rect
          x="10.6"
          y="15.6"
          width="8.2"
          height="9.8"
          rx="4.1"
          fill="#FFFFFF"
          fillOpacity="0.22"
        />
      </g>
      <path
        d="M11.5 29.5H15.2L17.2 26.2L19.6 32.2L21.8 27.6L23.3 29.5H28.5"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="31.5"
        cy="8.5"
        r="4.2"
        fill="#F59E0B"
        stroke="#0F766E"
        strokeWidth="1.6"
      />
    </svg>
  );
}
