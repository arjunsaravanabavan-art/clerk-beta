import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type SeoSafetyMode = 'structure_locked' | 'copy_and_meta_only' | 'invisible_only';
export type PushDeliveryMode = 'direct_main' | 'pull_request';
export type PatchChangeCategory =
  | 'invisible_seo'
  | 'section_rename_copy'
  | 'design_matched_section'
  | 'blocked';

export interface RepoDesignFingerprint {
  repo: string;
  branch: string;
  scannedAt: string;
  fonts: string[];
  cssVars: string[];
  paletteTokens: string[];
  tailwindColorFamilies: string[];
  sectionContainerClasses: string[];
  headingClasses: string[];
  cardClasses: string[];
  footerLinkClass: string;
  protectedPaths: string[];
  summaryLine: string;
}

export interface BlockedEditRecord {
  path: string;
  description: string;
  ruleCode: string;
  reason: string;
  safeAlternative: string;
}

export interface StagedPatchFile {
  path: string;
  category: PatchChangeCategory;
  description: string;
  originalContent: string;
  proposedContent: string;
  unifiedDiff: string;
  linesAdded: number;
  linesRemoved: number;
  guardrailsPassed: string[];
  selectedByDefault: boolean;
}

export interface StagedPatchBundle {
  patchToken: string;
  createdAt: number;
  expiresAt: number;
  mode: SeoSafetyMode;
  skillLabel: string;
  repo: string;
  branch: string;
  targetUrl: string;
  publishUnpublished: boolean;
  installGithubCron: boolean;
  designFingerprint: RepoDesignFingerprint;
  files: StagedPatchFile[];
  blockedEdits: BlockedEditRecord[];
  alreadyPresent: string[];
  auditPatchNotes: string[];
  skippedUnchanged: string[];
  sourceFindingTitles?: string[];
}

export interface GuardrailValidationResult {
  allowed: boolean;
  category: PatchChangeCategory;
  ruleCode?: string;
  reason?: string;
  safeAlternative?: string;
  guardrailsPassed: string[];
}

export interface LiveSolvedSignals {
  robotsOk?: boolean;
  robotsHasSitemap?: boolean;
  robotsHasContentSignal?: boolean;
  robotsAllowsAiBots?: boolean;
  llmsLiveValid?: boolean;
  hasOrgSchema?: boolean;
  orgSchemaCount?: number;
  hasWebSiteSchema?: boolean;
  hasFaqLive?: boolean;
  sitemapHasInternships?: boolean;
  internNoindexRemoved?: boolean;
  securityHeadersLive?: boolean;
  securityHeadersInRepo?: boolean;
  realHttp404?: boolean;
  ssrOk?: boolean;
  canonicalPresent?: boolean;
  ogTitlePresent?: boolean;
  ogImagePresent?: boolean;
  viewportPresent?: boolean;
  langPresent?: boolean;
  imagesAllHaveAlt?: boolean;
  indexNowKeyVerified?: boolean;
  zeroUnpublishedBlogs?: boolean;
  titlePresent?: boolean;
  metaDescriptionPresent?: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STAGED_PATCH_FILE = path.join(DATA_DIR, '.staged-seo-patches.json');
const SOLVED_FINDINGS_FILE = path.join(DATA_DIR, 'solved-seo-findings.json');
const STAGED_PATCH_TTL_MS = 60 * 60 * 1000; // 60 minutes, persisted across server restarts

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

function readStagedStoreFromDisk(): Record<string, StagedPatchBundle> {
  try {
    if (!fs.existsSync(STAGED_PATCH_FILE)) return {};
    const raw = fs.readFileSync(STAGED_PATCH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StagedPatchBundle>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const valid: Record<string, StagedPatchBundle> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object' && Number(v.expiresAt) > now) {
        valid[k] = v;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function writeStagedStoreToDisk(store: Record<string, StagedPatchBundle>) {
  try {
    ensureDataDir();
    // Keep at most the 15 most recent bundles so file stays compact
    const entries = Object.entries(store)
      .sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0))
      .slice(0, 15);
    fs.writeFileSync(STAGED_PATCH_FILE, JSON.stringify(Object.fromEntries(entries), null, 2), 'utf8');
  } catch {
    // ignore
  }
}

export function normalizeSeoSafetyMode(raw: unknown): SeoSafetyMode {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'invisible_only' || val === 'invisible') return 'invisible_only';
  if (val === 'copy_and_meta_only' || val === 'copy_only') return 'copy_and_meta_only';
  return 'structure_locked';
}

export function normalizePushDeliveryMode(raw: unknown): PushDeliveryMode {
  const val = String(raw || '').trim().toLowerCase();
  return val === 'pull_request' || val === 'pr' ? 'pull_request' : 'direct_main';
}

export function saveStagedPatchBundle(
  bundleInput: Omit<StagedPatchBundle, 'patchToken' | 'createdAt' | 'expiresAt'>
): StagedPatchBundle {
  const store = readStagedStoreFromDisk();
  const now = Date.now();
  const patchToken = crypto.randomBytes(20).toString('hex');
  const bundle: StagedPatchBundle = {
    ...bundleInput,
    patchToken,
    createdAt: now,
    expiresAt: now + STAGED_PATCH_TTL_MS,
  };
  store[patchToken] = bundle;
  writeStagedStoreToDisk(store);
  return bundle;
}

export function getStagedPatchBundle(patchToken: string): StagedPatchBundle | null {
  const key = String(patchToken || '').trim();
  if (!key) return null;
  const store = readStagedStoreFromDisk();
  const found = store[key];
  if (!found || Number(found.expiresAt) <= Date.now()) {
    if (store[key]) {
      delete store[key];
      writeStagedStoreToDisk(store);
    }
    return null;
  }
  return found;
}

export function deleteStagedPatchBundle(patchToken: string): void {
  const key = String(patchToken || '').trim();
  if (!key) return;
  const store = readStagedStoreFromDisk();
  if (store[key]) {
    delete store[key];
    writeStagedStoreToDisk(store);
  }
}

// =========================================================================
// PERSISTENT SOLVED SEO FINDINGS LEDGER & DETERMINISTIC ALREADY-SOLVED FILTER
// =========================================================================
interface SolvedLedgerEntry {
  title: string;
  normalized: string;
  tokens: string[];
  solvedAt: string;
  batchId: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'page', 'site',
  'add', 'fix', 'update', 'improve', 'missing', 'dreamclerk', 'com', 'www', 'https',
  'http', 'into', 'onto', 'over', 'more', 'all', 'are', 'not', 'has', 'have',
]);

