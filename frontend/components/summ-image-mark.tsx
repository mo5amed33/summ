/**
 * Server-rendered SUMM identity A mark for generated metadata images.
 *
 * This intentionally does not import components/summ-logo.tsx: that file is
 * a client component (it uses React's useId), while next/og ImageResponse
 * renders on the server. The geometry and colors mirror app/icon.svg:
 * a rising violet-to-teal S path ending in a target point.
 */
export function SummImageMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient
          id="summ-image-path"
          x1="14"
          y1="52"
          x2="50"
          y2="12"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#5B3DF5" />
          <stop offset="1" stopColor="#00A99D" />
        </linearGradient>
      </defs>
      <path
        d="M16 49c10 0 24-3.4 24-12.6 0-8.9-16.6-7.9-16.6-16.6 0-6.1 6.6-8.6 14.6-8.6"
        fill="none"
        stroke="url(#summ-image-path)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <circle cx="16" cy="49" r="4" fill="#5B3DF5" />
      <circle
        cx="48.5"
        cy="11.5"
        r="6"
        fill="none"
        stroke="#00A99D"
        strokeWidth="3.4"
      />
      <circle cx="48.5" cy="11.5" r="2.5" fill="#00A99D" />
    </svg>
  );
}
