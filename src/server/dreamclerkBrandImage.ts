import fs from 'fs';
import { Resvg } from '@resvg/resvg-js';

export type BrandImageStyle =
  | 'editorial-poster'
  | 'dark-spotlight'
  | 'white-blueprint'
  | 'bw-orange-photo'
  | 'bold-quote'
  | 'bento-grid'
  | 'step-playbook'
  | 'newspaper-brief';

export const VALID_BRAND_IMAGE_STYLES: readonly BrandImageStyle[] = [
  'editorial-poster',
  'dark-spotlight',
  'white-blueprint',
  'bw-orange-photo',
  'bold-quote',
  'bento-grid',
  'step-playbook',
  'newspaper-brief',
] as const;

export function normalizeBrandImageStyle(val: unknown): BrandImageStyle {
  const s = String(val || '').trim() as BrandImageStyle;
  return VALID_BRAND_IMAGE_STYLES.includes(s) ? s : 'editorial-poster';
}

export type BrandAspectRatio = '4:3' | '1:1' | '16:9';

export type BrandVisualMotif =
  | 'growth-bars'
  | 'workflow-nodes'
  | 'terminal-code'
  | 'target-rings'
  | 'step-ladder';

export type BrandLogoStyle = 'orbital-full' | 'orbital-mark' | 'custom';

export interface BrandPosterSpec {
  kicker: string;
  headline: string;
  accentPhrase: string;
  statValue: string;
  statLabel: string;
  showStat?: boolean;
  takeaways: string[];
  motif: BrandVisualMotif;
  footerUrl: string;
  ctaText?: string;
  logoStyle?: BrandLogoStyle;
  customLogoDataUrl?: string;
  attachmentImageDataUrl?: string;
  attachmentCaption?: string;
}

const FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-ExtraBold.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf',
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf',
];

const EXISTING_FONT_FILES = FONT_CANDIDATES.filter((p) => {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
});

// Strict Dreamclerk Palette: Orange (#FC5D15), White (#FFFFFF), Black (#0A0A0A) + monochrome neutrals
const ORANGE = '#FC5D15';
const WHITE = '#FFFFFF';
const BLACK = '#0A0A0A';
const DARK_SURFACE = '#141414';
const DARK_BORDER = '#262626';
const LIGHT_GRID = '#E6E6E6';
const LIGHT_SURFACE = '#F7F7F7';
const MUTED_DARK = '#A3A3A3';
const MUTED_LIGHT = '#525252';

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanText(str: string, maxLen: number): string {
  return String(str || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isSafeImageDataUrl(val?: string): val is string {
  if (!val) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(val.trim());
}

function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = cleanText(text, 260).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        return lines;
      }
      current = word.length > maxCharsPerLine ? word.slice(0, maxCharsPerLine - 1) + '…' : word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length >= maxCharsPerLine - 1 ? last.slice(0, maxCharsPerLine - 2) + '…' : `${last}…`;
  }
  return lines;
}

function charsForWidth(px: number, fontSize: number, bold = true): number {
  const avgGlyphRatio = bold ? 0.64 : 0.56;
  return Math.max(8, Math.floor(px / (fontSize * avgGlyphRatio)));
}

function renderHeadlineLineWithAccent(
  line: string,
  accentPhrase: string,
  baseColor: string,
  accentColor: string
): string {
  const cleanAccent = cleanText(accentPhrase, 44);
  if (!cleanAccent) return escapeXml(line);

  const lowerLine = line.toLowerCase();
  const lowerAccent = cleanAccent.toLowerCase();
  const directIdx = lowerLine.indexOf(lowerAccent);
  if (directIdx !== -1) {
    const before = line.slice(0, directIdx);
    const match = line.slice(directIdx, directIdx + cleanAccent.length);
    const after = line.slice(directIdx + cleanAccent.length);
    return `${escapeXml(before)}<tspan fill="${accentColor}">${escapeXml(match)}</tspan>${escapeXml(after)}`;
  }

  const accentWords = new Set(lowerAccent.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
  if (accentWords.size === 0) return escapeXml(line);

  const tokens = line.split(/(\s+)/);
  let matchedAny = false;
  const rendered = tokens
    .map((tok) => {
      const normalized = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalized && accentWords.has(normalized)) {
        matchedAny = true;
        return `<tspan fill="${accentColor}">${escapeXml(tok)}</tspan>`;
      }
      return escapeXml(tok);
    })
    .join('');

  return matchedAny ? rendered : `<tspan fill="${baseColor}">${escapeXml(line)}</tspan>`;
}

function renderOrbitalLogoDefs(): string {
  return `
    <!-- Light background spheres & swoosh -->
    <radialGradient id="dcOrbSphereLight" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#FFB35C" />
      <stop offset="48%" stop-color="#FC5D15" />
      <stop offset="100%" stop-color="#C43B00" />
    </radialGradient>
    <linearGradient id="dcOrbSwoopLight" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#E64A07" />
      <stop offset="55%" stop-color="#FC5D15" />
      <stop offset="100%" stop-color="#FF8A2B" />
    </linearGradient>

    <!-- Dark background luminous orange spheres & swoosh -->
    <radialGradient id="dcOrbSphereDark" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#FFD099" />
      <stop offset="48%" stop-color="#FC5D15" />
      <stop offset="100%" stop-color="#B83200" />
    </radialGradient>
    <linearGradient id="dcOrbSwoopDark" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#FF651E" />
      <stop offset="55%" stop-color="#FC5D15" />
      <stop offset="100%" stop-color="#FFA652" />
    </linearGradient>

    <!-- Orange background glossy carbon-black spheres & swoosh -->
    <radialGradient id="dcOrbSphereOrange" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#575757" />
      <stop offset="48%" stop-color="#141414" />
      <stop offset="100%" stop-color="#000000" />
    </radialGradient>
    <linearGradient id="dcOrbSwoopOrange" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#262626" />
      <stop offset="55%" stop-color="#0A0A0A" />
      <stop offset="100%" stop-color="#000000" />
    </linearGradient>
  `;
}

function renderDreamclerkOrbitalLogo(
  x: number,
  y: number,
  theme: 'dark' | 'light' | 'orange',
  spec: BrandPosterSpec,
  align: 'left' | 'right' | 'center' = 'left',
  scaleFactor = 1
): string {
  const logoStyle: BrandLogoStyle = spec.logoStyle || 'orbital-full';
  const hasCustomLogo = logoStyle === 'custom' && isSafeImageDataUrl(spec.customLogoDataUrl);

  const isMarkOnly = logoStyle === 'orbital-mark';
  const scale = 0.42 * scaleFactor;
  const logoH = Math.round(120 * scale);
  const logoW = Math.round((hasCustomLogo ? 210 : isMarkOnly ? 120 * scale : 430 * scale));
  const drawX =
    align === 'right' ? x - logoW : align === 'center' ? x - Math.round(logoW / 2) : x;

  if (hasCustomLogo) {
    const customW = Math.round(210 * scaleFactor);
    const customH = Math.round(52 * scaleFactor);
    const customX =
      align === 'right' ? x - customW : align === 'center' ? x - Math.round(customW / 2) : x;
    const preserveAlign =
      align === 'right' ? 'xMaxYMid meet' : align === 'center' ? 'xMidYMid meet' : 'xMinYMid meet';
    return `
      <g>
        <image href="${spec.customLogoDataUrl}" x="${customX}" y="${y}" width="${customW}" height="${customH}" preserveAspectRatio="${preserveAlign}" />
      </g>
    `;
  }

  // 100% transparent background — colors adapt natively to light, dark, and orange poster surfaces
  const primaryInk = theme === 'light' ? BLACK : WHITE;
  const accentInk = theme === 'orange' ? BLACK : ORANGE;
  const sphereGrad =
    theme === 'orange'
      ? 'url(#dcOrbSphereOrange)'
      : theme === 'dark'
        ? 'url(#dcOrbSphereDark)'
        : 'url(#dcOrbSphereLight)';
  const swoopGrad =
    theme === 'orange'
      ? 'url(#dcOrbSwoopOrange)'
      : theme === 'dark'
        ? 'url(#dcOrbSwoopDark)'
        : 'url(#dcOrbSwoopLight)';

  const innerY = y + Math.round((54 * scaleFactor - logoH) / 2);

  return `
    <g transform="translate(${drawX}, ${innerY}) scale(${scale})">
      <circle cx="58" cy="60" r="46" fill="none" stroke="${primaryInk}" stroke-width="5.5" />
      <path d="M 28 96 C 55 86, 72 64, 92 26 C 84 44, 66 78, 36 96 Z" fill="${swoopGrad}" />
      <path d="M 30 46 C 40 28, 56 18, 76 16 C 58 23, 44 33, 35 48 Z" fill="${accentInk}" />
      <text x="56" y="79" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="56" letter-spacing="-4" fill="${primaryInk}">dc</text>
      <circle cx="91" cy="24" r="15.5" fill="${sphereGrad}" />
      <circle cx="21" cy="30" r="8.2" fill="${sphereGrad}" />
      <circle cx="21" cy="90" r="8.2" fill="${sphereGrad}" />
      <circle cx="93" cy="91" r="8" fill="${sphereGrad}" />
      ${
        isMarkOnly
          ? ''
          : `
        <rect x="122" y="30" width="4.5" height="60" rx="2" fill="${accentInk}" />
        <text x="140" y="79" font-family="DejaVu Sans" font-weight="700" font-size="54" letter-spacing="-2">
          <tspan fill="${primaryInk}">dream</tspan><tspan fill="${accentInk}">clerk</tspan>
        </text>
      `
      }
    </g>
  `;
}