export function normalizeFindingSignature(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/[^\s]+/g, ' ')
    .replace(/[^a-z0-9/._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeaningfulTokens(text: string): string[] {
  return Array.from(
    new Set(
      normalizeFindingSignature(text)
        .split(' ')
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  );
}

function normalizeOriginKey(origin: string): string {
  try {
    return new URL(origin.startsWith('http') ? origin : `https://${origin}`).hostname
      .replace(/^www\./i, '')
      .toLowerCase();
  } catch {
    return String(origin || 'dreamclerk.com').toLowerCase().trim();
  }
}

function readSolvedLedger(): Record<string, SolvedLedgerEntry[]> {
  try {
    if (!fs.existsSync(SOLVED_FINDINGS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SOLVED_FINDINGS_FILE, 'utf8')) as Record<
      string,
      SolvedLedgerEntry[]
    >;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSolvedLedger(ledger: Record<string, SolvedLedgerEntry[]>) {
  try {
    ensureDataDir();
    fs.writeFileSync(SOLVED_FINDINGS_FILE, JSON.stringify(ledger, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

export function recordSolvedSeoFindings(origin: string, titles: string[]): void {
  const cleanTitles = titles.map((t) => String(t || '').trim()).filter((t) => t.length >= 4);
  if (cleanTitles.length === 0) return;
  const key = normalizeOriginKey(origin);
  const ledger = readSolvedLedger();
  const existing = Array.isArray(ledger[key]) ? ledger[key] : [];
  const batchId = `batch_${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();

  for (const title of cleanTitles) {
    const normalized = normalizeFindingSignature(title);
    if (!normalized) continue;
    if (existing.some((e) => e.normalized === normalized)) continue;
    existing.push({
      title: title.slice(0, 220),
      normalized,
      tokens: extractMeaningfulTokens(title),
      solvedAt: nowIso,
      batchId,
    });
  }
  ledger[key] = existing.slice(-150);
  writeSolvedLedger(ledger);
}

export function getSolvedSeoFindings(origin: string): SolvedLedgerEntry[] {
  const key = normalizeOriginKey(origin);
  const ledger = readSolvedLedger();
  return Array.isArray(ledger[key]) ? ledger[key] : [];
}

export function popLastSolvedSeoBatch(origin: string): number {
  const key = normalizeOriginKey(origin);
  const ledger = readSolvedLedger();
  const list = Array.isArray(ledger[key]) ? ledger[key] : [];
  if (list.length === 0) return 0;
  const lastBatchId = list[list.length - 1].batchId;
  const remaining = list.filter((item) => item.batchId !== lastBatchId);
  const removed = list.length - remaining.length;
  ledger[key] = remaining;
  writeSolvedLedger(ledger);
  return removed;
}

export function isFindingAlreadySolved(
  findingText: string,
  signals: LiveSolvedSignals,
  solvedEntries: SolvedLedgerEntry[]
): boolean {
  const text = String(findingText || '').toLowerCase();
  if (!text.trim()) return false;

  // 1. Check against persistent user-committed solved ledger (exact match or >=65% token overlap)
  const norm = normalizeFindingSignature(text);
  const tokens = extractMeaningfulTokens(text);
  for (const entry of solvedEntries) {
    if (!entry.normalized) continue;
    if (norm === entry.normalized || (entry.normalized.length >= 16 && norm.includes(entry.normalized))) {
      return true;
    }
    if (entry.tokens.length >= 3 && tokens.length >= 3) {
      const entrySet = new Set(entry.tokens);
      const overlap = tokens.filter((t) => entrySet.has(t)).length;
      const ratio = overlap / Math.min(entry.tokens.length, tokens.length);
      if (ratio >= 0.65 && overlap >= 3) {
        return true;
      }
    }
  }

  // 2. Deterministic live telemetry & repo-verified checks
  const isMissingClaim = /\b(missing|absent|no |lack|lacks|create|add|deploy|implement|configure|enable|set up|setup|without|not found|404|blocked)\b/i.test(
    text
  );

  // /llms.txt already valid Markdown
  if (signals.llmsLiveValid && /\bllms\.txt\b/.test(text) && isMissingClaim && !/expand|enrich|deepen/i.test(text)) {
    return true;
  }

  // robots.txt Sitemap / AI bots / Content-Signal already live
  if (signals.robotsHasSitemap && /\bsitemap\b/.test(text) && /\brobots\.txt\b/.test(text) && isMissingClaim) {
    return true;
  }
  if (signals.robotsHasContentSignal && /\bcontent-signal\b/.test(text) && isMissingClaim) {
    return true;
  }
  if (
    signals.robotsAllowsAiBots &&
    /\b(gptbot|claudebot|perplexitybot|oai-searchbot|ai crawler|ai bot)\b/.test(text) &&
    isMissingClaim
  ) {
    return true;
  }

  // Organization & WebSite JSON-LD already present (keep duplicate-Organization warnings if orgSchemaCount > 1!)
  const isDuplicateWarning = /\b(duplicate|multiple|redundant|two |2 )\b/i.test(text);
  if (
    signals.hasOrgSchema &&
    !isDuplicateWarning &&
    /\b(organization|website)\b/.test(text) &&
    /\b(json-ld|schema|structured data)\b/.test(text) &&
    isMissingClaim
  ) {
    return true;
  }
  if (
    (signals.orgSchemaCount ?? 0) <= 1 &&
    isDuplicateWarning &&
    /\borganization\b/.test(text) &&
    /\b(json-ld|schema)\b/.test(text)
  ) {
    return true;
  }

  // FAQPage already live
  if (signals.hasFaqLive && /\b(\/faq|faqpage)\b/.test(text) && isMissingClaim && !/expand|more faq|reddit/i.test(text)) {
    return true;
  }

  // Programmatic internship pages already indexable & in sitemap
  if (signals.internNoindexRemoved && /\bnoindex\b/.test(text) && /internship|522|532/.test(text)) {
    return true;
  }
  if (
    signals.sitemapHasInternships &&
    /missing from sitemap|add.*internship.*sitemap|607-page sitemap|522.*sitemap|532.*sitemap/.test(text)
  ) {
    return true;
  }

  // Security headers already live OR already committed to public/_headers
  if (
    (signals.securityHeadersLive || signals.securityHeadersInRepo) &&
    /\b(security header|hsts|strict-transport-security|x-content-type-options|x-frame-options|referrer-policy|permissions-policy|_headers)\b/.test(
      text
    ) &&
    isMissingClaim
  ) {
    return true;
  }

  // Real HTTP 404 already returns 404
  if (signals.realHttp404 && /\b(soft 404|catch-all 200|real http 404|custom 404|404 status)\b/.test(text)) {
    return true;
  }

  // SSR content already verified
  if (signals.ssrOk && /\b(spa shell|client-side only|requires javascript|no ssr|enable ssr)\b/.test(text)) {
    return true;
  }

  // Canonical, OG, Viewport, HTML lang, alt text, IndexNow, unpublished drafts
  if (signals.canonicalPresent && /\bcanonical\b/.test(text) && isMissingClaim) return true;
  if (signals.ogTitlePresent && signals.ogImagePresent && /\b(open graph|opengraph|og:title|og:image)\b/.test(text) && isMissingClaim) {
    return true;
  }
  if (signals.viewportPresent && /\bviewport\b/.test(text) && isMissingClaim) return true;
  if (signals.langPresent && /\b(html lang|lang attribute)\b/.test(text) && isMissingClaim) return true;
  if (signals.imagesAllHaveAlt && /\b(alt text|alt attribute|missing alt)\b/.test(text) && isMissingClaim) {
    return true;
  }
  if (signals.indexNowKeyVerified && /\bindexnow\b/.test(text) && /\b(key|403|verify|missing)\b/.test(text)) {
    return true;
  }
  if (signals.zeroUnpublishedBlogs && /\bpublish\b.*\bunpublished\b.*\b(draft|blog)/.test(text)) {
    return true;
  }

  return false;
}

const PROTECTED_PATH_PATTERNS: RegExp[] = [
  /\.(css|scss|sass|less|pcss|postcss)$/i,
  /(^|\/)(tailwind|postcss|vite|tsconfig|wrangler)\..+$/i,
  /(^|\/)package(-lock)?\.json$/i,
  /(^|\/)(Nav|Navbar|Header|SiteHeader|TopBar|Navigation|AppShell|ThemeProvider|DreamclerkMount|App|Layout|RootLayout)\.(tsx|jsx|ts|js)$/i,
  /(^|\/)routeTree\.gen\.ts$/i,
];

export function isProtectedDesignPath(filePath: string): boolean {
  const clean = String(filePath || '').trim().replace(/^\/+/, '');
  return PROTECTED_PATH_PATTERNS.some((rx) => rx.test(clean));
}

/**
 * Detects thin TanStack/React route mount shells (e.g. src/routes/index.tsx, src/routes/$.tsx,
 * src/routes/__root.tsx) that delegate rendering to a mounted app component like DreamclerkMount or <Outlet />.
 * In these files, ONLY invisible <head>/meta/JSON-LD edits are permitted — NEVER visible JSX or `component:` mutations.
 */
export function isRouteMountShellFile(filePath: string, content: string): boolean {
  const clean = String(filePath || '').trim().replace(/^\/+/, '');
  // ALWAYS lock root/homepage/catch-all TanStack route files to invisible head/meta/JSON-LD only!
  if (/^src\/routes\/(__root|\$|index)\.(tsx|jsx)$/i.test(clean)) {
    return true;
  }
  if (/^src\/routes\/.+\.(tsx|jsx)$/i.test(clean)) {
    const sectionCount = (stripJsonLdBlocks(content).match(/<section\b/gi) || []).length;
    if (/DreamclerkMount|createRootRoute|<Outlet\b/i.test(content) || sectionCount < 2) {
      return true;
    }
  }
  return false;
}

export function isPureInvisibleSeoPath(filePath: string): boolean {
  const clean = String(filePath || '').trim().replace(/^\/+/, '').toLowerCase();
  return (
    clean === 'public/robots.txt' ||
    clean === 'public/llms.txt' ||
    clean === 'public/_headers' ||
    clean === 'public/sitemap.xml' ||
    /^public\/[a-z0-9_-]{8,64}\.txt$/.test(clean) ||
    /sitemap.*\.(ts|tsx|xml)$/i.test(clean)
  );
}

const STANDARD_NEUTRAL_COLORS = new Set([
  'black',
  'white',
  'transparent',
  'current',
  'inherit',
  'neutral',
  'stone',
  'zinc',
  'gray',
  'slate',
]);

const KNOWN_TW_COLORS = [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose',
];

export function extractRepoDesignFingerprint(
  repo: string,
  branch: string,
  repoPaths: string[],
  filesMap: Map<string, string>
): RepoDesignFingerprint {
  const fonts = new Set<string>();
  const cssVars = new Set<string>();
  const paletteTokens = new Set<string>();
  const tailwindColorFamilies = new Set<string>();
  const sectionContainerClasses = new Set<string>();
  const headingClasses = new Set<string>();
  const cardClasses = new Set<string>();
  let footerLinkClass = '';

  const protectedPaths = repoPaths.filter((p) => isProtectedDesignPath(p)).slice(0, 20);

  for (const [filePath, src] of filesMap.entries()) {
    if (!src) continue;

    // 1. Fonts from CSS custom props, font-family declarations, Google Fonts links
    for (const m of src.matchAll(/font-family\s*:\s*([^;}{]+);/gi)) {
      const firstFont = m[1].split(',')[0]?.replace(/['"]/g, '').trim();
      if (firstFont && !/^(inherit|initial|var\()/i.test(firstFont) && firstFont.length < 40) {
        fonts.add(firstFont);
      }
    }
    for (const m of src.matchAll(/--font-[a-z0-9_-]+\s*:\s*([^;}{]+);/gi)) {
      const firstFont = m[1].split(',')[0]?.replace(/['"]/g, '').trim();
      if (firstFont && firstFont.length < 40) fonts.add(firstFont);
    }
    for (const m of src.matchAll(/fonts\.googleapis\.com\/css2?\?[^"']*family=([^"'&]+)/gi)) {
      const decoded = decodeURIComponent(m[1]).split(':')[0].replace(/\+/g, ' ').trim();
      if (decoded && decoded.length < 40) fonts.add(decoded);
    }

    // 2. CSS Custom Properties & Hex colors
    for (const m of src.matchAll(/(--[a-z][a-z0-9_-]{1,32})\s*:\s*([^;}{]{2,40});/gi)) {
      const varName = m[1].trim();
      const varVal = m[2].trim();
      if (cssVars.size < 18) cssVars.add(`${varName}: ${varVal}`);
      if (/^#[0-9a-f]{3,8}$/i.test(varVal)) {
        paletteTokens.add(varVal.toLowerCase());
      }
    }
    for (const m of src.matchAll(/#[0-9a-f]{6}\b/gi)) {
      paletteTokens.add(m[0].toLowerCase());
    }

    // 3. Tailwind color families actually used in repo
    for (const m of src.matchAll(
      /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-([a-z]+)-(?:\d{2,3})\b/g
    )) {
      const fam = m[1].toLowerCase();
      if (KNOWN_TW_COLORS.includes(fam)) {
        tailwindColorFamilies.add(fam);
      }
    }

    // 4. Section containers, headings, and card patterns from landing page TSX
    if (/\.(tsx|jsx)$/i.test(filePath)) {
      for (const m of src.matchAll(/<section[^>]*className=["']([^"']{6,160})["']/gi)) {
        if (sectionContainerClasses.size < 6) sectionContainerClasses.add(m[1].trim());
      }
      for (const m of src.matchAll(/<h[123][^>]*className=["']([^"']{6,160})["']/gi)) {
        if (headingClasses.size < 6) headingClasses.add(m[1].trim());
      }
      for (const m of src.matchAll(
        /<(?:div|article)[^>]*className=["']([^"']*(?:border|rounded|bg-)[^"']{6,140})["']/gi
      )) {
        if (cardClasses.size < 5) cardClasses.add(m[1].trim());
      }
      if (/footer/i.test(filePath) && !footerLinkClass) {
        const linkMatch = src.match(/<(?:a|Link)[^>]*className=["']([^"']{3,120})["']/i);
        if (linkMatch?.[1]) {
          footerLinkClass = linkMatch[1].trim();
        }
      }
    }
  }

  // Fallback defaults grounded in Dreamclerk if repo files weren't readable
  if (fonts.size === 0) {
    fonts.add('Geist');
    fonts.add('Instrument Serif');
    fonts.add('JetBrains Mono');
  }
  if (paletteTokens.size === 0) {
    paletteTokens.add('#f4f1ea');
    paletteTokens.add('#0a0a0a');
    paletteTokens.add('#fc5d15');
    paletteTokens.add('#ece8de');
  }

  const fontList = Array.from(fonts).slice(0, 5);
  const paletteList = Array.from(paletteTokens).slice(0, 10);
  const twFamilyList = Array.from(tailwindColorFamilies).slice(0, 8);
  const sectionList = Array.from(sectionContainerClasses).slice(0, 5);
  const headingList = Array.from(headingClasses).slice(0, 5);
  const cardList = Array.from(cardClasses).slice(0, 4);

  const summaryLine = `Fonts: ${fontList.join(', ')} · Palette: ${paletteList.slice(0, 5).join(', ')} · ${protectedPaths.length} design/layout files locked`;

  return {
    repo,
    branch,
    scannedAt: new Date().toISOString(),
    fonts: fontList,
    cssVars: Array.from(cssVars).slice(0, 14),
    paletteTokens: paletteList,
    tailwindColorFamilies: twFamilyList,
    sectionContainerClasses: sectionList,
    headingClasses: headingList,
    cardClasses: cardList,
    footerLinkClass,
    protectedPaths,
    summaryLine,
  };
}

export function formatDesignFingerprintForPrompt(
  fp: RepoDesignFingerprint,
  mode: SeoSafetyMode = 'structure_locked'
): string {
  const modeRule =
    mode === 'invisible_only'
      ? 'MODE = INVISIBLE SEO ONLY: You may ONLY touch <head>, <title>, <meta>, canonical, OpenGraph/Twitter tags, application/ld+json, public/robots.txt, public/llms.txt, public/_headers, and sitemap files. NEVER touch visible JSX body text or sections.'
      : mode === 'copy_and_meta_only'
        ? 'MODE = RENAME & META ONLY (ZERO NEW SECTIONS): You may update invisible SEO metadata and rename existing section titles/headings/copy/alt attributes in place. NEVER add, delete, or reorder any JSX tag or modify any className/style/font/color.'
        : 'MODE = STRUCTURE-LOCKED + RENAME / DESIGN-MATCHED ADDITIVE SECTIONS: You may update invisible SEO metadata, rename existing section headings/copy/alt attributes in place WITHOUT changing existing classNames or layout wrappers, OR append a strictly additive new section that clones the EXACT section/heading/card classes, font stack, and color palette below. NEVER delete, replace, or restructure any existing landing page section, hero, header, nav, grid, or footer.';

  return [
    `LIVE LANDING PAGE DESIGN-SYSTEM FINGERPRINT (${fp.repo}@${fp.branch}):`,
    `- Active Fonts (LOCKED — NEVER introduce other fonts): ${fp.fonts.join(', ')}`,
    `- Active Palette Hex Tokens (LOCKED — NEVER invent new colors): ${fp.paletteTokens.join(', ')}`,
    fp.tailwindColorFamilies.length > 0
      ? `- Existing Tailwind Color Families: ${fp.tailwindColorFamilies.join(', ')}`
      : '- Existing Tailwind Color Families: neutral/stone/orange only',
    fp.cssVars.length > 0 ? `- CSS Custom Properties: ${fp.cssVars.slice(0, 8).join(' | ')}` : '',
    fp.sectionContainerClasses.length > 0
      ? `- Exact Landing Page <section> Container Classes (CLONE THESE if adding a section): ${fp.sectionContainerClasses.slice(0, 3).join(' || ')}`
      : '',
    fp.headingClasses.length > 0
      ? `- Exact Heading Classes (CLONE THESE): ${fp.headingClasses.slice(0, 3).join(' || ')}`
      : '',
    fp.cardClasses.length > 0
      ? `- Exact Card/Surface Classes (CLONE THESE): ${fp.cardClasses.slice(0, 3).join(' || ')}`
      : '',
    fp.footerLinkClass ? `- Exact Footer Link className: "${fp.footerLinkClass}"` : '',
    `- ${modeRule}`,
    '- HARD PROHIBITION: NEVER modify CSS/Tailwind files, NEVER add inline style={{...}}, NEVER change existing element className attributes, NEVER delete or reorganize existing landing page sections.',
  ]
    .filter(Boolean)
    .join('\n');
}

// =========================================================================
// SAFE JSON-LD DEDUPLICATION (cleans duplicate Organization schemas in __root)
// =========================================================================
export function deduplicateOrganizationJsonLd(
  rootSrc: string,
  replacementScriptBlock?: string
): { content: string; removedDuplicates: number; changed: boolean } {
  const scriptRx =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*dangerouslySetInnerHTML=\{\{[\s\S]*?\}\}\s*\/>/gi;
  const matches = [...rootSrc.matchAll(scriptRx)];
  if (matches.length === 0) {
    return { content: rootSrc, removedDuplicates: 0, changed: false };
  }

  const orgMatches = matches.filter((m) =>
    /"@type"\s*:\s*"Organization"|'@type'\s*:\s*'Organization'/i.test(m[0])
  );

  if (orgMatches.length <= 1 && !replacementScriptBlock) {
    return { content: rootSrc, removedDuplicates: 0, changed: false };
  }

  let updated = rootSrc;
  let removedDuplicates = 0;

  if (replacementScriptBlock) {
    // Replace the first JSON-LD block and remove any duplicate Organization JSON-LD blocks
    const first = orgMatches[0] || matches[0];
    let replacedFirst = false;
    updated = updated.replace(scriptRx, (full) => {
      const isOrg = /"@type"\s*:\s*"Organization"|'@type'\s*:\s*'Organization'/i.test(full);
      if (!replacedFirst && full === first[0]) {
        replacedFirst = true;
        return replacementScriptBlock;
      }
      if (isOrg) {
        removedDuplicates++;
        return '';
      }
      return full;
    });
  } else if (orgMatches.length > 1) {
    // Keep the richer (longer) Organization JSON-LD block and remove duplicate ones
    const sortedByLen = [...orgMatches].sort((a, b) => b[0].length - a[0].length);
    const keepBlock = sortedByLen[0][0];
    let keptOnce = false;
    updated = updated.replace(scriptRx, (full) => {
      const isOrg = /"@type"\s*:\s*"Organization"|'@type'\s*:\s*'Organization'/i.test(full);
      if (!isOrg) return full;
      if (!keptOnce && full === keepBlock) {
        keptOnce = true;
        return full;
      }
      removedDuplicates++;
      return '';
    });
  }

  updated = updated.replace(/\n{3,}/g, '\n\n');
  return {
    content: updated,
    removedDuplicates,
    changed: updated !== rootSrc,
  };
}

// =========================================================================
// 4-LAYER DETERMINISTIC STRUCTURAL GUARDRAIL VALIDATOR
// =========================================================================
function checkBalancedBrackets(before: string, after: string): boolean {
  const count = (s: string, ch: string) => (s.match(new RegExp(`\\${ch}`, 'g')) || []).length;
  const pairs: Array<[string, string]> = [
    ['{', '}'],
    ['(', ')'],
    ['[', ']'],
  ];
  for (const [open, close] of pairs) {
    if (count(before, open) - count(before, close) !== count(after, open) - count(after, close)) {
      return false;
    }
  }
  return true;
}

function stripJsonLdBlocks(src: string): string {
  return src.replace(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>|<script\b[^>]*type=["']application\/ld\+json["'][^>]*\/>/gi,
    '<JSONLD_PLACEHOLDER />'
  );
}

function extractJsxTagSequence(src: string): string[] {
  const cleaned = stripJsonLdBlocks(src)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const tags: string[] = [];
  for (const m of cleaned.matchAll(/<(\/?[A-Za-z][A-Za-z0-9._-]*)\b[^>]*?(\/?)>/g)) {
    const rawName = m[1];
    const selfClose = m[2] === '/' ? '/' : '';
    // Ignore TypeScript generics like Array<string> or Promise<void>
    if (/^(string|number|boolean|unknown|any|void|never|Record|Array|Promise|Map|Set|Partial|Omit|Pick|HTMLElement|ReactNode)$/i.test(rawName)) {
      continue;
    }
    tags.push(`<${rawName}${selfClose}>`);
  }
  return tags;
}

function countStructuralTags(src: string): Record<string, number> {
  const cleaned = stripJsonLdBlocks(src);
  const watched = ['section', 'main', 'header', 'footer', 'nav', 'article', 'aside', 'h1', 'form'];
  const counts: Record<string, number> = {};
  for (const tag of watched) {
    const rx = new RegExp(`<${tag}\\b`, 'gi');
    counts[tag] = (cleaned.match(rx) || []).length;
  }
  return counts;
}

function countPascalComponents(src: string): Record<string, number> {
  const cleaned = stripJsonLdBlocks(src)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const counts: Record<string, number> = {};
  const ignoredTsGenerics = new Set([
    'Record', 'Array', 'Promise', 'Map', 'Set', 'Partial', 'Omit', 'Pick',
    'HTMLElement', 'ReactNode', 'ReactElement', 'JSX', 'Readonly', 'Required',
    'Response', 'Request', 'Headers', 'URL', 'Error',
  ]);
  for (const m of cleaned.matchAll(/<([A-Z][A-Za-z0-9_]*)\b(?:\s|\/|>)/g)) {
    const name = m[1];
    if (ignoredTsGenerics.has(name)) continue;
    counts[name] = (counts[name] || 0) + 1;
  }
  return counts;
}

function extractClassNames(src: string): string[] {
  const cleaned = stripJsonLdBlocks(src);
  const out: string[] = [];
  for (const m of cleaned.matchAll(/\bclassName\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g)) {
    out.push((m[1] ?? m[2] ?? m[3] ?? '').trim());
  }
  return out;
}

function isHeadOrMetadataOnlyEdit(search: string, replace: string): boolean {
  const combined = `${search}\n${replace}`;
  const hasVisibleBodyTags =
    /<(section|div|main|header|footer|nav|article|aside|h[1-6]|p|ul|ol|li|button|a|img|span|form)\b/i.test(
      stripJsonLdBlocks(combined)
    );
  if (hasVisibleBodyTags) return false;
  return /\b(title|meta|description|canonical|og:|twitter:|application\/ld\+json|@context|@graph|head\s*:\s*\(|links\s*:\s*\(|scripts\s*:\s*\()/i.test(
    combined
  );
}

function findForeignDesignTokens(
  addedText: string,
  fingerprint: RepoDesignFingerprint
): string[] {
  const violations: string[] = [];

  // 1. Inline styles or <style> tags are always forbidden
  if (/\bstyle\s*=\s*\{\{/.test(addedText) || /<style\b/i.test(addedText)) {
    violations.push('inline style={{...}} or <style> tag');
  }

  // 2. Foreign arbitrary font family classes
  for (const m of addedText.matchAll(/font-\[['"]?([^'"\]]+)['"]?\]/gi)) {
    const fam = m[1].trim().toLowerCase();
    const known = fingerprint.fonts.some((f) => f.toLowerCase().includes(fam) || fam.includes(f.toLowerCase()));
    if (!known) violations.push(`foreign font class font-[${m[1]}]`);
  }

  // 3. Foreign arbitrary hex colors not in landing page palette
  const allowedHexes = new Set([
    ...fingerprint.paletteTokens.map((h) => h.toLowerCase()),
    '#ffffff',
    '#fff',
    '#000000',
    '#000',
  ]);
  for (const m of addedText.matchAll(/(?:bg|text|border|ring|from|to|via)-\[(#[0-9a-f]{3,8})\]/gi)) {
    const hex = m[1].toLowerCase();
    if (!allowedHexes.has(hex)) {
      violations.push(`off-palette hex ${hex}`);
    }
  }

  // 4. Foreign vibrant Tailwind color families (e.g. purple/cyan/indigo/pink when landing page doesn't use them)
  const allowedFamilies = new Set([
    ...STANDARD_NEUTRAL_COLORS,
    ...fingerprint.tailwindColorFamilies.map((c) => c.toLowerCase()),
    'orange',
  ]);
  for (const m of addedText.matchAll(
    /\b(?:bg|text|border|ring|from|to|via)-([a-z]+)-(?:\d{2,3})\b/g
  )) {
    const fam = m[1].toLowerCase();
    if (KNOWN_TW_COLORS.includes(fam) && !allowedFamilies.has(fam)) {
      violations.push(`off-palette Tailwind color "${fam}"`);
    }
  }

  return Array.from(new Set(violations));
}

export function validateRepoPatchHunk(params: {
  filePath: string;
  originalContent: string;
  proposedContent: string;
  search: string;
  replace: string;
  mode: SeoSafetyMode;
  fingerprint: RepoDesignFingerprint;
}): GuardrailValidationResult {
  const { filePath, originalContent, proposedContent, search, replace, mode, fingerprint } = params;
  const passed: string[] = [];

  // Layer A: Protected Design & Config Files Lock
  if (isProtectedDesignPath(filePath)) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_A_PROTECTED_DESIGN_FILE',
      reason: `Blocked edit to "${filePath}" because global stylesheets, Tailwind/build configs, and top navigation shells are permanently read-only to SEO audits.`,
      safeAlternative:
        'Keep global CSS, fonts, and layout shells untouched. Apply SEO updates inside route metadata, JSON-LD, or design-matched route sections only.',
      guardrailsPassed: [],
    };
  }
  passed.push('Layer A: Non-protected SEO target file');

  // Pure static SEO files (robots.txt, llms.txt, _headers, sitemap) are always safe if valid
  if (isPureInvisibleSeoPath(filePath)) {
    if (/<html|<!doctype/i.test(proposedContent)) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_A_INVALID_STATIC_SEO',
        reason: `Blocked invalid HTML content inside static SEO file "${filePath}".`,
        safeAlternative: 'Use plain text/XML/Markdown only for static SEO files.',
        guardrailsPassed: passed,
      };
    }
    passed.push('Layer B–D: Pure invisible SEO asset (zero UI impact)');
    return { allowed: true, category: 'invisible_seo', guardrailsPassed: passed };
  }

  // Layer D (early): Syntax bracket balance + hooks/imports/routing protection
  if (!checkBalancedBrackets(originalContent, proposedContent)) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_D_UNBALANCED_SYNTAX',
      reason: `Blocked edit in "${filePath}" because it introduced unbalanced brackets or broken JSX syntax.`,
      safeAlternative: 'Retry with a smaller, verbatim search/replace block.',
      guardrailsPassed: passed,
    };
  }

  const searchLines = search.split('\n');
  const replaceLines = replace.split('\n');
  const removedLines = searchLines.filter((l) => !replaceLines.includes(l));
  const addedLines = replaceLines.filter((l) => !searchLines.includes(l));

  // Protect imports, exports, route definitions, `component:` bindings, and React state/effect hooks
  const touchedCriticalCode = [...removedLines, ...addedLines].some((line) =>
    /^\s*(import\s|export\s+(default\s+)?(function|const|class)|createFileRoute|createRootRoute|component\s*:)|\b(useState|useEffect|useReducer|useContext|useRouter|useNavigate|DreamclerkMount)\b/i.test(
      line
    )
  );
  if (touchedCriticalCode) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_D_ROUTING_OR_HOOK_MUTATION',
      reason: `Blocked edit in "${filePath}" because SEO commits cannot modify imports, exports, route/component bindings, DreamclerkMount, or React hooks.`,
      safeAlternative: 'Limit SEO edits in route shells to head metadata/JSON-LD, or edit copy inside existing landing-page content sections only.',
      guardrailsPassed: passed,
    };
  }

  // Diff-ratio cap: never allow deleting >30 lines or rewriting >35% of a real multi-line component
  const origLineCount = Math.max(1, originalContent.split('\n').length);
  if (
    removedLines.length > 30 ||
    (origLineCount >= 20 && removedLines.length > 8 && removedLines.length / origLineCount > 0.35)
  ) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_D_BULK_REWRITE_BLOCKED',
      reason: `Blocked bulk rewrite in "${filePath}" (${removedLines.length} lines removed) to prevent accidental landing page restructuring.`,
      safeAlternative: 'Apply small in-place heading/meta edits or append a self-contained section without deleting existing code.',
      guardrailsPassed: passed,
    };
  }
  passed.push('Layer D: Syntax balanced, hooks/routing/component bindings intact, safe diff size');

  // Detect invisible head/meta/JSON-LD-only edit
  const isMetaOnly = isHeadOrMetadataOnlyEdit(search, replace);
  if (mode === 'invisible_only' && !isMetaOnly) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_A_INVISIBLE_ONLY_MODE',
      reason: `Blocked visible component edit in "${filePath}" because Patch Safety Mode is set to "Invisible SEO Only".`,
      safeAlternative:
        'Switch Patch Safety Mode to "Structure-Locked (Rename / Add)" to permit in-place section renames or design-matched additive sections.',
      guardrailsPassed: passed,
    };
  }
  if (isMetaOnly) {
    passed.push('Layer B–C: Invisible <head> / metadata / JSON-LD edit only (zero visual change)');
    return { allowed: true, category: 'invisible_seo', guardrailsPassed: passed };
  }

  // Layer B0: Thin Route Mount Shell Lock (NEVER allow visible JSX edits inside src/routes/index.tsx, $.tsx, __root.tsx)
  if (isRouteMountShellFile(filePath, originalContent)) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_B_ROUTE_SHELL_LOCKED',
      reason: `Blocked visible JSX edit in route mount shell "${filePath}" because replacing or wrapping the mounted landing-page component breaks the entire landing page design.`,
      safeAlternative:
        'Only update invisible head metadata/JSON-LD in route shell files, and apply visible heading renames or design-matched sections inside the real landing page component.',
      guardrailsPassed: passed,
    };
  }

  // Layer B1: Non-Destructive Structural Tag & PascalCase React Component Preservation
  const beforeCounts = countStructuralTags(originalContent);
  const afterCounts = countStructuralTags(proposedContent);
  for (const [tag, beforeCount] of Object.entries(beforeCounts)) {
    if (afterCounts[tag] < beforeCount) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_B_SECTION_DELETION_BLOCKED',
        reason: `Blocked edit in "${filePath}" because it removed or replaced an existing <${tag}> structure (${beforeCount} -> ${afterCounts[tag]}).`,
        safeAlternative:
          'Rename the section title/copy in place or append a new design-matched section without removing any existing page structure.',
        guardrailsPassed: passed,
      };
    }
  }

  // Block adding a duplicate/foreign <h1> or <main> wrapper
  if (afterCounts.h1 > beforeCounts.h1 || afterCounts.main > beforeCounts.main) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_B_DUPLICATE_H1_OR_MAIN_BLOCKED',
      reason: `Blocked edit in "${filePath}" because SEO patches cannot inject a new <main> or second <h1> tag.`,
      safeAlternative: 'Rename the existing <h1> in place or use an <h2> inside a design-matched additive section.',
      guardrailsPassed: passed,
    };
  }

  // Never allow deleting or replacing ANY existing PascalCase React component (<DreamclerkMount>, <Hero>, <Nav>, <Footer>, etc.)
  const beforeComponents = countPascalComponents(originalContent);
  const afterComponents = countPascalComponents(proposedContent);
  for (const [compName, beforeCompCount] of Object.entries(beforeComponents)) {
    if ((afterComponents[compName] || 0) < beforeCompCount) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_B_COMPONENT_DELETION_BLOCKED',
        reason: `Blocked edit in "${filePath}" because it removed or replaced existing React component <${compName} /> (${beforeCompCount} -> ${afterComponents[compName] || 0}).`,
        safeAlternative: 'Never remove or replace existing landing page components; only rename headings in place or append a design-matched section.',
        guardrailsPassed: passed,
      };
    }
  }

  const beforeTagSeq = extractJsxTagSequence(search);
  const afterTagSeq = extractJsxTagSequence(replace);
  const exactTagSkeletonPreserved =
    beforeTagSeq.length === afterTagSeq.length &&
    beforeTagSeq.every((t, idx) => t === afterTagSeq[idx]);

  // If the user chose strict "Rename & Meta Only" mode, block ANY tag additions/changes
  if (mode === 'copy_and_meta_only' && !exactTagSkeletonPreserved) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_B_SKELETON_LOCKED',
      reason: `Blocked JSX element change in "${filePath}" because "Rename & Meta Only" mode forbids adding or altering any HTML/JSX tags.`,
      safeAlternative:
        'Switch to "Structure-Locked + Rename/Add" mode to allow adding a design-matched section while keeping existing sections intact.',
      guardrailsPassed: passed,
    };
  }

  // Layer C: Existing Element ClassName / Font / Palette Lock
  const beforeClasses = extractClassNames(search);
  const afterClasses = extractClassNames(replace);

  if (exactTagSkeletonPreserved) {
    // Pure in-place rename / copy / alt update! Every existing className MUST stay 100% identical
    const classChanged =
      beforeClasses.length !== afterClasses.length ||
      beforeClasses.some((cls, idx) => cls !== afterClasses[idx]);
    if (classChanged) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_C_CLASSNAME_MUTATION_BLOCKED',
        reason: `Blocked edit in "${filePath}" because it modified existing className styling on landing page elements.`,
        safeAlternative:
          'Rename the heading or paragraph copy inside the existing tags without altering any Tailwind classes, fonts, or colors.',
        guardrailsPassed: passed,
      };
    }
    if (/\bstyle\s*=\s*\{\{/.test(addedLines.join('\n'))) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_C_INLINE_STYLE_BLOCKED',
        reason: `Blocked inline style injection in "${filePath}".`,
        safeAlternative: 'Keep existing landing page classes untouched.',
        guardrailsPassed: passed,
      };
    }
    passed.push('Layer B: Exact JSX tag skeleton preserved (0 layout elements changed)');
    passed.push('Layer C: 100% of existing classNames, fonts & colors preserved');
    return { allowed: true, category: 'section_rename_copy', guardrailsPassed: passed };
  }

  // Otherwise, this is an ADDITIVE section/element insertion in `structure_locked` mode!
  // Enforce:
  // 1. Strictly additive — every existing className in `search` must still appear unchanged in `replace`
  //    AND no existing non-empty structural/JSX lines in `search` were deleted or rewritten!
  const beforeClassesPreserved = beforeClasses.every((cls) => afterClasses.includes(cls));
  const removedStructuralLine = removedLines.some((l) =>
    /<(?:section|div|main|header|footer|nav|article|aside|grid|h[1-6]|[A-Z][A-Za-z0-9_]*)\b/i.test(l)
  );
  if (!beforeClassesPreserved || removedStructuralLine) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_B_EXISTING_LAYOUT_ALTERED',
      reason: `Blocked edit in "${filePath}" because adding a new section also altered or removed existing landing page layout elements or CSS classes.`,
      safeAlternative:
        'Keep the existing section verbatim as the anchor and insert the new design-matched section strictly before or after it.',
      guardrailsPassed: passed,
    };
  }

  // 2. Design-System Token & Native CSS Architecture Match Check on ALL newly added markup
  const addedChunk = addedLines.join('\n');
  const tokenViolations = findForeignDesignTokens(addedChunk, fingerprint);
  if (tokenViolations.length > 0) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_C_OFF_PALETTE_DESIGN_BLOCKED',
      reason: `Blocked new section in "${filePath}" because it introduced styles outside your landing page's design system: ${tokenViolations.join(', ')}.`,
      safeAlternative: `Style added sections strictly using your live landing page's extracted fonts (${fingerprint.fonts.join(', ')}) and palette (${fingerprint.paletteTokens.slice(0, 5).join(', ')}).`,
      guardrailsPassed: passed,
    };
  }

  // 2B. Block generic unstyled Tailwind article/prose layouts (e.g. max-w-3xl + text-slate-600 + bg-white)
  // across the entire repo when the landing page uses custom semantic CSS classes (.section, .wrap, .section-head, .app)
  const repoUsesSemanticSectionCss =
    /className=["'][^"']*\b(?:section|wrap|section-head|hero__title|app)\b[^"']*["']/.test(
      originalContent
    ) ||
    fingerprint.sectionContainerClasses.some((c) => /\b(?:section|wrap|hero)\b/i.test(c)) ||
    fingerprint.paletteTokens.some((p) => p.toLowerCase() === '#f4f1ea');
  const addedHasGenericProseLayout =
    /\b(?:prose|prose-slate|prose-gray|text-slate-\d+|text-gray-\d+|max-w-3xl|max-w-4xl|bg-white|list-disc)\b/.test(
      addedChunk
    );
  if (repoUsesSemanticSectionCss && addedHasGenericProseLayout) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_C_FOREIGN_CSS_FRAMEWORK_BLOCKED',
      reason: `Blocked generic white/Tailwind prose markup in "${filePath}" because your landing page uses custom semantic CSS classes (.section, .wrap, .section-head) on warm paper (#f4f1ea).`,
      safeAlternative:
        'Clone the exact existing <section className="section"><div className="wrap">...</div></section> structure from your landing page instead of generic Tailwind prose classes.',
      guardrailsPassed: passed,
    };
  }

  // 2C. If adding a new <section>, require it to carry one of the file's/repo's existing section classNames
  if (/<section\b/i.test(addedChunk)) {
    const existingSectionClasses = Array.from(
      new Set([
        ...[...originalContent.matchAll(/<section[^>]*className=["']([^"']+)["']/gi)].map((m) =>
          m[1].trim()
        ),
        ...fingerprint.sectionContainerClasses,
      ])
    ).filter(Boolean);
    const addedSectionClasses = [
      ...addedChunk.matchAll(/<section[^>]*className=["']([^"']+)["']/gi),
    ].map((m) => m[1].trim());
    const hasBareSection = /<section(?:\s+id=[^>]*)?\s*>/i.test(addedChunk);
    if (
      hasBareSection ||
      (existingSectionClasses.length > 0 &&
        addedSectionClasses.length > 0 &&
        !addedSectionClasses.some((cls) =>
          existingSectionClasses.some(
            (existing) =>
              cls === existing ||
              existing.split(/\s+/).some((tok) => tok.length >= 4 && cls.split(/\s+/).includes(tok))
          )
        ))
    ) {
      return {
        allowed: false,
        category: 'blocked',
        ruleCode: 'LAYER_C_UNMATCHED_SECTION_CLASS_BLOCKED',
        reason: `Blocked new <section> in "${filePath}" because its className does not match your landing page's existing section container classes (${existingSectionClasses.slice(0, 3).join(', ') || 'native classes'}).`,
        safeAlternative: `Use your landing page's exact existing <section className="${existingSectionClasses[0] || 'section'}"> container pattern.`,
        guardrailsPassed: passed,
      };
    }
  }

  // 3. Size sanity check on additive section (max 90 added lines per edit so it can't inject a whole fake page)
  if (addedLines.length > 90) {
    return {
      allowed: false,
      category: 'blocked',
      ruleCode: 'LAYER_D_OVERSIZED_SECTION_BLOCKED',
      reason: `Blocked oversized JSX insertion (${addedLines.length} lines) in "${filePath}" to protect landing page rhythm and layout balance.`,
      safeAlternative: 'Publish deep long-form guides or large comparison tables on /blog or /faq instead of bloating the landing page.',
      guardrailsPassed: passed,
    };
  }

  passed.push('Layer B: Strictly additive section (0 existing sections or components removed/altered)');
  passed.push('Layer C: Verified 100% aligned with live landing page fonts, native section classes & palette');
  return { allowed: true, category: 'design_matched_section', guardrailsPassed: passed };
}

/**
 * Final unbypassable commit-time integrity gate executed right before writing ANY SEO patch bundle to GitHub.
 * Prevents route mount shells (src/routes/index.tsx, $.tsx, __root.tsx) or protected shells (App.tsx, DreamclerkMount.tsx, Nav.tsx)
 * from ever being overwritten with generic white/slate prose or losing DreamclerkMount.
 */
export function validateCommitBundleLandingIntegrity(
  files: Array<{ path: string; originalContent: string; proposedContent: string }>
): { ok: boolean; violations: string[] } {
  const violations: string[] = [];
  for (const f of files) {
    const clean = String(f.path || '').trim().replace(/^\/+/, '');
    if (isProtectedDesignPath(clean)) {
      violations.push(`Blocked write to protected landing design shell: ${clean}`);
      continue;
    }
    if (/^src\/routes\/(__root|\$|index)\.(tsx|jsx)$/i.test(clean)) {
      const origHadMount = /DreamclerkMount/.test(f.originalContent || '');
      const propHasMount = /DreamclerkMount/.test(f.proposedContent || '');
      if (origHadMount && !propHasMount) {
        violations.push(`Blocked commit to ${clean}: DreamclerkMount component binding was removed.`);
      }
      const origStripped = stripJsonLdBlocks(f.originalContent || '');
      const propStripped = stripJsonLdBlocks(f.proposedContent || '');
      const origVisibleCount = (origStripped.match(/<(?:h[1-6]|section|article|main|ul|ol|p)\b/gi) || []).length;
      const propVisibleCount = (propStripped.match(/<(?:h[1-6]|section|article|main|ul|ol|p)\b/gi) || []).length;
      if (propVisibleCount > origVisibleCount) {
        violations.push(
          `Blocked commit to ${clean}: route mount shells only allow invisible <head>/meta/JSON-LD edits (no visible JSX injection).`
        );
      }
      if (
        /\b(?:max-w-3xl|max-w-4xl|text-slate-\d+|bg-white|prose-slate)\b/.test(propStripped) &&
        !/\b(?:max-w-3xl|max-w-4xl|text-slate-\d+|bg-white|prose-slate)\b/.test(origStripped)
      ) {
        violations.push(`Blocked commit to ${clean}: generic white/slate Tailwind prose detected.`);
      }
    }
  }
  return { ok: violations.length === 0, violations };
}

// =========================================================================
// CLEAN UNIFIED DIFF GENERATOR (LCS-based line diff with context hunks)
// =========================================================================
export function buildUnifiedDiff(
  filePath: string,
  originalContent: string,
  proposedContent: string,
  contextLines = 3
): { unifiedDiff: string; linesAdded: number; linesRemoved: number } {
  const a = originalContent ? originalContent.split('\n') : [];
  const b = proposedContent ? proposedContent.split('\n') : [];

  if (originalContent === proposedContent) {
    return { unifiedDiff: '', linesAdded: 0, linesRemoved: 0 };
  }

  // Fast prefix/suffix trim so LCS runs in milliseconds even on large TSX files
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  type DiffOp = { type: 'eq' | 'del' | 'add'; text: string; oldLine?: number; newLine?: number };
  const ops: DiffOp[] = [];

  for (let i = 0; i < prefix; i++) {
    ops.push({ type: 'eq', text: a[i], oldLine: i + 1, newLine: i + 1 });
  }

  // Use DP LCS when middle slice is reasonable, otherwise simple replace block
  if (midA.length * midB.length <= 250_000) {
    const m = midA.length;
    const n = midB.length;
    const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }
    let i = 0;
    let j = 0;
    let oldLn = prefix + 1;
    let newLn = prefix + 1;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ type: 'eq', text: midA[i], oldLine: oldLn++, newLine: newLn++ });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'del', text: midA[i], oldLine: oldLn++ });
        i++;
      } else {
        ops.push({ type: 'add', text: midB[j], newLine: newLn++ });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: 'del', text: midA[i++], oldLine: oldLn++ });
    }
    while (j < n) {
      ops.push({ type: 'add', text: midB[j++], newLine: newLn++ });
    }
  } else {
    let oldLn = prefix + 1;
    let newLn = prefix + 1;
    for (const line of midA) ops.push({ type: 'del', text: line, oldLine: oldLn++ });
    for (const line of midB) ops.push({ type: 'add', text: line, newLine: newLn++ });
  }

  for (let i = 0; i < suffix; i++) {
    const aIdx = a.length - suffix + i;
    const bIdx = b.length - suffix + i;
    ops.push({ type: 'eq', text: a[aIdx], oldLine: aIdx + 1, newLine: bIdx + 1 });
  }

  let linesAdded = 0;
  let linesRemoved = 0;
  const changedIndices: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type === 'add') {
      linesAdded++;
      changedIndices.push(idx);
    } else if (op.type === 'del') {
      linesRemoved++;
      changedIndices.push(idx);
    }
  });

  if (changedIndices.length === 0) {
    return { unifiedDiff: '', linesAdded: 0, linesRemoved: 0 };
  }

  // Group into unified hunks with context
  const hunks: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    const last = hunks[hunks.length - 1];
    if (last && start <= last.end + 1) {
      last.end = Math.max(last.end, end);
    } else {
      hunks.push({ start, end });
    }
  }

  const out: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`];
  for (const h of hunks) {
    const slice = ops.slice(h.start, h.end + 1);
    const firstOld = slice.find((o) => o.oldLine !== undefined)?.oldLine ?? 1;
    const firstNew = slice.find((o) => o.newLine !== undefined)?.newLine ?? 1;
    const oldCount = slice.filter((o) => o.type !== 'add').length;
    const newCount = slice.filter((o) => o.type !== 'del').length;
    out.push(`@@ -${firstOld},${oldCount} +${firstNew},${newCount} @@`);
    for (const op of slice) {
      if (op.type === 'eq') out.push(` ${op.text}`);
      else if (op.type === 'del') out.push(`-${op.text}`);
      else out.push(`+${op.text}`);
    }
  }

  return {
    unifiedDiff: out.join('\n'),
    linesAdded,
    linesRemoved,
  };
}

// =========================================================================
// LIVE LANDING PAGE VISUAL PREVIEW BUILDER (Renders real site HTML + CSS with changes highlighted)
// =========================================================================
export interface LandingPagePreviewChange {
  filePath: string;
  category: PatchChangeCategory;
  kind: 'title' | 'meta_description' | 'heading_or_copy' | 'added_section' | 'footer_links' | 'invisible_seo';
  label: string;
  before?: string;
  after?: string;
  renderedInDom: boolean;
}

export interface LandingPagePreviewResult {
  targetUrl: string;
  origin: string;
  beforeHtml: string;
  afterHtml: string;
  pageTitleBefore: string;
  pageTitleAfter: string;
  metaDescBefore: string;
  metaDescAfter: string;
  visualChangesCount: number;
  isPureInvisibleChange: boolean;
  appliedChanges: LandingPagePreviewChange[];
}

function escapePreviewHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeJsxChunkToPreviewHtml(jsx: string): string {
  return String(jsx || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:\{[^}]*\}|"[^"]*"|'[^']*')/gi, '')
    .replace(/\bclassName\s*=\s*"([^"]*)"/g, 'class="$1"')
    .replace(/\bclassName\s*=\s*'([^']*)'/g, 'class="$1"')
    .replace(/\bclassName\s*=\s*\{`([^`]*)`\}/g, 'class="$1"')
    .replace(/\bhtmlFor\s*=/g, 'for=')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\{['"`]([^'"`]{1,160})['"`]\}/g, '$1')
    .replace(/\{[^{}]{1,80}\}/g, '')
    .trim();
}

function prepareStaticLivePageHtml(rawHtml: string, origin: string): string {
  let html = String(rawHtml || '');
  // Remove all scripts and noscript GTM iframes so sandboxed preview renders instantly & cleanly
  html = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');

  // Resolve root-relative asset URLs to absolute live origin URLs so CSS, logos & fonts load pixel-accurately
  html = html
    .replace(/\b(href|src)=["']\/(?!\/)([^"']*)["']/gi, `$1="${origin}/$2"`)
    .replace(/url\(\s*['"]?\/(?!\/)([^)'"]+)['"]?\s*\)/gi, `url("${origin}/$1")`);

  // Activate animated hero elements immediately since JS doesn't run inside static preview
  html = html.replace(/class="pill"/g, 'class="pill in"');

  const previewStyles = `
<base href="${origin}/" />
<style data-dc-preview-styles="1">
  .reveal { opacity: 1 !important; transform: none !important; }
  .dc-preview-changed-inline {
    outline: 2px solid #fc5d15 !important;
    outline-offset: 4px !important;
    background: rgba(252, 93, 21, 0.12) !important;
    border-radius: 6px !important;
    position: relative !important;
    display: inline-block;
  }
  .dc-preview-section-callout {
    position: relative !important;
    border-top: 2px dashed #fc5d15 !important;
    border-bottom: 2px dashed #fc5d15 !important;
    background: rgba(252, 93, 21, 0.04) !important;
  }
  .dc-preview-callout-bar {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #ffffff;
    background: #fc5d15;
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 14px;
  }
  .dc-preview-before-strike {
    text-decoration: line-through;
    opacity: 0.55;
    font-size: 0.85em;
    margin-bottom: 6px;
  }
</style>`;

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>${previewStyles}`);
  } else {
    html = `<!DOCTYPE html><html><head>${previewStyles}</head><body>${html}</body></html>`;
  }
  return html;
}

