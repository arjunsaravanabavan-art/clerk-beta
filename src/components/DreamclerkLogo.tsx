import React, { useId } from 'react';

export interface DreamclerkLogoProps {
  variant?: 'full' | 'mark';
  /**
   * Background surface tone the transparent logo sits on:
   * - 'auto' (default): inherits container text color (`currentColor`) + Dreamclerk orange accent
   * - 'light': Carbon Black primary + Dreamclerk Orange accent (for white/light backgrounds)
   * - 'dark': Pure White primary + Luminous Dreamclerk Orange accent (for black/dark backgrounds)
   * - 'orange': Pure White primary + Glossy Carbon Black accent (for #FC5D15 orange backgrounds)
   */
  theme?: 'auto' | 'light' | 'dark' | 'orange' | 'pill';
  height?: number;
  customLogoUrl?: string;
  className?: string;
}

/**
 * 100% Transparent, background-adaptive vector recreation of the Dreamclerk Orbital Logo:
 * - Zero opaque pill or box background; blends directly onto white, dark, orange, or photo surfaces
 * - Orbital ring + 4 glossy 3D spheres + sweeping diagonal swoosh + geometric "dc" monogram
 * - Vertical divider bar + bold lowercase "dreamclerk" wordmark
 */
export const DreamclerkLogo: React.FC<DreamclerkLogoProps> = ({
  variant = 'full',
  theme = 'auto',
  height = 32,
  customLogoUrl,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');

  if (customLogoUrl) {
    return (
      <img
        src={customLogoUrl}
        alt="Dreamclerk"
        referrerPolicy="no-referrer"
        style={{ height }}
        className={`w-auto object-contain select-none bg-transparent ${className}`}
      />
    );
  }

  const normalizedTheme = theme === 'pill' ? 'auto' : theme;
  const isOrangeBg = normalizedTheme === 'orange';
  const isDarkBg = normalizedTheme === 'dark';

  const primaryInk =
    normalizedTheme === 'auto'
      ? 'currentColor'
      : isDarkBg || isOrangeBg
        ? '#FFFFFF'
        : '#0A0A0A';

  const accentInk = isOrangeBg ? '#0A0A0A' : '#FC5D15';

  const sphereStops = isOrangeBg
    ? ['#575757', '#141414', '#000000']
    : isDarkBg
      ? ['#FFD099', '#FC5D15', '#B83200']
      : ['#FFB35C', '#FC5D15', '#C43B00'];

  const swoopStops = isOrangeBg
    ? ['#262626', '#0A0A0A', '#000000']
    : isDarkBg
      ? ['#FF651E', '#FC5D15', '#FFA652']
      : ['#E64A07', '#FC5D15', '#FF8A2B'];

  const gradId = `dcOrb_${uid}`;
  const swoopId = `dcSwoop_${uid}`;

  const width = variant === 'mark' ? height : Math.round(height * 3.55);
  const viewBox = variant === 'mark' ? '0 0 120 120' : '0 0 426 120';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={width}
      height={height}
      role="img"
      aria-label="Dreamclerk"
      className={`block bg-transparent ${className}`}
    >
      <defs>
        <radialGradient id={gradId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={sphereStops[0]} />
          <stop offset="48%" stopColor={sphereStops[1]} />
          <stop offset="100%" stopColor={sphereStops[2]} />
        </radialGradient>
        <linearGradient id={swoopId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={swoopStops[0]} />
          <stop offset="55%" stopColor={swoopStops[1]} />
          <stop offset="100%" stopColor={swoopStops[2]} />
        </linearGradient>
      </defs>

      {/* Transparent Adaptive Orbital Ring Icon */}
      <g>
        {/* Outer Orbital Ring */}
        <circle cx="58" cy="60" r="46" fill="none" stroke={primaryInk} strokeWidth="5.2" />

        {/* Sweeping Diagonal Orbital Swoosh */}
        <path
          d="M 28 96 C 55 86, 72 64, 92 26 C 84 44, 66 78, 36 96 Z"
          fill={`url(#${swoopId})`}
        />
        <path
          d="M 30 46 C 40 28, 56 18, 76 16 C 58 23, 44 33, 35 48 Z"
          fill={accentInk}
        />

        {/* Bold Geometric "dc" Monogram */}
        <text
          x="56"
          y="78"
          textAnchor="middle"
          fontFamily="Inter, 'DejaVu Sans', system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize="58"
          letterSpacing="-4.5"
          fill={primaryInk}
        >
          dc
        </text>

        {/* 4 Glossy 3D Orbital Spheres */}
        <circle cx="91" cy="24" r="15.5" fill={`url(#${gradId})`} />
        <circle cx="21" cy="30" r="8.2" fill={`url(#${gradId})`} />
        <circle cx="21" cy="90" r="8.2" fill={`url(#${gradId})`} />
        <circle cx="93" cy="91" r="8" fill={`url(#${gradId})`} />
      </g>

      {variant === 'full' && (
        <g>
          {/* Vertical Divider */}
          <rect x="122" y="32" width="4" height="56" rx="2" fill={accentInk} />
          {/* Wordmark: dream (adaptive primary) + clerk (adaptive accent) */}
          <text
            x="138"
            y="78"
            fontFamily="Inter, 'DejaVu Sans', system-ui, -apple-system, sans-serif"
            fontWeight="900"
            fontSize="54"
            letterSpacing="-2.4"
          >
            <tspan fill={primaryInk}>dream</tspan>
            <tspan fill={accentInk}>clerk</tspan>
          </text>
        </g>
      )}
    </svg>
  );
};