function renderVectorMotif(
  motif: BrandVisualMotif,
  x: number,
  y: number,
  w: number,
  h: number,
  fgColor: string,
  accentColor: string,
  subtleColor: string
): string {
  const cx = x + w / 2;
  const cy = y + h / 2;

  switch (motif) {
    case 'growth-bars': {
      const base = y + h - 20;
      const barW = Math.max(14, Math.floor((w - 68) / 5));
      const heights = [0.28, 0.44, 0.56, 0.74, 0.94];
      const bars = heights
        .map((ratio, idx) => {
          const bh = Math.max(18, Math.round((h - 46) * ratio));
          const bx = x + 18 + idx * (barW + 8);
          const by = base - bh;
          const fill = idx === 4 ? accentColor : idx === 3 ? fgColor : subtleColor;
          return `<rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="6" fill="${fill}" />`;
        })
        .join('');
      const x1 = x + 22;
      const y1 = base - Math.round((h - 46) * 0.34);
      const x2 = x + w - 28;
      const y2 = base - Math.round((h - 46) * 0.95);
      return `
        <g>
          <line x1="${x + 12}" y1="${base + 6}" x2="${x + w - 12}" y2="${base + 6}" stroke="${subtleColor}" stroke-width="2" />
          ${bars}
          <path d="M ${x1} ${y1} Q ${cx} ${cy - 8} ${x2} ${y2}" fill="none" stroke="${accentColor}" stroke-width="4" stroke-linecap="round" />
          <circle cx="${x2}" cy="${y2}" r="7" fill="${accentColor}" />
        </g>
      `;
    }

    case 'workflow-nodes': {
      const n1 = { x: x + Math.round(w * 0.2), y: y + Math.round(h * 0.28) };
      const n2 = { x: x + Math.round(w * 0.8), y: y + Math.round(h * 0.24) };
      const n3 = { x: cx, y: cy + 4 };
      const n4 = { x: x + Math.round(w * 0.22), y: y + Math.round(h * 0.78) };
      const n5 = { x: x + Math.round(w * 0.8), y: y + Math.round(h * 0.76) };
      const rCore = Math.min(26, Math.round(Math.min(w, h) * 0.14));
      return `
        <g>
          <line x1="${n1.x}" y1="${n1.y}" x2="${n3.x}" y2="${n3.y}" stroke="${subtleColor}" stroke-width="3" />
          <line x1="${n2.x}" y1="${n2.y}" x2="${n3.x}" y2="${n3.y}" stroke="${accentColor}" stroke-width="3" />
          <line x1="${n4.x}" y1="${n4.y}" x2="${n3.x}" y2="${n3.y}" stroke="${subtleColor}" stroke-width="3" />
          <line x1="${n5.x}" y1="${n5.y}" x2="${n3.x}" y2="${n3.y}" stroke="${fgColor}" stroke-width="3" />
          <line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="${subtleColor}" stroke-width="2" stroke-dasharray="6 6" />
          <circle cx="${n1.x}" cy="${n1.y}" r="13" fill="${subtleColor}" stroke="${fgColor}" stroke-width="2.5" />
          <circle cx="${n2.x}" cy="${n2.y}" r="15" fill="${accentColor}" />
          <circle cx="${n4.x}" cy="${n4.y}" r="12" fill="${subtleColor}" stroke="${fgColor}" stroke-width="2.5" />
          <circle cx="${n5.x}" cy="${n5.y}" r="13" fill="${fgColor}" />
          <circle cx="${n3.x}" cy="${n3.y}" r="${rCore}" fill="${accentColor}" />
          <circle cx="${n3.x}" cy="${n3.y}" r="${Math.round(rCore * 0.4)}" fill="${WHITE}" />
        </g>
      `;
    }

    case 'terminal-code': {
      const innerX = x + 12;
      const innerY = y + 12;
      const innerW = w - 24;
      const innerH = h - 24;
      return `
        <g>
          <rect x="${innerX}" y="${innerY}" width="${innerW}" height="${innerH}" rx="12" fill="none" stroke="${subtleColor}" stroke-width="2.5" />
          <line x1="${innerX}" y1="${innerY + 30}" x2="${innerX + innerW}" y2="${innerY + 30}" stroke="${subtleColor}" stroke-width="2" />
          <circle cx="${innerX + 18}" cy="${innerY + 15}" r="4.5" fill="${accentColor}" />
          <circle cx="${innerX + 33}" cy="${innerY + 15}" r="4.5" fill="${fgColor}" />
          <circle cx="${innerX + 48}" cy="${innerY + 15}" r="4.5" fill="${subtleColor}" />
          <rect x="${innerX + 20}" y="${innerY + 46}" width="${Math.round(innerW * 0.42)}" height="10" rx="5" fill="${accentColor}" />
          <rect x="${innerX + 20}" y="${innerY + 68}" width="${Math.round(innerW * 0.68)}" height="10" rx="5" fill="${fgColor}" />
          <rect x="${innerX + 36}" y="${innerY + 90}" width="${Math.round(innerW * 0.52)}" height="10" rx="5" fill="${subtleColor}" />
          <rect x="${innerX + 36}" y="${innerY + 112}" width="${Math.round(innerW * 0.60)}" height="10" rx="5" fill="${accentColor}" />
          ${
            innerH > 150
              ? `<rect x="${innerX + 20}" y="${innerY + 134}" width="${Math.round(innerW * 0.34)}" height="10" rx="5" fill="${fgColor}" />`
              : ''
          }
        </g>
      `;
    }

    case 'step-ladder': {
      const steps = 4;
      const stepW = Math.floor((w - 44) / steps);
      const stepH = Math.floor((h - 44) / steps);
      const rects = Array.from({ length: steps })
        .map((_, idx) => {
          const sx = x + 18 + idx * stepW;
          const sy = y + h - 22 - (idx + 1) * stepH;
          const isTop = idx === steps - 1;
          return `<rect x="${sx}" y="${sy}" width="${stepW + 8}" height="${Math.max(12, stepH - 6)}" rx="6" fill="${isTop ? accentColor : idx === 2 ? fgColor : subtleColor}" />`;
        })
        .join('');
      return `
        <g>
          ${rects}
          <circle cx="${x + w - 28}" cy="${y + 28}" r="12" fill="${accentColor}" />
        </g>
      `;
    }

    case 'target-rings':
    default: {
      const maxR = Math.min(w, h) * 0.38;
      return `
        <g>
          <circle cx="${cx}" cy="${cy}" r="${maxR.toFixed(0)}" fill="none" stroke="${subtleColor}" stroke-width="3" />
          <circle cx="${cx}" cy="${cy}" r="${(maxR * 0.72).toFixed(0)}" fill="none" stroke="${fgColor}" stroke-width="3" stroke-dasharray="10 8" />
          <circle cx="${cx}" cy="${cy}" r="${(maxR * 0.45).toFixed(0)}" fill="none" stroke="${accentColor}" stroke-width="5" />
          <circle cx="${cx}" cy="${cy}" r="${(maxR * 0.18).toFixed(0)}" fill="${accentColor}" />
          <line x1="${cx - maxR - 12}" y1="${cy}" x2="${cx + maxR + 12}" y2="${cy}" stroke="${subtleColor}" stroke-width="1.5" />
          <line x1="${cx}" y1="${cy - maxR - 12}" x2="${cx}" y2="${cy + maxR + 12}" stroke="${subtleColor}" stroke-width="1.5" />
        </g>
      `;
    }
  }
}

function renderMediaSlot(
  spec: BrandPosterSpec,
  clipId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fgColor: string,
  accentColor: string,
  subtleColor: string
): { defs: string; content: string } {
  if (isSafeImageDataUrl(spec.attachmentImageDataUrl)) {
    const caption = cleanText(spec.attachmentCaption || '', 34);
    return {
      defs: `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" /></clipPath>`,
      content: `
        <g>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${BLACK}" />
          <image href="${spec.attachmentImageDataUrl}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice" />
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="none" stroke="${accentColor}" stroke-width="2" />
          ${
            caption
              ? `
            <rect x="${x + 12}" y="${y + h - 38}" width="${Math.min(w - 24, caption.length * 9 + 24)}" height="28" rx="6" fill="${BLACK}" fill-opacity="0.88" stroke="${ORANGE}" stroke-width="1" />
            <text x="${x + 24}" y="${y + h - 19}" font-family="JetBrains Mono" font-weight="700" font-size="12" fill="${WHITE}">${escapeXml(caption)}</text>
          `
              : ''
          }
        </g>
      `,
    };
  }

  return {
    defs: '',
    content: renderVectorMotif(spec.motif, x, y, w, h, fgColor, accentColor, subtleColor),
  };
}