function extractDiffLines(unifiedDiff: string): { removed: string[]; added: string[] } {
  const removed: string[] = [];
  const added: string[] = [];
  for (const line of String(unifiedDiff || '').split('\n')) {
    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('@@')) continue;
    if (line.startsWith('-')) {
      const s = line.slice(1).trim();
      if (s) removed.push(s);
    } else if (line.startsWith('+')) {
      const s = line.slice(1).trim();
      if (s) added.push(s);
    }
  }
  return { removed, added };
}

function stripHtmlTagsPlain(s: string): string {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]{1,40}\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLiveLandingPagePreview(params: {
  rawLiveHtml: string;
  targetUrl: string;
  files: Array<{
    path: string;
    category: PatchChangeCategory;
    description: string;
    unifiedDiff: string;
  }>;
}): LandingPagePreviewResult {
  const { rawLiveHtml, targetUrl, files } = params;
  const origin = (() => {
    try {
      return new URL(targetUrl).origin;
    } catch {
      return 'https://www.dreamclerk.com';
    }
  })();

  const beforeHtml = prepareStaticLivePageHtml(rawLiveHtml, origin);
  let afterHtml = beforeHtml;

  const pageTitleBefore =
    rawLiveHtml.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || 'dreamclerk';
  const metaDescBefore =
    rawLiveHtml.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim() || '';

  let pageTitleAfter = pageTitleBefore;
  let metaDescAfter = metaDescBefore;
  let visualChangesCount = 0;
  const appliedChanges: LandingPagePreviewChange[] = [];
  const injectedSections: string[] = [];

  for (const file of files) {
    const { removed, added } = extractDiffLines(file.unifiedDiff);
    const addedJoined = added.join('\n');

    // 1. Check <title> & meta description updates
    for (const l of added) {
      const tMatch =
        l.match(/title\s*:\s*['"`]([^'"`]{4,140})['"`]/i) ||
        l.match(/<title[^>]*>([^<]{4,140})<\/title>/i);
      if (tMatch?.[1] && tMatch[1].trim() !== pageTitleBefore) {
        pageTitleAfter = tMatch[1].trim();
        afterHtml = afterHtml.replace(
          /<title[^>]*>[\s\S]*?<\/title>/i,
          `<title>${escapePreviewHtml(pageTitleAfter)}</title>`
        );
        appliedChanges.push({
          filePath: file.path,
          category: file.category,
          kind: 'title',
          label: `Page <title> updated (${file.path})`,
          before: pageTitleBefore,
          after: pageTitleAfter,
          renderedInDom: false,
        });
        break;
      }
    }

    for (const l of added) {
      const dMatch =
        l.match(/description['"`]?\s*,\s*content\s*:\s*['"`]([^'"`]{15,260})['"`]/i) ||
        (/description/i.test(l) ? l.match(/content\s*:\s*['"`]([^'"`]{15,260})['"`]/i) : null);
      if (dMatch?.[1] && dMatch[1].trim() !== metaDescBefore) {
        metaDescAfter = dMatch[1].trim();
        appliedChanges.push({
          filePath: file.path,
          category: file.category,
          kind: 'meta_description',
          label: `Meta description updated (${file.path})`,
          before: metaDescBefore,
          after: metaDescAfter,
          renderedInDom: false,
        });
        break;
      }
    }

    if (file.category === 'invisible_seo') {
      appliedChanges.push({
        filePath: file.path,
        category: 'invisible_seo',
        kind: 'invisible_seo',
        label: file.description || `Updated ${file.path} (invisible SEO)`,
        renderedInDom: false,
      });
      continue;
    }

    // 2. Footer link additions
    if (/footer/i.test(file.path) && /<a\b/i.test(addedJoined)) {
      const addedLinks = [...addedJoined.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/gi)]
        .map((m) => ({ href: m[1].trim(), label: m[2].trim() }))
        .slice(0, 8);
      if (addedLinks.length > 0) {
        visualChangesCount++;
        injectedSections.push(`
<section class="section dc-preview-section-callout" aria-label="Preview of added footer links">
  <div class="wrap">
    <div class="dc-preview-callout-bar">Added Footer Links · ${escapePreviewHtml(file.path)}</div>
    <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;">
      ${addedLinks
        .map(
          (lk) =>
            `<a class="btn btn--ghost" href="${escapePreviewHtml(origin + lk.href)}">${escapePreviewHtml(lk.label)} <span class="arr">→</span></a>`
        )
        .join('')}
    </div>
  </div>
</section>`);
        appliedChanges.push({
          filePath: file.path,
          category: file.category,
          kind: 'footer_links',
          label: `Added ${addedLinks.length} footer link(s): ${addedLinks.map((l) => l.label).join(', ')}`,
          after: addedLinks.map((l) => `${l.label} (${l.href})`).join(' · '),
          renderedInDom: true,
        });
        continue;
      }
    }

    // 3. Additive <section> block — render directly inside <main> using Dreamclerk's real loaded CSS!
    if (file.category === 'design_matched_section' && /<section\b/i.test(addedJoined)) {
      const sectionHtml = sanitizeJsxChunkToPreviewHtml(addedJoined);
      if (sectionHtml.length > 20) {
        visualChangesCount++;
        injectedSections.push(`
<div class="dc-preview-section-callout">
  <div class="wrap" style="padding-top:16px;">
    <div class="dc-preview-callout-bar">New Design-Matched Section · ${escapePreviewHtml(file.path)}</div>
  </div>
  ${sectionHtml}
</div>`);
        appliedChanges.push({
          filePath: file.path,
          category: file.category,
          kind: 'added_section',
          label: file.description || `Added design-matched section in ${file.path}`,
          after: stripHtmlTagsPlain(sectionHtml).slice(0, 180),
          renderedInDom: true,
        });
        continue;
      }
    }

    // 4. In-place heading / copy renames — replace directly inside live DOM if matched, else render native preview callout
    const removedVisible = removed
      .filter((l) => /<(?:h[1-6]|p|a|li|span|button|dt|dd)\b/i.test(l))
      .map(stripHtmlTagsPlain)
      .filter((t) => t.length >= 4);
    const addedVisible = added
      .filter((l) => /<(?:h[1-6]|p|a|li|span|button|dt|dd)\b/i.test(l))
      .map(stripHtmlTagsPlain)
      .filter((t) => t.length >= 4);

    let matchedInDom = false;
    for (let i = 0; i < Math.min(removedVisible.length, addedVisible.length); i++) {
      const oldTxt = removedVisible[i];
      const newTxt = addedVisible[i];
      if (!oldTxt || !newTxt || oldTxt === newTxt) continue;
      const bodyStartIdx = afterHtml.search(/<body\b[^>]*>/i);
      const headPart = bodyStartIdx >= 0 ? afterHtml.slice(0, bodyStartIdx) : '';
      const bodyPart = bodyStartIdx >= 0 ? afterHtml.slice(bodyStartIdx) : afterHtml;
      const escapedOld = oldTxt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const textNodeRe = new RegExp(`(>[^<]*?)(${escapedOld})`, 'i');
      if (textNodeRe.test(bodyPart)) {
        const updatedBody = bodyPart.replace(
          textNodeRe,
          `$1<span class="dc-preview-changed-inline">${escapePreviewHtml(newTxt)}</span>`
        );
        afterHtml = headPart + updatedBody;
        matchedInDom = true;
        visualChangesCount++;
        appliedChanges.push({
          filePath: file.path,
          category: file.category,
          kind: 'heading_or_copy',
          label: `Updated on-page copy in ${file.path}`,
          before: oldTxt,
          after: newTxt,
          renderedInDom: true,
        });
      }
    }

    if (!matchedInDom && addedVisible.length > 0) {
      visualChangesCount++;
      injectedSections.push(`
<section class="section dc-preview-section-callout" aria-label="Updated landing page section preview">
  <div class="wrap">
    <div class="dc-preview-callout-bar">Updated Section Copy · ${escapePreviewHtml(file.path)}</div>
    <div class="section-head">
      <div class="section-head__body">
        ${removedVisible[0] ? `<div class="dc-preview-before-strike">${escapePreviewHtml(removedVisible[0])}</div>` : ''}
        <h2 class="section-head__title">${escapePreviewHtml(addedVisible[0])}</h2>
        ${addedVisible.slice(1, 3).map((p) => `<p class="section-head__lede">${escapePreviewHtml(p)}</p>`).join('')}
      </div>
    </div>
  </div>
</section>`);
      appliedChanges.push({
        filePath: file.path,
        category: file.category,
        kind: 'heading_or_copy',
        label: file.description || `Updated section copy in ${file.path}`,
        before: removedVisible[0],
        after: addedVisible[0],
        renderedInDom: true,
      });
    }
  }

  if (injectedSections.length > 0) {
    const joined = injectedSections.join('\n');
    if (/<\/main>/i.test(afterHtml)) {
      afterHtml = afterHtml.replace(/<\/main>/i, `${joined}\n</main>`);
    } else if (/<\/body>/i.test(afterHtml)) {
      afterHtml = afterHtml.replace(/<\/body>/i, `${joined}\n</body>`);
    } else {
      afterHtml += joined;
    }
  }

  return {
    targetUrl,
    origin,
    beforeHtml,
    afterHtml,
    pageTitleBefore,
    pageTitleAfter,
    metaDescBefore,
    metaDescAfter,
    visualChangesCount,
    isPureInvisibleChange: visualChangesCount === 0,
    appliedChanges,
  };
}