function getDimensions(aspectRatio: BrandAspectRatio): { width: number; height: number } {
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  if (aspectRatio === '16:9') return { width: 1280, height: 720 };
  return { width: 1200, height: 900 };
}

// ============================================================================
// DESIGN 1: SWISS GRID (editorial-poster)
// Carbon black architectural grid + orange spine + left checklist + right framed card
// ============================================================================
function buildEditorialPosterSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isSquare = aspectRatio === '1:1';
  const isWide = aspectRatio === '16:9';
  const showStat = spec.showStat !== false;

  const padX = isSquare ? 68 : 72;
  const padY = isWide ? 44 : 56;
  const leftW = isSquare ? W - padX * 2 : Math.round(W * 0.57);
  const rightX = padX + leftW + 34;
  const rightW = W - rightX - padX;

  const gridLines: string[] = [];
  for (let gx = 60; gx < W; gx += 60) {
    gridLines.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="#161616" stroke-width="1" />`);
  }
  for (let gy = 60; gy < H; gy += 60) {
    gridLines.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="#161616" stroke-width="1" />`);
  }

  const headlineFont = isWide ? 44 : isSquare ? 52 : 48;
  const headlineLeading = Math.round(headlineFont * 1.18);
  const headlineLines = wrapText(spec.headline, charsForWidth(leftW - 12, headlineFont, true), 3);
  const headlineY = padY + 130;

  const headlineSvg = headlineLines
    .map((line, i) => {
      const y = headlineY + i * headlineLeading;
      return `<text x="${padX}" y="${y}" font-family="DejaVu Sans" font-weight="700" font-size="${headlineFont}" fill="${WHITE}" letter-spacing="-0.8">${renderHeadlineLineWithAccent(
        line,
        spec.accentPhrase,
        WHITE,
        ORANGE
      )}</text>`;
    })
    .join('');

  const takeawaysStartY = headlineY + headlineLines.length * headlineLeading + (isWide ? 28 : 40);
  const takeawayGap = isWide ? 68 : 80;
  const takeawayFont = isWide ? 16 : 17;
  const boxW = isSquare ? Math.round((W - padX * 2) * 0.56) : leftW - 10;
  const takeawayMaxChars = charsForWidth(boxW - 76, takeawayFont, false);
  const takeaways = spec.takeaways.filter(Boolean).slice(0, 3);

  const takeawaysSvg = takeaways
    .map((item, idx) => {
      const ty = takeawaysStartY + idx * takeawayGap;
      const boxH = isWide ? 56 : 66;
      const wrapped = wrapText(item, takeawayMaxChars, 2);
      const textY = wrapped.length > 1 ? ty + 25 : ty + Math.round(boxH / 2) + 6;
      return `
        <g>
          <rect x="${padX}" y="${ty}" width="${boxW}" height="${boxH}" rx="10" fill="${DARK_SURFACE}" stroke="${DARK_BORDER}" stroke-width="1.5" />
          <rect x="${padX + 12}" y="${ty + Math.round((boxH - 30) / 2)}" width="34" height="30" rx="6" fill="${ORANGE}" />
          <text x="${padX + 29}" y="${ty + Math.round(boxH / 2) + 5}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${BLACK}">0${idx + 1}</text>
          ${wrapped
            .map(
              (line, li) =>
                `<text x="${padX + 58}" y="${textY + li * 21}" font-family="DejaVu Sans" font-weight="400" font-size="${takeawayFont}" fill="${WHITE}">${escapeXml(line)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  const cardX = isSquare ? padX + boxW + 28 : rightX;
  const cardY = isSquare ? takeawaysStartY : padY + 94;
  const cardW = isSquare ? W - padX - cardX : rightW;
  const cardH = isSquare ? Math.min(H - cardY - 110, takeawayGap * 3 - 14) : H - cardY - 118;

  const motifH = showStat ? Math.max(130, cardH - 165) : cardH - 28;
  const media = renderMediaSlot(
    spec,
    'epMediaClip',
    cardX + 14,
    cardY + 14,
    cardW - 28,
    motifH,
    WHITE,
    ORANGE,
    '#2B2B2B'
  );

  const statText = cleanText(spec.statValue, 12);
  const statFont = statText.length > 6 ? 34 : statText.length > 4 ? 42 : 54;
  const statLabelLines = wrapText(spec.statLabel, charsForWidth(cardW - 52, 16, false), 2);

  const footerY = H - 78;
  const kickerText = cleanText(spec.kicker || 'DREAMCLERK INSIGHT', 28).toUpperCase();
  const kickerW = Math.min(340, Math.max(170, kickerText.length * 11 + 36));
  const ctaText = cleanText(spec.ctaText || 'READ FULL GUIDE', 20).toUpperCase();

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${media.defs}</defs>
  <rect width="${W}" height="${H}" fill="${BLACK}" />
  ${gridLines.join('')}
  <rect x="0" y="0" width="16" height="${H}" fill="${ORANGE}" />
  <rect x="${padX}" y="${padY + 8}" width="${kickerW}" height="38" rx="6" fill="${ORANGE}" />
  <text x="${padX + 18}" y="${padY + 33}" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${BLACK}" letter-spacing="1.4">${escapeXml(kickerText)}</text>
  ${renderDreamclerkOrbitalLogo(W - padX, padY, 'dark', spec, 'right')}
  ${headlineSvg}
  <rect x="${padX}" y="${headlineY + headlineLines.length * headlineLeading - 6}" width="110" height="6" rx="3" fill="${ORANGE}" />
  ${takeawaysSvg}
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="16" fill="${DARK_SURFACE}" stroke="${ORANGE}" stroke-width="2" />
  ${media.content}
  ${
    showStat
      ? `
    <line x1="${cardX + 24}" y1="${cardY + motifH + 18}" x2="${cardX + cardW - 24}" y2="${cardY + motifH + 18}" stroke="${DARK_BORDER}" stroke-width="1.5" />
    <text x="${cardX + 26}" y="${cardY + motifH + 74}" font-family="DejaVu Sans" font-weight="700" font-size="${statFont}" fill="${ORANGE}" letter-spacing="-1">${escapeXml(statText)}</text>
    ${statLabelLines
      .map(
        (line, li) =>
          `<text x="${cardX + 26}" y="${cardY + motifH + 106 + li * 22}" font-family="DejaVu Sans" font-weight="400" font-size="16" fill="${WHITE}">${escapeXml(line)}</text>`
      )
      .join('')}
  `
      : ''
  }
  <line x1="${padX}" y1="${footerY}" x2="${W - padX}" y2="${footerY}" stroke="${DARK_BORDER}" stroke-width="1.5" />
  <text x="${padX}" y="${footerY + 42}" font-family="JetBrains Mono" font-weight="700" font-size="16" fill="${MUTED_DARK}">${escapeXml(cleanText(spec.footerUrl, 58))}</text>
  <rect x="${W - padX - 186}" y="${footerY + 16}" width="186" height="38" rx="8" fill="${WHITE}" />
  <text x="${W - padX - 93}" y="${footerY + 41}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="13" fill="${BLACK}">${escapeXml(ctaText)}</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 2: HERO METRIC SPOTLIGHT (dark-spotlight)
// Top-to-bottom dramatic giant stat hero + full-width bold headline + 3-column bottom bar
// ============================================================================
function buildDarkSpotlightSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const padX = 68;
  const padY = isWide ? 40 : 54;

  const dots: string[] = [];
  for (let dx = 44; dx < W; dx += 44) {
    for (let dy = 44; dy < H; dy += 44) {
      dots.push(`<circle cx="${dx}" cy="${dy}" r="1.3" fill="#202020" />`);
    }
  }

  const statText = cleanText(spec.statValue || '3X', 12);
  const heroStatFont = isWide ? 94 : statText.length > 5 ? 84 : 114;
  const heroY = padY + (isWide ? 168 : 206);

  // Right media pill in top hero band
  const mediaW = isWide ? 310 : 290;
  const mediaH = isWide ? 175 : 210;
  const mediaX = W - padX - mediaW;
  const mediaY = padY + 76;
  const media = renderMediaSlot(
    spec,
    'dsHeroClip',
    mediaX,
    mediaY,
    mediaW,
    mediaH,
    WHITE,
    ORANGE,
    '#2B2B2B'
  );

  // Center full-width headline below hero stat
  const headlineY = mediaY + mediaH + (isWide ? 62 : 84);
  const headlineFont = isWide ? 42 : isSquare ? 50 : 46;
  const headlineLeading = Math.round(headlineFont * 1.16);
  const headlineLines = wrapText(spec.headline, charsForWidth(W - padX * 2, headlineFont, true), 2);

  const headlineSvg = headlineLines
    .map((line, i) => {
      const y = headlineY + i * headlineLeading;
      return `<text x="${padX}" y="${y}" font-family="DejaVu Sans" font-weight="700" font-size="${headlineFont}" fill="${WHITE}" letter-spacing="-1">${renderHeadlineLineWithAccent(
        line,
        spec.accentPhrase,
        WHITE,
        ORANGE
      )}</text>`;
    })
    .join('');

  // Bottom 3-column horizontal takeaway strip
  const colGap = 22;
  const colW = Math.floor((W - padX * 2 - colGap * 2) / 3);
  const colH = isWide ? 128 : isSquare ? 190 : 156;
  const colY = H - colH - 68;
  const takeaways = [
    spec.takeaways[0] || 'Focus on verifiable proof of work',
    spec.takeaways[1] || 'Show live project outcomes clearly',
    spec.takeaways[2] || 'Stand out in every hiring pipeline',
  ];

  const colFont = isWide ? 15 : 16;
  const colChars = charsForWidth(colW - 36, colFont, false);
  const columnsSvg = takeaways
    .map((item, idx) => {
      const cx = padX + idx * (colW + colGap);
      const lines = wrapText(item, colChars, 3);
      return `
        <g>
          <rect x="${cx}" y="${colY}" width="${colW}" height="${colH}" rx="14" fill="${DARK_SURFACE}" stroke="${idx === 2 ? ORANGE : DARK_BORDER}" stroke-width="${idx === 2 ? '2' : '1.5'}" />
          <text x="${cx + 18}" y="${colY + 32}" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${ORANGE}">STEP 0${idx + 1}</text>
          ${lines
            .map(
              (l, li) =>
                `<text x="${cx + 18}" y="${colY + 62 + li * 23}" font-family="DejaVu Sans" font-weight="400" font-size="${colFont}" fill="${WHITE}">${escapeXml(l)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  const kickerText = cleanText(spec.kicker || 'DREAMCLERK METRIC', 28).toUpperCase();

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    ${renderOrbitalLogoDefs()}
    ${media.defs}
    <radialGradient id="dsGlow" cx="25%" cy="28%" r="45%">
      <stop offset="0%" stop-color="${ORANGE}" stop-opacity="0.32" />
      <stop offset="100%" stop-color="${BLACK}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${BLACK}" />
  ${dots.join('')}
  <rect width="${W}" height="${H}" fill="url(#dsGlow)" />

  <!-- Top Brand + Kicker -->
  ${renderDreamclerkOrbitalLogo(padX, padY, 'dark', spec, 'left')}
  <text x="${W - padX}" y="${padY + 34}" text-anchor="end" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${ORANGE}" letter-spacing="1.8">${escapeXml(kickerText)}</text>

  <!-- Giant Hero Stat Left + Visual Frame Right -->
  <text x="${padX}" y="${heroY}" font-family="DejaVu Sans" font-weight="700" font-size="${heroStatFont}" fill="${ORANGE}" letter-spacing="-3">${escapeXml(statText)}</text>
  <text x="${padX + 4}" y="${heroY + 36}" font-family="JetBrains Mono" font-weight="700" font-size="18" fill="${WHITE}" letter-spacing="0.4">${escapeXml(cleanText(spec.statLabel || 'Verified career advantage', 42).toUpperCase())}</text>

  <rect x="${mediaX - 6}" y="${mediaY - 6}" width="${mediaW + 12}" height="${mediaH + 12}" rx="16" fill="${DARK_SURFACE}" stroke="${DARK_BORDER}" stroke-width="2" />
  ${media.content}

  <!-- Full-Width Headline -->
  <line x1="${padX}" y1="${headlineY - headlineFont - 12}" x2="${W - padX}" y2="${headlineY - headlineFont - 12}" stroke="${DARK_BORDER}" stroke-width="1.5" />
  ${headlineSvg}

  <!-- Bottom 3-Column Strip -->
  ${columnsSvg}

  <!-- Bottom Orange Accent Rule + URL -->
  <rect x="0" y="${H - 10}" width="${W}" height="10" fill="${ORANGE}" />
  <text x="${padX}" y="${H - 28}" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${MUTED_DARK}">${escapeXml(cleanText(spec.footerUrl, 64))}</text>
  <text x="${W - padX}" y="${H - 28}" text-anchor="end" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${ORANGE}">${escapeXml(cleanText(spec.ctaText || 'READ FULL GUIDE', 24).toUpperCase())} →</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 3: WHITE SWISS BLUEPRINT (white-blueprint)
// Crisp pure white architectural blueprint with hard black offset shadow cards
// ============================================================================
function buildWhiteBlueprintSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const showStat = spec.showStat !== false;
  const padX = 68;
  const padY = isWide ? 42 : 52;

  const gridLines: string[] = [];
  for (let gx = 40; gx < W; gx += 40) {
    gridLines.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="${LIGHT_GRID}" stroke-width="1" />`);
  }
  for (let gy = 40; gy < H; gy += 40) {
    gridLines.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="${LIGHT_GRID}" stroke-width="1" />`);
  }

  const leftW = Math.round((W - padX * 2) * 0.58);
  const rightX = padX + leftW + 34;
  const rightW = W - rightX - padX;

  const headlineFont = isWide ? 42 : isSquare ? 44 : 46;
  const headlineLeading = Math.round(headlineFont * 1.18);
  const headlineLines = wrapText(spec.headline, charsForWidth(leftW - 8, headlineFont, true), 3);
  const headlineY = padY + 130;

  const headlineSvg = headlineLines
    .map((line, i) => {
      const y = headlineY + i * headlineLeading;
      return `<text x="${padX}" y="${y}" font-family="DejaVu Sans" font-weight="700" font-size="${headlineFont}" fill="${BLACK}" letter-spacing="-0.8">${renderHeadlineLineWithAccent(
        line,
        spec.accentPhrase,
        BLACK,
        ORANGE
      )}</text>`;
    })
    .join('');

  const takeawaysY = headlineY + headlineLines.length * headlineLeading + (isWide ? 28 : 42);
  const takeawayGap = isWide ? 68 : 84;
  const takeawayFont = isWide ? 15 : 16;
  const takeawayMaxChars = charsForWidth(leftW - 76, takeawayFont, true);
  const takeaways = spec.takeaways.filter(Boolean).slice(0, 3);

  const takeawaysSvg = takeaways
    .map((item, idx) => {
      const ty = takeawaysY + idx * takeawayGap;
      const boxH = isWide ? 56 : 68;
      const lines = wrapText(item, takeawayMaxChars, 2);
      const textY = lines.length > 1 ? ty + 25 : ty + Math.round(boxH / 2) + 6;
      return `
        <g>
          <rect x="${padX + 5}" y="${ty + 5}" width="${leftW}" height="${boxH}" rx="10" fill="${BLACK}" />
          <rect x="${padX}" y="${ty}" width="${leftW}" height="${boxH}" rx="10" fill="${WHITE}" stroke="${BLACK}" stroke-width="2.5" />
          <rect x="${padX + 14}" y="${ty + Math.round((boxH - 28) / 2)}" width="32" height="28" rx="5" fill="${ORANGE}" />
          <text x="${padX + 30}" y="${ty + Math.round(boxH / 2) + 5}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="13" fill="${WHITE}">0${idx + 1}</text>
          ${lines
            .map(
              (l, li) =>
                `<text x="${padX + 58}" y="${textY + li * 21}" font-family="DejaVu Sans" font-weight="700" font-size="${takeawayFont}" fill="${BLACK}">${escapeXml(l)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  const rightCardY = padY + 90;
  const rightCardH = H - rightCardY - 120;
  const motifH = showStat ? Math.max(150, rightCardH - 165) : rightCardH - 24;
  const media = renderMediaSlot(
    spec,
    'wbMediaClip',
    rightX + 12,
    rightCardY + 12,
    rightW - 24,
    motifH,
    BLACK,
    ORANGE,
    '#D4D4D4'
  );

  const statText = cleanText(spec.statValue, 12);
  const statFont = statText.length > 6 ? 34 : statText.length > 4 ? 42 : 52;
  const statLabelLines = wrapText(spec.statLabel, charsForWidth(rightW - 48, 16, true), 2);
  const kickerText = cleanText(spec.kicker || 'DREAMCLERK BLUEPRINT', 28).toUpperCase();
  const kickerW = Math.min(350, Math.max(180, kickerText.length * 11 + 42));
  const ctaText = cleanText(spec.ctaText || 'READ BLOG →', 18).toUpperCase();

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${media.defs}</defs>
  <rect width="${W}" height="${H}" fill="${WHITE}" />
  ${gridLines.join('')}
  <rect x="20" y="20" width="${W - 40}" height="${H - 40}" rx="14" fill="none" stroke="${BLACK}" stroke-width="3" />
  <rect x="${padX}" y="${padY + 6}" width="${kickerW}" height="38" rx="6" fill="${BLACK}" />
  <rect x="${padX + 12}" y="${padY + 19}" width="12" height="12" rx="2" fill="${ORANGE}" />
  <text x="${padX + 34}" y="${padY + 31}" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${WHITE}" letter-spacing="1.4">${escapeXml(kickerText)}</text>
  ${renderDreamclerkOrbitalLogo(W - padX, padY, 'light', spec, 'right')}
  ${headlineSvg}
  ${takeawaysSvg}
  <rect x="${rightX + 6}" y="${rightCardY + 6}" width="${rightW}" height="${rightCardH}" rx="14" fill="${ORANGE}" />
  <rect x="${rightX}" y="${rightCardY}" width="${rightW}" height="${rightCardH}" rx="14" fill="${LIGHT_SURFACE}" stroke="${BLACK}" stroke-width="2.5" />
  ${media.content}
  ${
    showStat
      ? `
    <line x1="${rightX + 22}" y1="${rightCardY + motifH + 16}" x2="${rightX + rightW - 22}" y2="${rightCardY + motifH + 16}" stroke="${BLACK}" stroke-width="2" />
    <text x="${rightX + 24}" y="${rightCardY + motifH + 74}" font-family="DejaVu Sans" font-weight="700" font-size="${statFont}" fill="${ORANGE}" letter-spacing="-1">${escapeXml(statText)}</text>
    ${statLabelLines
      .map(
        (line, li) =>
          `<text x="${rightX + 24}" y="${rightCardY + motifH + 104 + li * 22}" font-family="DejaVu Sans" font-weight="700" font-size="16" fill="${BLACK}">${escapeXml(line)}</text>`
      )
      .join('')}
  `
      : ''
  }
  <rect x="20" y="${H - 90}" width="${W - 40}" height="70" fill="${BLACK}" />
  <rect x="20" y="${H - 90}" width="12" height="70" fill="${ORANGE}" />
  <text x="${padX}" y="${H - 49}" font-family="JetBrains Mono" font-weight="700" font-size="16" fill="${WHITE}">${escapeXml(cleanText(spec.footerUrl, 56))}</text>
  <rect x="${W - padX - 172}" y="${H - 72}" width="172" height="36" rx="6" fill="${ORANGE}" />
  <text x="${W - padX - 86}" y="${H - 49}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="13" fill="${WHITE}">${escapeXml(ctaText)}</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 4: ORANGE SPLIT MAGAZINE (bw-orange-photo)
// 50/50 vertical split: Vibrant Dreamclerk Orange left cover + Carbon Black right panel
// ============================================================================
function buildOrangeSplitSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const showStat = spec.showStat !== false;
  const splitX = Math.round(W * 0.54);
  const pad = isWide ? 46 : 54;
  const leftInnerW = splitX - pad * 2;

  const leftHeadlineFont = isWide ? 42 : isSquare ? 46 : 46;
  const leftLeading = Math.round(leftHeadlineFont * 1.18);
  const headlineLines = wrapText(spec.headline, charsForWidth(leftInnerW, leftHeadlineFont, true), 4);
  const headlineY = pad + 162;

  const headlineSvg = headlineLines
    .map((line, i) => {
      const y = headlineY + i * leftLeading;
      return `<text x="${pad}" y="${y}" font-family="DejaVu Sans" font-weight="700" font-size="${leftHeadlineFont}" fill="${WHITE}" letter-spacing="-0.8">${renderHeadlineLineWithAccent(
        line,
        spec.accentPhrase,
        WHITE,
        BLACK
      )}</text>`;
    })
    .join('');

  const rightX = splitX + 44;
  const rightW = W - rightX - 44;
  const motifH = showStat ? (isWide ? 170 : 215) : isWide ? 270 : 340;
  const media = renderMediaSlot(
    spec,
    'osMediaClip',
    rightX + 10,
    pad + 10,
    rightW - 20,
    motifH - 20,
    WHITE,
    ORANGE,
    '#2B2B2B'
  );

  const takeawaysStartY = showStat ? pad + motifH + 148 : pad + motifH + 54;
  const takeawayGap = isWide ? 62 : 76;
  const takeawayFont = isWide ? 16 : 17;
  const takeawayMaxChars = charsForWidth(rightW - 38, takeawayFont, false);
  const takeaways = spec.takeaways.filter(Boolean).slice(0, 3);
  const takeawaysSvg = takeaways
    .map((item, idx) => {
      const y = takeawaysStartY + idx * takeawayGap;
      const lines = wrapText(item, takeawayMaxChars, 2);
      return `
        <g>
          <text x="${rightX}" y="${y}" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${ORANGE}">0${idx + 1}</text>
          ${lines
            .map(
              (l, li) =>
                `<text x="${rightX + 34}" y="${y + li * 21}" font-family="DejaVu Sans" font-weight="400" font-size="${takeawayFont}" fill="${WHITE}">${escapeXml(l)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  const kickerText = cleanText(spec.kicker || 'DREAMCLERK BRIEF', 26).toUpperCase();
  const statText = cleanText(spec.statValue, 12);
  const statFont = statText.length > 6 ? 38 : statText.length > 4 ? 46 : 56;
  const statLabelLines = wrapText(spec.statLabel, charsForWidth(rightW, 17, true), 2);
  const footerMaxChars = charsForWidth(leftInnerW - 36, 15, true);

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${media.defs}</defs>
  <rect x="0" y="0" width="${splitX}" height="${H}" fill="${ORANGE}" />
  <rect x="${splitX}" y="0" width="${W - splitX}" height="${H}" fill="${BLACK}" />
  <rect x="${splitX - 3}" y="0" width="6" height="${H}" fill="${WHITE}" />
  ${renderDreamclerkOrbitalLogo(pad, pad, 'orange', spec, 'left')}
  <rect x="${pad}" y="${pad + 76}" width="${Math.min(leftInnerW, kickerText.length * 11 + 32)}" height="34" rx="5" fill="${BLACK}" />
  <text x="${pad + 16}" y="${pad + 98}" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${WHITE}" letter-spacing="1.4">${escapeXml(kickerText)}</text>
  ${headlineSvg}
  <rect x="${pad}" y="${H - pad - 54}" width="${leftInnerW}" height="52" rx="10" fill="${BLACK}" />
  <text x="${pad + 18}" y="${H - pad - 22}" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${WHITE}">${escapeXml(cleanText(spec.footerUrl, footerMaxChars))}</text>
  <rect x="${rightX}" y="${pad}" width="${rightW}" height="${motifH}" rx="14" fill="${DARK_SURFACE}" stroke="${DARK_BORDER}" stroke-width="2" />
  ${media.content}
  ${
    showStat
      ? `
    <text x="${rightX}" y="${pad + motifH + 66}" font-family="DejaVu Sans" font-weight="700" font-size="${statFont}" fill="${ORANGE}" letter-spacing="-1">${escapeXml(statText)}</text>
    ${statLabelLines
      .map(
        (line, li) =>
          `<text x="${rightX}" y="${pad + motifH + 96 + li * 22}" font-family="DejaVu Sans" font-weight="700" font-size="17" fill="${WHITE}">${escapeXml(line)}</text>`
      )
      .join('')}
  `
      : ''
  }
  <line x1="${rightX}" y1="${takeawaysStartY - 26}" x2="${W - 44}" y2="${takeawaysStartY - 26}" stroke="${DARK_BORDER}" stroke-width="1.5" />
  ${takeawaysSvg}
</svg>`.trim();
}

// ============================================================================
// DESIGN 5: BOLD FOUNDER STATEMENT CARD (bold-quote)
// Ultra-minimal viral LinkedIn typography poster: giant orange quote mark, massive display type
// ============================================================================
function buildBoldQuoteSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const padX = isWide ? 84 : 80;
  const padY = isWide ? 52 : 68;

  const hasAttach = isSafeImageDataUrl(spec.attachmentImageDataUrl);
  const headlineAvailW = hasAttach ? Math.round((W - padX * 2) * 0.62) : W - padX * 2 - 40;
  const headlineFont = hasAttach ? (isWide ? 46 : 52) : isWide ? 56 : isSquare ? 64 : 62;
  const headlineLeading = Math.round(headlineFont * 1.18);
  const headlineLines = wrapText(
    spec.headline,
    charsForWidth(headlineAvailW, headlineFont, true),
    4
  );

  const headlineStartY = padY + (isWide ? 175 : 225);
  const headlineSvg = headlineLines
    .map((line, i) => {
      const y = headlineStartY + i * headlineLeading;
      return `<text x="${padX}" y="${y}" font-family="DejaVu Sans" font-weight="700" font-size="${headlineFont}" fill="${WHITE}" letter-spacing="-1.2">${renderHeadlineLineWithAccent(
        line,
        spec.accentPhrase,
        WHITE,
        ORANGE
      )}</text>`;
    })
    .join('');

  const subTakeaway = cleanText(spec.takeaways[0] || spec.statLabel || '', 92);
  const subY = headlineStartY + headlineLines.length * headlineLeading + (isWide ? 36 : 52);
  const subLines = wrapText(subTakeaway, charsForWidth(headlineAvailW, 22, false), 2);

  let attachDefs = '';
  let attachSvg = '';
  if (hasAttach) {
    const aw = W - padX * 2 - headlineAvailW - 36;
    const ah = H - padY * 2 - 190;
    const ax = padX + headlineAvailW + 36;
    const ay = padY + 94;
    const slot = renderMediaSlot(spec, 'bqMedia', ax, ay, aw, ah, WHITE, ORANGE, DARK_BORDER);
    attachDefs = slot.defs;
    attachSvg = slot.content;
  }

  const kickerText = cleanText(spec.kicker || 'DREAMCLERK TAKE', 28).toUpperCase();

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${attachDefs}</defs>
  <rect width="${W}" height="${H}" fill="${BLACK}" />
  <!-- Crisp Architectural Corner Brackets -->
  <path d="M 32 72 L 32 32 L 72 32" fill="none" stroke="${ORANGE}" stroke-width="5" stroke-linecap="square" />
  <path d="M ${W - 72} 32 L ${W - 32} 32 L ${W - 32} 72" fill="none" stroke="${ORANGE}" stroke-width="5" stroke-linecap="square" />
  <path d="M 32 ${H - 72} L 32 ${H - 32} L 72 ${H - 32}" fill="none" stroke="${ORANGE}" stroke-width="5" stroke-linecap="square" />
  <path d="M ${W - 72} ${H - 32} L ${W - 32} ${H - 32} L ${W - 32} ${H - 72}" fill="none" stroke="${ORANGE}" stroke-width="5" stroke-linecap="square" />

  <!-- Top Kicker + Stat Pill -->
  <text x="${padX}" y="${padY + 24}" font-family="JetBrains Mono" font-weight="700" font-size="16" fill="${ORANGE}" letter-spacing="2.4">● ${escapeXml(kickerText)}</text>
  ${
    spec.showStat !== false
      ? `
    <rect x="${W - padX - 200}" y="${padY - 2}" width="200" height="40" rx="8" fill="${DARK_SURFACE}" stroke="${ORANGE}" stroke-width="1.5" />
    <text x="${W - padX - 100}" y="${padY + 24}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="16" fill="${WHITE}">${escapeXml(cleanText(spec.statValue, 10))} · ${escapeXml(cleanText(spec.statLabel, 14))}</text>
  `
      : ''
  }

  <!-- Giant Orange Opening Quotation Mark -->
  <text x="${padX - 8}" y="${headlineStartY - headlineFont - 12}" font-family="DejaVu Sans" font-weight="700" font-size="120" fill="${ORANGE}">“</text>

  <!-- Massive Display Statement -->
  ${headlineSvg}

  <!-- Divider + Punchy Supporting Insight -->
  <rect x="${padX}" y="${subY - 26}" width="84" height="5" rx="2" fill="${ORANGE}" />
  ${subLines
    .map(
      (l, li) =>
        `<text x="${padX}" y="${subY + 12 + li * 30}" font-family="DejaVu Sans" font-weight="400" font-size="22" fill="${MUTED_DARK}">${escapeXml(l)}</text>`
    )
    .join('')}

  ${attachSvg}

  <!-- Bottom Brand Footer -->
  <line x1="${padX}" y1="${H - padY - 76}" x2="${W - padX}" y2="${H - padY - 76}" stroke="${DARK_BORDER}" stroke-width="1.5" />
  ${renderDreamclerkOrbitalLogo(padX, H - padY - 56, 'dark', spec, 'left')}
  <rect x="${W - padX - 330}" y="${H - padY - 48}" width="330" height="40" rx="8" fill="${ORANGE}" />
  <text x="${W - padX - 165}" y="${H - padY - 23}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${BLACK}">${escapeXml(cleanText(spec.footerUrl, 34))}</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 6: BENTO DECK (bento-grid)
// Modern 4-tile asymmetric Bento layout (White Hero Tile + Solid Orange Stat Tile + Dark Checklist + Visual Tile)
// ============================================================================
function buildBentoGridSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const pad = isWide ? 36 : 44;
  const gap = 22;

  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const topH = Math.round(innerH * (isWide ? 0.50 : 0.48));
  const botH = innerH - topH - gap;

  const t1W = Math.round(innerW * 0.66);
  const t2W = innerW - t1W - gap;
  const t3W = Math.round(innerW * 0.56);
  const t4W = innerW - t3W - gap;

  const t1X = pad;
  const t1Y = pad;
  const t2X = pad + t1W + gap;
  const t2Y = pad;
  const t3X = pad;
  const t3Y = pad + topH + gap;
  const t4X = pad + t3W + gap;
  const t4Y = pad + topH + gap;

  // Tile 1: White Hero Card (Orbital Logo + Kicker + Jet-Black Headline)
  const hFont = isWide ? 38 : 44;
  const hLeading = Math.round(hFont * 1.16);
  const hLines = wrapText(spec.headline, charsForWidth(t1W - 64, hFont, true), 3);
  const hY = t1Y + 144;
  const hSvg = hLines
    .map(
      (line, i) =>
        `<text x="${t1X + 32}" y="${hY + i * hLeading}" font-family="DejaVu Sans" font-weight="700" font-size="${hFont}" fill="${BLACK}" letter-spacing="-0.8">${renderHeadlineLineWithAccent(
          line,
          spec.accentPhrase,
          BLACK,
          ORANGE
        )}</text>`
    )
    .join('');

  // Tile 2: Vibrant Solid Orange Stat Card
  const statText = cleanText(spec.statValue || '3X', 10);
  const statFont = statText.length > 5 ? 52 : isWide ? 72 : 84;
  const statLabelLines = wrapText(spec.statLabel, charsForWidth(t2W - 56, 18, true), 2);
  const kickerText = cleanText(spec.kicker || 'DREAMCLERK', 22).toUpperCase();

  // Tile 3: Dark 3-Point Checklist Card
  const takeaways = spec.takeaways.filter(Boolean).slice(0, 3);
  const listFont = isWide ? 16 : 18;
  const listGap = Math.floor((botH - 86) / 3);
  const listChars = charsForWidth(t3W - 108, listFont, false);
  const listSvg = takeaways
    .map((t, idx) => {
      const y = t3Y + 76 + idx * listGap;
      const lines = wrapText(t, listChars, 2);
      return `
        <g>
          <rect x="${t3X + 28}" y="${y - 18}" width="32" height="26" rx="6" fill="${ORANGE}" />
          <text x="${t3X + 44}" y="${y}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="13" fill="${BLACK}">0${idx + 1}</text>
          ${lines
            .map(
              (l, li) =>
                `<text x="${t3X + 74}" y="${y + li * 22}" font-family="DejaVu Sans" font-weight="400" font-size="${listFont}" fill="${WHITE}">${escapeXml(l)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  // Tile 4: Media / Vector Motif + Footer CTA
  const mediaH = botH - 86;
  const media = renderMediaSlot(
    spec,
    'bentoMedia',
    t4X + 16,
    t4Y + 16,
    t4W - 32,
    mediaH,
    WHITE,
    ORANGE,
    '#2B2B2B'
  );

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${media.defs}</defs>
  <rect width="${W}" height="${H}" fill="${BLACK}" />

  <!-- TILE 1 (Top-Left): Pure White Editorial Hero -->
  <rect x="${t1X}" y="${t1Y}" width="${t1W}" height="${topH}" rx="22" fill="${WHITE}" />
  ${renderDreamclerkOrbitalLogo(t1X + 28, t1Y + 24, 'light', spec, 'left', 0.92)}
  <rect x="${t1X + t1W - 220}" y="${t1Y + 30}" width="192" height="34" rx="6" fill="${BLACK}" />
  <text x="${t1X + t1W - 124}" y="${t1Y + 52}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="12" fill="${ORANGE}" letter-spacing="1.2">${escapeXml(kickerText)}</text>
  ${hSvg}

  <!-- TILE 2 (Top-Right): Vibrant Dreamclerk Orange Metric Tile -->
  <rect x="${t2X}" y="${t2Y}" width="${t2W}" height="${topH}" rx="22" fill="${ORANGE}" />
  <circle cx="${t2X + t2W - 36}" cy="${t2Y + 36}" r="12" fill="${BLACK}" />
  <circle cx="${t2X + t2W - 64}" cy="${t2Y + 36}" r="8" fill="${WHITE}" />
  <text x="${t2X + 28}" y="${t2Y + Math.round(topH * 0.56)}" font-family="DejaVu Sans" font-weight="700" font-size="${statFont}" fill="${BLACK}" letter-spacing="-2">${escapeXml(statText)}</text>
  ${statLabelLines
    .map(
      (line, li) =>
        `<text x="${t2X + 28}" y="${t2Y + Math.round(topH * 0.56) + 38 + li * 24}" font-family="DejaVu Sans" font-weight="700" font-size="18" fill="${WHITE}">${escapeXml(line)}</text>`
    )
    .join('')}

  <!-- TILE 3 (Bottom-Left): Carbon Checklist Tile -->
  <rect x="${t3X}" y="${t3Y}" width="${t3W}" height="${botH}" rx="22" fill="${DARK_SURFACE}" stroke="${DARK_BORDER}" stroke-width="2" />
  <text x="${t3X + 28}" y="${t3Y + 38}" font-family="JetBrains Mono" font-weight="700" font-size="13" fill="${MUTED_DARK}" letter-spacing="1.6">KEY TAKEAWAYS</text>
  ${listSvg}

  <!-- TILE 4 (Bottom-Right): Visual Attachment / Graphic + Blog Link Tile -->
  <rect x="${t4X}" y="${t4Y}" width="${t4W}" height="${botH}" rx="22" fill="${DARK_SURFACE}" stroke="${ORANGE}" stroke-width="2" />
  ${media.content}
  <rect x="${t4X + 16}" y="${t4Y + botH - 54}" width="${t4W - 32}" height="38" rx="9" fill="${WHITE}" />
  <text x="${t4X + Math.round(t4W / 2)}" y="${t4Y + botH - 30}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="13" fill="${BLACK}">${escapeXml(cleanText(spec.footerUrl, 34))}</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 7: 3-STEP HORIZONTAL PLAYBOOK (step-playbook)
// Bold black full-width top banner + 3 alternating White / Black / Orange step cards below
// ============================================================================
function buildStepPlaybookSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const padX = 56;
  const headerH = isWide ? 280 : isSquare ? 370 : 330;

  const hFont = isWide ? 42 : isSquare ? 50 : 48;
  const hLeading = Math.round(hFont * 1.16);
  const hLines = wrapText(spec.headline, charsForWidth(W - padX * 2, hFont, true), 2);
  const hY = isWide ? 160 : 186;
  const hSvg = hLines
    .map(
      (line, i) =>
        `<text x="${padX}" y="${hY + i * hLeading}" font-family="DejaVu Sans" font-weight="700" font-size="${hFont}" fill="${WHITE}" letter-spacing="-0.8">${renderHeadlineLineWithAccent(
          line,
          spec.accentPhrase,
          WHITE,
          ORANGE
        )}</text>`
    )
    .join('');

  // 3 Side-by-Side Vertical Step Cards (Card 1: White, Card 2: Black, Card 3: Orange!)
  const gap = 24;
  const cardsY = headerH + 34;
  const cardsH = H - cardsY - 86;
  const colW = Math.floor((W - padX * 2 - gap * 2) / 3);
  const takeaways = [
    spec.takeaways[0] || 'Build real proof every single week',
    spec.takeaways[1] || 'Publish measurable project evidence',
    spec.takeaways[2] || 'Convert verified logs into interviews',
  ];

  const cardThemes = [
    { bg: WHITE, border: BLACK, numBg: ORANGE, numFg: WHITE, labelFg: MUTED_LIGHT, textFg: BLACK },
    { bg: BLACK, border: BLACK, numBg: WHITE, numFg: BLACK, labelFg: ORANGE, textFg: WHITE },
    { bg: ORANGE, border: BLACK, numBg: BLACK, numFg: WHITE, labelFg: BLACK, textFg: WHITE },
  ];

  const hasAttach = isSafeImageDataUrl(spec.attachmentImageDataUrl);
  let mediaDefs = '';

  const stepCardsSvg = takeaways
    .map((item, idx) => {
      const cx = padX + idx * (colW + gap);
      const t = cardThemes[idx];
      const textFont = isWide ? 18 : 21;
      const lines = wrapText(item, charsForWidth(colW - 48, textFont, true), 4);
      const showThumbInCard3 = idx === 2 && hasAttach;
      let thumbMarkup = '';
      if (showThumbInCard3) {
        const slot = renderMediaSlot(
          spec,
          'spAttachClip',
          cx + 18,
          cardsY + cardsH - 148,
          colW - 36,
          130,
          WHITE,
          BLACK,
          DARK_BORDER
        );
        mediaDefs = slot.defs;
        thumbMarkup = slot.content;
      }

      return `
        <g>
          <rect x="${cx + 5}" y="${cardsY + 5}" width="${colW}" height="${cardsH}" rx="16" fill="${BLACK}" />
          <rect x="${cx}" y="${cardsY}" width="${colW}" height="${cardsH}" rx="16" fill="${t.bg}" stroke="${t.border}" stroke-width="2.5" />
          <rect x="${cx + 22}" y="${cardsY + 24}" width="58" height="44" rx="10" fill="${t.numBg}" />
          <text x="${cx + 51}" y="${cardsY + 54}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="22" fill="${t.numFg}">0${idx + 1}</text>
          <text x="${cx + 94}" y="${cardsY + 52}" font-family="JetBrains Mono" font-weight="700" font-size="13" fill="${t.labelFg}" letter-spacing="1.4">STEP ${idx + 1}</text>
          <line x1="${cx + 22}" y1="${cardsY + 86}" x2="${cx + colW - 22}" y2="${cardsY + 86}" stroke="${idx === 1 ? DARK_BORDER : BLACK}" stroke-opacity="0.25" stroke-width="1.5" />
          ${lines
            .map(
              (l, li) =>
                `<text x="${cx + 22}" y="${cardsY + 124 + li * 30}" font-family="DejaVu Sans" font-weight="700" font-size="${textFont}" fill="${t.textFg}">${escapeXml(l)}</text>`
            )
            .join('')}
          ${thumbMarkup}
        </g>
      `;
    })
    .join('');

  const kickerText = cleanText(spec.kicker || '3-STEP PLAYBOOK', 28).toUpperCase();

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${mediaDefs}</defs>
  <rect width="${W}" height="${H}" fill="${WHITE}" />

  <!-- Top Full-Width Carbon Black Banner -->
  <rect x="0" y="0" width="${W}" height="${headerH}" fill="${BLACK}" />
  <rect x="0" y="${headerH - 8}" width="${W}" height="8" fill="${ORANGE}" />
  ${renderDreamclerkOrbitalLogo(padX, 38, 'dark', spec, 'left')}
  <rect x="${W - padX - 240}" y="46" width="240" height="36" rx="6" fill="${ORANGE}" />
  <text x="${W - padX - 120}" y="70" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${BLACK}" letter-spacing="1.4">${escapeXml(kickerText)}</text>
  ${hSvg}

  <!-- 3 Alternating Step Columns -->
  ${stepCardsSvg}

  <!-- Clean White Bottom Bar -->
  <line x1="${padX}" y1="${H - 58}" x2="${W - padX}" y2="${H - 58}" stroke="${BLACK}" stroke-width="2" />
  <text x="${padX}" y="${H - 25}" font-family="JetBrains Mono" font-weight="700" font-size="16" fill="${BLACK}">${escapeXml(cleanText(spec.footerUrl, 58))}</text>
  <text x="${W - padX}" y="${H - 25}" text-anchor="end" font-family="DejaVu Sans" font-weight="700" font-size="15" fill="${ORANGE}">${escapeXml(cleanText(spec.ctaText || 'READ FULL GUIDE', 22).toUpperCase())} →</text>
</svg>`.trim();
}

// ============================================================================
// DESIGN 8: EDITORIAL NEWSPAPER FRONT PAGE (newspaper-brief)
// High-contrast magazine/newspaper masthead with double rules, centered Orbital Logo & 2-col layout
// ============================================================================
function buildNewspaperBriefSvg(spec: BrandPosterSpec, aspectRatio: BrandAspectRatio): string {
  const { width: W, height: H } = getDimensions(aspectRatio);
  const isWide = aspectRatio === '16:9';
  const isSquare = aspectRatio === '1:1';
  const padX = 58;
  const topY = isWide ? 34 : 44;

  const kickerText = cleanText(spec.kicker || 'CAREER EDITION', 24).toUpperCase();
  const mastBottomY = topY + 72;

  // Giant full-width editorial headline
  const hFont = isWide ? 46 : isSquare ? 52 : 52;
  const hLeading = Math.round(hFont * 1.14);
  const hLines = wrapText(spec.headline, charsForWidth(W - padX * 2, hFont, true), 2);
  const hY = mastBottomY + (isWide ? 64 : 74);
  const hSvg = hLines
    .map(
      (line, i) =>
        `<text x="${padX}" y="${hY + i * hLeading}" font-family="DejaVu Sans" font-weight="700" font-size="${hFont}" fill="${BLACK}" letter-spacing="-1.2">${renderHeadlineLineWithAccent(
          line,
          spec.accentPhrase,
          BLACK,
          ORANGE
        )}</text>`
    )
    .join('');

  const bodyTopY = hY + hLines.length * hLeading + 14;
  const bodyH = H - bodyTopY - 82;
  const leftColW = Math.round((W - padX * 2 - 40) * 0.48);
  const rightColX = padX + leftColW + 40;
  const rightColW = W - rightColX - padX;

  // Left column: Media/Graphic + Orange Stat Box
  const showStat = spec.showStat !== false;
  const statStripH = showStat ? 96 : 0;
  const mediaH = bodyH - statStripH - (showStat ? 16 : 0);
  const media = renderMediaSlot(
    spec,
    'npMediaClip',
    padX,
    bodyTopY + 18,
    leftColW,
    Math.max(120, mediaH - 18),
    BLACK,
    ORANGE,
    '#D8D8D8'
  );

  // Right column: Crisp newspaper briefs separated by black editorial rules
  const takeaways = spec.takeaways.filter(Boolean).slice(0, 3);
  const itemGap = Math.floor((bodyH - 28) / Math.max(1, takeaways.length));
  const itemFont = isWide ? 17 : 19;
  const itemChars = charsForWidth(rightColW - 44, itemFont, false);
  const briefsSvg = takeaways
    .map((item, idx) => {
      const iy = bodyTopY + 34 + idx * itemGap;
      const lines = wrapText(item, itemChars, 3);
      return `
        <g>
          ${idx > 0 ? `<line x1="${rightColX}" y1="${iy - 22}" x2="${W - padX}" y2="${iy - 22}" stroke="${BLACK}" stroke-opacity="0.2" stroke-width="1.5" />` : ''}
          <text x="${rightColX}" y="${iy + 8}" font-family="JetBrains Mono" font-weight="700" font-size="18" fill="${ORANGE}">0${idx + 1}.</text>
          ${lines
            .map(
              (l, li) =>
                `<text x="${rightColX + 42}" y="${iy + 8 + li * 26}" font-family="DejaVu Sans" font-weight="700" font-size="${itemFont}" fill="${BLACK}">${escapeXml(l)}</text>`
            )
            .join('')}
        </g>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${renderOrbitalLogoDefs()}${media.defs}</defs>
  <rect width="${W}" height="${H}" fill="${WHITE}" />

  <!-- Newspaper Double-Rule Masthead -->
  <line x1="${padX}" y1="${topY}" x2="${W - padX}" y2="${topY}" stroke="${BLACK}" stroke-width="4" />
  <text x="${padX}" y="${topY + 42}" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${BLACK}" letter-spacing="1.6">${escapeXml(kickerText)}</text>
  ${renderDreamclerkOrbitalLogo(Math.round(W / 2), topY + 10, 'light', spec, 'center', 0.96)}
  <text x="${W - padX}" y="${topY + 42}" text-anchor="end" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${ORANGE}" letter-spacing="1.6">DREAMCLERK BRIEF</text>
  <line x1="${padX}" y1="${mastBottomY}" x2="${W - padX}" y2="${mastBottomY}" stroke="${BLACK}" stroke-width="2" />
  <line x1="${padX}" y1="${mastBottomY + 5}" x2="${W - padX}" y2="${mastBottomY + 5}" stroke="${BLACK}" stroke-width="1" />

  <!-- Giant Editorial Front-Page Headline -->
  ${hSvg}
  <line x1="${padX}" y1="${bodyTopY}" x2="${W - padX}" y2="${bodyTopY}" stroke="${BLACK}" stroke-width="2.5" />

  <!-- Vertical Column Divider -->
  <line x1="${padX + leftColW + 20}" y1="${bodyTopY + 14}" x2="${padX + leftColW + 20}" y2="${H - 82}" stroke="${BLACK}" stroke-width="1.5" />

  <!-- Left Column: Visual + Solid Orange Stat Box -->
  <rect x="${padX}" y="${bodyTopY + 18}" width="${leftColW}" height="${Math.max(120, mediaH - 18)}" rx="10" fill="${LIGHT_SURFACE}" stroke="${BLACK}" stroke-width="2" />
  ${media.content}
  ${
    showStat
      ? `
    <rect x="${padX}" y="${bodyTopY + mediaH + 14}" width="${leftColW}" height="${statStripH - 12}" rx="10" fill="${ORANGE}" />
    <text x="${padX + 20}" y="${bodyTopY + mediaH + 66}" font-family="DejaVu Sans" font-weight="700" font-size="44" fill="${BLACK}" letter-spacing="-1">${escapeXml(cleanText(spec.statValue, 10))}</text>
    <text x="${padX + 160}" y="${bodyTopY + mediaH + 62}" font-family="DejaVu Sans" font-weight="700" font-size="17" fill="${WHITE}">${escapeXml(cleanText(spec.statLabel, 30))}</text>
  `
      : ''
  }

  <!-- Right Column: Editorial Key Points -->
  ${briefsSvg}

  <!-- Bottom Masthead Footer -->
  <rect x="${padX}" y="${H - 64}" width="${W - padX * 2}" height="44" rx="6" fill="${BLACK}" />
  <text x="${padX + 18}" y="${H - 36}" font-family="JetBrains Mono" font-weight="700" font-size="15" fill="${WHITE}">${escapeXml(cleanText(spec.footerUrl, 56))}</text>
  <text x="${W - padX - 18}" y="${H - 36}" text-anchor="end" font-family="JetBrains Mono" font-weight="700" font-size="14" fill="${ORANGE}">${escapeXml(cleanText(spec.ctaText || 'READ FULL ARTICLE', 22).toUpperCase())} →</text>
</svg>`.trim();
}

export function buildDreamclerkPostHtmlDocument(params: {
  spec: BrandPosterSpec;
  imageStyle: BrandImageStyle;
  aspectRatio: BrandAspectRatio;
  svg: string;
}): string {
  const { spec, aspectRatio, svg } = params;
  const { width, height } = getDimensions(aspectRatio);
  const safeTitle = escapeXml(cleanText(spec.headline || 'Dreamclerk LinkedIn Post', 90));
  const safeUrl = escapeXml(
    spec.footerUrl.startsWith('http')
      ? spec.footerUrl
      : `https://www.${spec.footerUrl.replace(/^www\./i, '')}`
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — Dreamclerk</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0a0a0a;
      color: #ffffff;
      font-family: Inter, 'DejaVu Sans', system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      gap: 16px;
    }
    .dc-post-frame {
      width: 100%;
      max-width: ${width}px;
      aspect-ratio: ${width} / ${height};
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid rgba(252, 93, 21, 0.35);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
      background: #0a0a0a;
    }
    .dc-post-frame svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .dc-post-link {
      color: #fc5d15;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      text-decoration: none;
    }
    .dc-post-link:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <main class="dc-post-frame">
    ${svg}
  </main>
  <a class="dc-post-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>
</body>
</html>`;
}

export function renderDreamclerkBrandPosterPng(params: {
  spec: BrandPosterSpec;
  imageStyle: BrandImageStyle;
  aspectRatio: BrandAspectRatio;
}): { imageDataUrl: string; width: number; height: number; svg: string; standaloneHtml: string } {
  const { spec, aspectRatio } = params;
  const imageStyle = normalizeBrandImageStyle(params.imageStyle);
  let svg: string;
  switch (imageStyle) {
    case 'dark-spotlight':
      svg = buildDarkSpotlightSvg(spec, aspectRatio);
      break;
    case 'white-blueprint':
      svg = buildWhiteBlueprintSvg(spec, aspectRatio);
      break;
    case 'bw-orange-photo':
      svg = buildOrangeSplitSvg(spec, aspectRatio);
      break;
    case 'bold-quote':
      svg = buildBoldQuoteSvg(spec, aspectRatio);
      break;
    case 'bento-grid':
      svg = buildBentoGridSvg(spec, aspectRatio);
      break;
    case 'step-playbook':
      svg = buildStepPlaybookSvg(spec, aspectRatio);
      break;
    case 'newspaper-brief':
      svg = buildNewspaperBriefSvg(spec, aspectRatio);
      break;
    case 'editorial-poster':
    default:
      svg = buildEditorialPosterSvg(spec, aspectRatio);
      break;
  }

  const { width } = getDimensions(aspectRatio);
  const hiResWidth = Math.round(width * 1.5); // 1800x1350 (4:3), 1620x1620 (1:1), 1920x1080 Full HD (16:9)
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: hiResWidth },
    font: {
      fontFiles: EXISTING_FONT_FILES,
      loadSystemFonts: true,
      defaultFontFamily: 'DejaVu Sans',
    },
  });

  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();
  const base64 = Buffer.from(pngBuffer).toString('base64');
  const standaloneHtml = buildDreamclerkPostHtmlDocument({ spec, imageStyle, aspectRatio, svg });

  return {
    imageDataUrl: `data:image/png;base64,${base64}`,
    width: pngData.width,
    height: pngData.height,
    svg,
    standaloneHtml,
  };
}
