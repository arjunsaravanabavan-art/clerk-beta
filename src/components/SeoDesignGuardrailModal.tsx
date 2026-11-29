import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileCode2,
  GitBranch,
  GitPullRequest,
  Globe,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  SplitSquareHorizontal,
  X,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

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

export interface PreviewPatchFile {
  path: string;
  category: PatchChangeCategory;
  description: string;
  unifiedDiff: string;
  linesAdded: number;
  linesRemoved: number;
  guardrailsPassed: string[];
  selectedByDefault: boolean;
}

export interface StagedPreviewResponse {
  ok: boolean;
  patchToken: string;
  mode: SeoSafetyMode;
  repo: string;
  branch: string;
  skillLabel: string;
  designFingerprint: RepoDesignFingerprint;
  files: PreviewPatchFile[];
  blockedEdits: BlockedEditRecord[];
  alreadyPresent: string[];
  auditPatchNotes: string[];
  skippedUnchanged: string[];
  error?: string;
}

export interface CommitPreviewResponse {
  success?: boolean;
  committed?: boolean;
  deliveryMode?: PushDeliveryMode;
  commitUrl?: string;
  commitSha?: string;
  prUrl?: string;
  prBranch?: string;
  committedFiles?: Array<{ path: string; commitUrl: string }>;
  structuralChanges?: string[];
  skippedUnchanged?: string[];
  blockedEdits?: BlockedEditRecord[];
  auditPatchNotes?: string[];
  publishedSlugs?: string[];
  cronWorkflowResult?: { ok: boolean; commitUrl?: string; path: string; message: string };
  indexNow?: { submitted: number; batches: number; statuses: number[]; accepted?: boolean; diagnostic?: string };
  needsWritePermission?: boolean;
  pendingFiles?: Array<{ path: string; editUrl: string }>;
  message?: string;
  error?: string;
}

export interface AppliedSeoChangeSnapshot {
  id: string;
  appliedAt: string;
  skillLabel: string;
  repo: string;
  branch: string;
  mode: SeoSafetyMode;
  deliveryMode: PushDeliveryMode;
  commitUrl?: string;
  prUrl?: string;
  designFingerprint: RepoDesignFingerprint;
  files: PreviewPatchFile[];
  blockedEdits: BlockedEditRecord[];
}

interface LandingPagePreviewChange {
  filePath: string;
  category: PatchChangeCategory;
  kind: 'title' | 'meta_description' | 'heading_or_copy' | 'added_section' | 'footer_links' | 'invisible_seo';
  label: string;
  before?: string;
  after?: string;
  renderedInDom: boolean;
}

interface LiveLandingPreviewResponse {
  ok?: boolean;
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
  error?: string;
}

function LiveLandingPagePreviewPane({
  patchToken,
  files,
  selectedPaths,
  heightClass = 'h-[470px]',
}: {
  patchToken?: string;
  files: PreviewPatchFile[];
  selectedPaths?: string[];
  heightClass?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LiveLandingPreviewResponse | null>(null);
  const [compareMode, setCompareMode] = useState<'after' | 'before' | 'split'>('after');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');

  const filesKey = useMemo(
    () =>
      files
        .filter((f) => !selectedPaths || selectedPaths.length === 0 || selectedPaths.includes(f.path))
        .map((f) => `${f.path}:${f.linesAdded}:${f.linesRemoved}`)
        .join('|'),
    [files, selectedPaths]
  );

  useEffect(() => {
    let cancelled = false;
    const activeFiles = files.filter(
      (f) => !selectedPaths || selectedPaths.length === 0 || selectedPaths.includes(f.path)
    );
    const loadPreview = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch('/api/seo-skills/render-landing-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patchToken,
            selectedPaths,
            files: activeFiles.map((f) => ({
              path: f.path,
              category: f.category,
              description: f.description,
              unifiedDiff: f.unifiedDiff,
            })),
            targetUrl: 'https://www.dreamclerk.com',
          }),
        });
        const parsed = await parseJsonSafe<LiveLandingPreviewResponse>(res);
        if (cancelled) return;
        if (!res.ok || !parsed.data || !parsed.data.afterHtml) {
          setError(parsed.data?.error || parsed.rawSnippet || 'Could not render live landing page preview.');
          return;
        }
        setData(parsed.data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load live landing page preview.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [patchToken, filesKey]);

  const titleChanged = Boolean(data && data.pageTitleAfter !== data.pageTitleBefore);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#f4f1ea]/50 overflow-hidden">
      {/* Live Landing Page Preview Toolbar */}
      <div className="px-4 py-2.5 bg-white border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center rounded-md border border-[#0a0a0a]/14 bg-[#ece8de] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setCompareMode('after')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                compareMode === 'after' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              After Changes
            </button>
            <button
              type="button"
              onClick={() => setCompareMode('before')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                compareMode === 'before' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              Before (Live)
            </button>
            <button
              type="button"
              onClick={() => setCompareMode('split')}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                compareMode === 'split' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              <SplitSquareHorizontal className="w-3 h-3" />
              Side-by-Side
            </button>
          </div>

          {compareMode !== 'split' && (
            <div className="inline-flex items-center rounded-md border border-[#0a0a0a]/14 bg-[#ece8de] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setDevice('desktop')}
                title="Desktop viewport"
                className={`px-2 py-1 rounded transition-colors inline-flex items-center gap-1 ${
                  device === 'desktop' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
                }`}
              >
                <Monitor className="w-3 h-3" />
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setDevice('mobile')}
                title="Mobile viewport (390px)"
                className={`px-2 py-1 rounded transition-colors inline-flex items-center gap-1 ${
                  device === 'mobile' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                Mobile
              </button>
            </div>
          )}
        </div>

        {data && (
          <div
            className={`text-[11px] font-semibold inline-flex items-center gap-1.5 ${
              data.visualChangesCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
            }`}
          >
            {data.visualChangesCount > 0 ? (
              <>
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {data.visualChangesCount} On-Page Visual Change
                  {data.visualChangesCount === 1 ? '' : 's'} Highlighted in Orange
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Landing Page Visual Layout 100% Untouched (Head / Static SEO Only)</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* What Changed on the Landing Page Strip */}
      {data && data.appliedChanges.length > 0 && (
        <div className="px-4 py-2 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#0a0a0a]">
          <span className="font-mono font-bold uppercase text-[10px] text-[#b8430d]">
            What Changed:
          </span>
          {data.appliedChanges.slice(0, 5).map((ch, idx) => (
            <span key={idx} className="inline-flex items-center gap-1">
              <span className="font-medium">{ch.label}</span>
              {idx < Math.min(data.appliedChanges.length, 5) - 1 && (
                <span className="text-neutral-400" aria-hidden="true">·</span>
              )}
            </span>
          ))}
        </div>
      )}

      {/* Real Browser Frame Rendering Live dreamclerk.com */}
      <div className="flex-1 min-h-0 p-3 overflow-auto flex flex-col">
        {loading ? (
          <div className={`flex-1 ${heightClass} flex flex-col items-center justify-center gap-2 text-xs text-neutral-600 bg-white rounded-lg border border-[#0a0a0a]/12`}>
            <Loader2 className="w-5 h-5 animate-spin text-[#fc5d15]" />
            <span>Rendering live dreamclerk.com landing page with your changes…</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900">
            {error}
          </div>
        ) : data ? (
          <div
            className={`flex-1 min-h-0 grid gap-3 ${
              compareMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {(compareMode === 'before' || compareMode === 'split') && (
              <div className="flex flex-col rounded-lg border border-[#0a0a0a]/18 bg-white overflow-hidden shadow-xs">
                <div className="px-3 py-2 bg-[#ece8de] border-b border-[#0a0a0a]/12 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold uppercase text-[10px] text-neutral-600 shrink-0">
                      Before (Live)
                    </span>
                    <span className="text-neutral-400">·</span>
                    <span className="truncate font-medium text-[#0a0a0a]">{data.pageTitleBefore}</span>
                  </div>
                  <span className="font-mono text-[10px] text-neutral-500 shrink-0">dreamclerk.com</span>
                </div>
                <div className="flex-1 bg-[#f4f1ea] flex justify-center overflow-auto">
                  <iframe
                    title="Dreamclerk Landing Page Before Changes"
                    sandbox=""
                    srcDoc={data.beforeHtml}
                    className={`${heightClass} bg-[#f4f1ea] border-0 ${
                      compareMode !== 'split' && device === 'mobile'
                        ? 'w-[390px] border-x border-[#0a0a0a]/15'
                        : 'w-full'
                    }`}
                  />
                </div>
              </div>
            )}

            {(compareMode === 'after' || compareMode === 'split') && (
              <div className="flex flex-col rounded-lg border-2 border-[#fc5d15]/60 bg-white overflow-hidden shadow-xs">
                <div className="px-3 py-2 bg-[#0a0a0a] text-[#f4f1ea] border-b border-[#0a0a0a]/12 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold uppercase text-[10px] text-[#fc5d15] shrink-0">
                      After Changes
                    </span>
                    <span className="text-[#f4f1ea]/40">·</span>
                    <span className="truncate font-medium">
                      {data.pageTitleAfter}
                      {titleChanged ? ' (Title Updated)' : ''}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-[#f4f1ea]/65 shrink-0 inline-flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    dreamclerk.com
                  </span>
                </div>
                <div className="flex-1 bg-[#f4f1ea] flex justify-center overflow-auto">
                  <iframe
                    title="Dreamclerk Landing Page After Changes"
                    sandbox=""
                    srcDoc={data.afterHtml}
                    className={`${heightClass} bg-[#f4f1ea] border-0 ${
                      compareMode !== 'split' && device === 'mobile'
                        ? 'w-[390px] border-x border-[#0a0a0a]/15'
                        : 'w-full'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const SAFETY_MODE_STORAGE_KEY = 'dreamclerk_seo_patch_safety_mode_v1';
const LAST_APPLIED_PREVIEW_KEY = 'dreamclerk_last_applied_seo_preview_v1';

export function saveLastAppliedSeoPreview(snapshot: AppliedSeoChangeSnapshot | null): void {
  try {
    if (!snapshot) {
      window.sessionStorage.removeItem(LAST_APPLIED_PREVIEW_KEY);
      return;
    }
    window.sessionStorage.setItem(LAST_APPLIED_PREVIEW_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage errors
  }
}

export function loadLastAppliedSeoPreview(): AppliedSeoChangeSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_APPLIED_PREVIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppliedSeoChangeSnapshot;
    if (parsed && Array.isArray(parsed.files)) return parsed;
  } catch {
    // ignore storage errors
  }
  return null;
}

interface ParsedDiffSummary {
  removedLines: string[];
  addedLines: string[];
  titleBefore?: string;
  titleAfter?: string;
  descBefore?: string;
  descAfter?: string;
  visibleBefore: string[];
  visibleAfter: string[];
}

function stripTagsToReadable(line: string): string {
  return line
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]{1,40}\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseUnifiedDiffForVisualPreview(unifiedDiff: string): ParsedDiffSummary {
  const lines = String(unifiedDiff || '').split('\n');
  const removedLines: string[] = [];
  const addedLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('@@')) continue;
    if (line.startsWith('-')) {
      const content = line.slice(1).trim();
      if (content) removedLines.push(content);
    } else if (line.startsWith('+')) {
      const content = line.slice(1).trim();
      if (content) addedLines.push(content);
    }
  }

  const extractTitle = (arr: string[]) => {
    for (const l of arr) {
      const m =
        l.match(/title\s*:\s*['"`]([^'"`]{4,140})['"`]/i) ||
        l.match(/<title>([^<]{4,140})<\/title>/i);
      if (m?.[1]) return m[1].trim();
    }
    return undefined;
  };
  const extractDesc = (arr: string[]) => {
    for (const l of arr) {
      const m =
        l.match(/description['"`]?\s*,\s*content\s*:\s*['"`]([^'"`]{10,260})['"`]/i) ||
        l.match(/content\s*:\s*['"`]([^'"`]{25,260})['"`]/i);
      if (m?.[1]) return m[1].trim();
    }
    return undefined;
  };

  const extractVisibleCopy = (arr: string[]) =>
    arr
      .filter((l) => /<(?:h[1-6]|p|a|li|span|dt|dd|button)\b/i.test(l))
      .map(stripTagsToReadable)
      .filter((txt) => txt.length >= 3)
      .slice(0, 8);

  return {
    removedLines,
    addedLines,
    titleBefore: extractTitle(removedLines),
    titleAfter: extractTitle(addedLines),
    descBefore: extractDesc(removedLines),
    descAfter: extractDesc(addedLines),
    visibleBefore: extractVisibleCopy(removedLines),
    visibleAfter: extractVisibleCopy(addedLines),
  };
}

function FileVisualPreviewPane({
  file,
  fingerprint,
}: {
  file: PreviewPatchFile;
  fingerprint: RepoDesignFingerprint;
}) {
  const parsed = useMemo(() => parseUnifiedDiffForVisualPreview(file.unifiedDiff), [file.unifiedDiff]);
  const isInvisible = file.category === 'invisible_seo';
  const hasSerpChange = Boolean(parsed.titleAfter || parsed.descAfter);
  const hasVisibleCopyChange = parsed.visibleAfter.length > 0 || parsed.visibleBefore.length > 0;

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#f4f1ea]/40">
      {/* Impact classification banner */}
      <div className="rounded-lg border border-[#0a0a0a]/12 bg-white p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0a0a0a]">
            <Eye className="w-4 h-4 text-[#fc5d15] shrink-0" />
            <span>
              {isInvisible
                ? 'Zero Visual Change on Landing Page (Invisible SEO / Head / Static Config)'
                : file.category === 'section_rename_copy'
                  ? 'In-Place Heading / Copy Rename (Exact Layout, Fonts & Colors Preserved)'
                  : 'Design-Matched Additive Section (Clones Existing Landing Page Classes)'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-neutral-600 tabular-nums">
            +{file.linesAdded} / -{file.linesRemoved} lines
          </span>
        </div>
        <p className="text-xs text-neutral-700 leading-relaxed">{file.description}</p>
      </div>

      {/* Live Google SERP Preview if Title or Meta Description changed */}
      {hasSerpChange && (
        <div className="rounded-lg border border-[#0a0a0a]/12 bg-white p-4 space-y-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
            Google Search Result Preview (Before → After)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-red-200 bg-red-50/40 p-3.5 space-y-1">
              <div className="text-[10px] font-mono uppercase font-semibold text-red-700">Before</div>
              <div className="text-[11px] text-neutral-500">https://www.dreamclerk.com</div>
              <div className="text-sm font-semibold text-neutral-800 leading-snug">
                {parsed.titleBefore || 'Unchanged title'}
              </div>
              {parsed.descBefore && (
                <p className="text-xs text-neutral-600 leading-relaxed">{parsed.descBefore}</p>
              )}
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1">
              <div className="text-[10px] font-mono uppercase font-semibold text-emerald-700">After</div>
              <div className="text-[11px] text-neutral-500">https://www.dreamclerk.com</div>
              <div className="text-sm font-semibold text-[#1a0dab] leading-snug">
                {parsed.titleAfter || parsed.titleBefore || 'Updated title'}
              </div>
              {(parsed.descAfter || parsed.descBefore) && (
                <p className="text-xs text-neutral-700 leading-relaxed">
                  {parsed.descAfter || parsed.descBefore}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Styled Dreamclerk Landing Page Copy / Section Preview when visible copy changes */}
      {!isInvisible && hasVisibleCopyChange && (
        <div className="rounded-lg border border-[#0a0a0a]/15 overflow-hidden">
          <div className="px-4 py-2.5 bg-[#ece8de] border-b border-[#0a0a0a]/10 flex items-center justify-between text-[11px] font-mono text-neutral-700">
            <span>Dreamclerk On-Page Visual Preview (Locked Palette &amp; Fonts)</span>
            <span>{fingerprint.fonts.slice(0, 2).join(' · ')}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#0a0a0a]/12 bg-[#f4f1ea]">
            <div className="p-4 space-y-2">
              <div className="text-[10px] font-mono uppercase font-semibold text-red-700">
                Before (Existing Copy)
              </div>
              {parsed.visibleBefore.length > 0 ? (
                parsed.visibleBefore.map((txt, i) => (
                  <div
                    key={i}
                    className="text-xs text-[#0a0a0a]/75 bg-white/70 border border-[#0a0a0a]/10 rounded-md px-3 py-2 line-through decoration-red-400/70"
                  >
                    {txt}
                  </div>
                ))
              ) : (
                <div className="text-xs text-neutral-500 italic">
                  Existing sections stay 100% untouched — strictly additive insertion.
                </div>
              )}
            </div>
            <div className="p-4 space-y-2">
              <div className="text-[10px] font-mono uppercase font-semibold text-emerald-700">
                After (Updated in Dreamclerk Theme)
              </div>
              {parsed.visibleAfter.map((txt, i) => (
                <div
                  key={i}
                  className="text-xs text-[#0a0a0a] bg-white border border-[#fc5d15]/35 rounded-md px-3 py-2 font-medium"
                >
                  {txt}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Exact Line-by-Line Before / After Summary */}
      <div className="rounded-lg border border-[#0a0a0a]/12 bg-white overflow-hidden">
        <div className="px-4 py-2.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex items-center justify-between text-[11px] font-mono text-[#0a0a0a] font-semibold">
          <span>Exact Changes in {file.path}</span>
          <span className="text-neutral-600 font-normal">
            {parsed.removedLines.length} removed · {parsed.addedLines.length} added
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#0a0a0a]/10 text-[11px] font-mono">
          <div className="p-3.5 space-y-1 bg-red-50/25 max-h-60 overflow-y-auto">
            <div className="text-[10px] uppercase font-bold text-red-700 mb-1.5">Removed</div>
            {parsed.removedLines.length === 0 ? (
              <div className="text-neutral-500 italic">None (pure addition)</div>
            ) : (
              parsed.removedLines.slice(0, 20).map((l, i) => (
                <div key={i} className="text-red-900 break-all bg-red-100/60 px-2 py-0.5 rounded">
                  - {l}
                </div>
              ))
            )}
          </div>
          <div className="p-3.5 space-y-1 bg-emerald-50/25 max-h-60 overflow-y-auto">
            <div className="text-[10px] uppercase font-bold text-emerald-700 mb-1.5">Added / Updated</div>
            {parsed.addedLines.length === 0 ? (
              <div className="text-neutral-500 italic">None</div>
            ) : (
              parsed.addedLines.slice(0, 20).map((l, i) => (
                <div key={i} className="text-emerald-950 break-all bg-emerald-100/60 px-2 py-0.5 rounded">
                  + {l}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const SAFETY_MODE_META: Record<
  SeoSafetyMode,
  { shortLabel: string; detail: string }
> = {
  structure_locked: {
    shortLabel: 'Structure-Locked + Rename/Add',
    detail:
      'Allows invisible SEO, in-place section heading renames, and strictly additive design-matched sections. Blocks deleting/restructuring existing layout, CSS edits, or off-palette styles.',
  },
  copy_and_meta_only: {
    shortLabel: 'Rename & Meta Only',
    detail:
      'Allows invisible SEO and in-place heading/copy/alt swaps only. Blocks adding or removing any JSX tags or sections.',
  },
  invisible_only: {
    shortLabel: 'Invisible SEO Only',
    detail:
      'Touches only <head> metadata, JSON-LD, robots.txt, llms.txt, _headers, and sitemap. Zero edits to visible landing page copy or JSX.',
  },
};

const CATEGORY_LABELS: Record<PatchChangeCategory, string> = {
  invisible_seo: 'Invisible SEO',
  section_rename_copy: 'In-Place Rename / Copy',
  design_matched_section: 'Design-Matched Additive',
  blocked: 'Blocked',
};

export function readStoredSafetyMode(): SeoSafetyMode {
  try {
    const val = window.localStorage.getItem(SAFETY_MODE_STORAGE_KEY);
    if (val === 'invisible_only' || val === 'copy_and_meta_only' || val === 'structure_locked') {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return 'structure_locked';
}

export function writeStoredSafetyMode(mode: SeoSafetyMode): void {
  try {
    window.localStorage.setItem(SAFETY_MODE_STORAGE_KEY, mode);
    window.dispatchEvent(new CustomEvent('dreamclerk:seo-safety-mode-change', { detail: mode }));
  } catch {
    // ignore
  }
}

export function useSeoDesignGuardrail() {
  const [safetyMode, setSafetyModeState] = useState<SeoSafetyMode>(() => readStoredSafetyMode());
  const [fingerprint, setFingerprint] = useState<RepoDesignFingerprint | null>(null);
  const [loadingFingerprint, setLoadingFingerprint] = useState(false);

  const setSafetyMode = (next: SeoSafetyMode) => {
    setSafetyModeState(next);
    writeStoredSafetyMode(next);
  };

  const fetchFingerprint = async (refresh = false) => {
    setLoadingFingerprint(true);
    try {
      const res = await apiFetch(
        `/api/seo-skills/design-fingerprint${refresh ? '?refresh=1' : ''}`
      );
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        fingerprint?: RepoDesignFingerprint;
      }>(res);
      if (res.ok && parsed.data?.fingerprint) {
        setFingerprint(parsed.data.fingerprint);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingFingerprint(false);
    }
  };

  useEffect(() => {
    fetchFingerprint(false);
    const onSync = (e: Event) => {
      const custom = e as CustomEvent<SeoSafetyMode>;
      if (custom.detail) setSafetyModeState(custom.detail);
    };
    window.addEventListener('dreamclerk:seo-safety-mode-change', onSync);
    return () => window.removeEventListener('dreamclerk:seo-safety-mode-change', onSync);
  }, []);

  return {
    safetyMode,
    setSafetyMode,
    fingerprint,
    loadingFingerprint,
    refreshFingerprint: () => fetchFingerprint(true),
  };
}

interface GuardrailBarProps {
  safetyMode: SeoSafetyMode;
  onChangeMode: (mode: SeoSafetyMode) => void;
  fingerprint: RepoDesignFingerprint | null;
  loadingFingerprint: boolean;
  onRefreshFingerprint: () => void;
}

export function SeoDesignGuardrailBar({
  safetyMode,
  onChangeMode,
  fingerprint,
  loadingFingerprint,
  onRefreshFingerprint,
}: GuardrailBarProps) {
  const modeInfo = SAFETY_MODE_META[safetyMode];

  return (
    <section className="border border-[#0a0a0a]/14 rounded-xl bg-white px-5 py-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Lock className="w-4 h-4 text-[#b8430d] shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0a0a0a]">
              <span>Landing Page Design-System &amp; Structure Lock</span>
              <span className="text-neutral-400" aria-hidden="true">·</span>
              <span className="font-mono font-normal text-neutral-600 tabular-nums">
                {fingerprint ? `${fingerprint.repo} (${fingerprint.branch})` : 'Scanning live repo…'}
              </span>
            </div>
            <p className="text-xs text-neutral-600 mt-0.5">{modeInfo.detail}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-[#0a0a0a]/14 bg-[#ece8de] p-0.5 text-xs font-medium">
            {(['structure_locked', 'copy_and_meta_only', 'invisible_only'] as SeoSafetyMode[]).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMode(m)}
                  className={`px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    safetyMode === m
                      ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                      : 'text-neutral-700 hover:text-[#0a0a0a]'
                  }`}
                >
                  {SAFETY_MODE_META[m].shortLabel}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            onClick={onRefreshFingerprint}
            disabled={loadingFingerprint}
            className="px-3 py-1.5 text-xs font-medium text-[#0a0a0a] bg-[#f4f1ea] border border-[#0a0a0a]/15 rounded-lg hover:bg-[#ece8de] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFingerprint ? 'animate-spin' : ''}`} />
            Refresh Profile
          </button>
        </div>
      </div>

      {fingerprint && (
        <div className="pt-2.5 border-t border-[#0a0a0a]/10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-600">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-[#0a0a0a]">Fonts Locked:</span>
            <span className="font-mono text-[#0a0a0a]">{fingerprint.fonts.join(', ')}</span>
          </div>
          <span className="text-neutral-300" aria-hidden="true">·</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-[#0a0a0a]">Palette Locked:</span>
            {fingerprint.paletteTokens.slice(0, 6).map((hex) => (
              <span key={hex} className="inline-flex items-center gap-1 font-mono text-[11px] text-neutral-700">
                <span
                  className="w-2.5 h-2.5 rounded-xs border border-[#0a0a0a]/25 inline-block shrink-0"
                  style={{ backgroundColor: hex }}
                />
                {hex}
              </span>
            ))}
          </div>
          <span className="text-neutral-300" aria-hidden="true">·</span>
          <div className="font-mono text-[11px] text-neutral-600 tabular-nums">
            {fingerprint.protectedPaths.length} CSS/config/header files read-only
          </div>
        </div>
      )}
    </section>
  );
}

interface PreviewModalProps {
  preview: StagedPreviewResponse | null;
  committing: boolean;
  readOnly?: boolean;
  appliedCommitUrl?: string;
  onClose: () => void;
  onConfirmPush: (opts: {
    patchToken: string;
    selectedPaths: string[];
    deliveryMode: PushDeliveryMode;
  }) => void;
}

export function SeoPatchPreviewModal({
  preview,
  committing,
  readOnly = false,
  appliedCommitUrl,
  onClose,
  onConfirmPush,
}: PreviewModalProps) {
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'files' | 'blocked'>('files');
  const [viewMode, setViewMode] = useState<'landing' | 'visual' | 'diff'>('landing');
  const [activeFilePath, setActiveFilePath] = useState<string>('');
  const [deliveryMode, setDeliveryMode] = useState<PushDeliveryMode>('direct_main');
  const [copiedRuleIdx, setCopiedRuleIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!preview) return;
    const defaults = preview.files.filter((f) => f.selectedByDefault).map((f) => f.path);
    setSelectedPaths(defaults);
    setActiveFilePath(preview.files[0]?.path || '');
    setActiveTab(preview.files.length > 0 ? 'files' : preview.blockedEdits.length > 0 ? 'blocked' : 'files');
    setViewMode('landing');
    setDeliveryMode('direct_main');
  }, [preview]);

  const activeFile = useMemo(
    () => preview?.files.find((f) => f.path === activeFilePath) || preview?.files[0] || null,
    [preview, activeFilePath]
  );

  const selectedTotals = useMemo(() => {
    if (!preview) return { files: 0, added: 0, removed: 0 };
    const chosen = preview.files.filter((f) => selectedPaths.includes(f.path));
    return {
      files: chosen.length,
      added: chosen.reduce((acc, f) => acc + f.linesAdded, 0),
      removed: chosen.reduce((acc, f) => acc + f.linesRemoved, 0),
    };
  }, [preview, selectedPaths]);

  if (!preview) return null;

  const toggleFile = (filePath: string) => {
    setSelectedPaths((prev) =>
      prev.includes(filePath) ? prev.filter((p) => p !== filePath) : [...prev, filePath]
    );
  };

  const handleCopySafeNote = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRuleIdx(idx);
      setTimeout(() => setCopiedRuleIdx(null), 1600);
    } catch {
      // ignore
    }
  };

  const diffLines = activeFile ? activeFile.unifiedDiff.split('\n') : [];

  return (
    <div className="fixed inset-0 z-50 bg-[#0a0a0a]/65 flex items-center justify-center p-4">
      <div className="bg-[#f4f1ea] border border-[#0a0a0a]/20 rounded-xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="bg-[#0a0a0a] text-[#f4f1ea] px-5 py-4 flex items-center justify-between gap-4 border-b border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#f4f1ea]/75 font-mono">
              <ShieldCheck className="w-4 h-4 text-[#fc5d15] shrink-0" />
              <span>{readOnly ? 'Applied Changes Preview (Committed)' : 'Pre-Commit Safety & Change Preview'}</span>
              <span aria-hidden="true">·</span>
              <span>{preview.repo} ({preview.branch})</span>
              <span aria-hidden="true">·</span>
              <span>{SAFETY_MODE_META[preview.mode].shortLabel}</span>
            </div>
            <h2 className="text-base font-semibold text-[#f4f1ea] mt-1 truncate">
              {preview.skillLabel || 'Design-Locked SEO Audit Patch Review'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={committing}
            aria-label="Close diff preview"
            className="p-2 rounded-lg text-[#f4f1ea]/75 hover:text-[#f4f1ea] hover:bg-white/10 transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Guardrail Summary Strip */}
        <div className="bg-white border-b border-[#0a0a0a]/12 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-neutral-700">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#16a34a]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="tabular-nums">{preview.files.length} Verified File Diff(s)</span>
            </span>
            <span className="text-neutral-300" aria-hidden="true">·</span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                preview.blockedEdits.length > 0 ? 'text-[#d97706]' : 'text-neutral-600'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{preview.blockedEdits.length} Unsafe Layout/Style Edit(s) Auto-Blocked</span>
            </span>
          </div>

          <div className="font-mono text-[11px] text-neutral-500">
            Fonts Locked: {preview.designFingerprint.fonts.slice(0, 3).join(', ')}
          </div>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Navigation Rail */}
          <aside className="w-full lg:w-80 shrink-0 bg-[#ece8de] border-b lg:border-b-0 lg:border-r border-[#0a0a0a]/12 flex flex-col overflow-hidden">
            <div className="p-2.5 border-b border-[#0a0a0a]/10 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('files')}
                className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'files'
                    ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                    : 'text-neutral-700 hover:text-[#0a0a0a]'
                }`}
              >
                Verified Files ({preview.files.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('blocked')}
                className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'blocked'
                    ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                    : 'text-neutral-700 hover:text-[#0a0a0a]'
                }`}
              >
                Blocked ({preview.blockedEdits.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#0a0a0a]/10">
              {activeTab === 'files' ? (
                preview.files.length === 0 ? (
                  <div className="p-4 text-xs text-neutral-600 space-y-2">
                    <p className="font-semibold text-[#0a0a0a]">No pending file diffs to commit.</p>
                    <p>
                      Either all checked SEO files are already identical on{' '}
                      <code className="font-mono">{preview.branch}</code>, or proposed layout edits
                      were blocked by the structural guardrail.
                    </p>
                  </div>
                ) : (
                  preview.files.map((file) => {
                    const isChecked = selectedPaths.includes(file.path);
                    const isActive = activeFile?.path === file.path;
                    return (
                      <div
                        key={file.path}
                        className={`px-3.5 py-3 flex items-start gap-2.5 cursor-pointer transition-colors ${
                          isActive ? 'bg-white' : 'hover:bg-white/60'
                        }`}
                        onClick={() => setActiveFilePath(file.path)}
                      >
                        {!readOnly && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              e.stopPropagation();
                              toggleFile(file.path);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="mt-0.5 accent-[#fc5d15] cursor-pointer shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-xs font-semibold text-[#0a0a0a] truncate">
                            {file.path}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-600 tabular-nums">
                            <span>{CATEGORY_LABELS[file.category]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#16a34a] font-mono">+{file.linesAdded}</span>
                            <span className="text-[#dc2626] font-mono">-{file.linesRemoved}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )
              ) : preview.blockedEdits.length === 0 ? (
                <div className="p-4 text-xs text-neutral-600">
                  Zero edits were rejected. Every proposed hunk satisfied all 4 structural and
                  design-system guardrails.
                </div>
              ) : (
                preview.blockedEdits.map((blk, idx) => (
                  <div key={`${blk.path}-${idx}`} className="p-3.5 space-y-1.5 bg-white/70">
                    <div className="font-mono text-[11px] font-semibold text-[#dc2626] truncate">
                      {blk.path}
                    </div>
                    <div className="text-xs font-medium text-[#0a0a0a]">{blk.description}</div>
                    <div className="font-mono text-[10px] text-neutral-500">{blk.ruleCode}</div>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Right Inspection Canvas */}
          <div className="flex-1 min-w-0 bg-white flex flex-col overflow-hidden">
            {activeTab === 'files' && activeFile ? (
              <>
                <div className="px-5 py-3.5 border-b border-[#0a0a0a]/12 space-y-2 bg-[#f4f1ea]/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCode2 className="w-4 h-4 text-[#b8430d] shrink-0" />
                      <span className="font-mono text-xs font-semibold text-[#0a0a0a] truncate">
                        {activeFile.path}
                      </span>
                      <span className="text-neutral-300" aria-hidden="true">·</span>
                      <span className="text-xs text-neutral-600">
                        {CATEGORY_LABELS[activeFile.category]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="inline-flex items-center rounded-md border border-[#0a0a0a]/15 bg-white p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setViewMode('landing')}
                          className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                            viewMode === 'landing'
                              ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                              : 'text-neutral-700 hover:text-[#0a0a0a]'
                          }`}
                        >
                          <Globe className="w-3 h-3" />
                          Landing Page
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('visual')}
                          className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                            viewMode === 'visual'
                              ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                              : 'text-neutral-700 hover:text-[#0a0a0a]'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          Before / After
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('diff')}
                          className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                            viewMode === 'diff'
                              ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                              : 'text-neutral-700 hover:text-[#0a0a0a]'
                          }`}
                        >
                          <Code2 className="w-3 h-3" />
                          Code Diff
                        </button>
                      </div>
                      <div className="font-mono text-xs tabular-nums flex items-center gap-2 shrink-0">
                        <span className="text-[#16a34a] font-semibold">+{activeFile.linesAdded}</span>
                        <span className="text-[#dc2626] font-semibold">-{activeFile.linesRemoved}</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-neutral-700">{activeFile.description}</p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#16a34a]">
                    {activeFile.guardrailsPassed.map((g, i) => (
                      <span key={i} className="inline-flex items-center gap-1">
                        <Check className="w-3 h-3 shrink-0" />
                        <span>{g}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {viewMode === 'landing' ? (
                  <LiveLandingPagePreviewPane
                    patchToken={readOnly ? undefined : preview.patchToken}
                    files={preview.files}
                    selectedPaths={readOnly ? undefined : selectedPaths}
                  />
                ) : viewMode === 'visual' ? (
                  <FileVisualPreviewPane
                    file={activeFile}
                    fingerprint={preview.designFingerprint}
                  />
                ) : (
                  /* Unified Monospace Diff View */
                  <div className="flex-1 overflow-auto bg-[#0f1115] text-[#e5e7eb] font-mono text-[12px] leading-5 p-3">
                    {diffLines.map((line, idx) => {
                      const isHeader = line.startsWith('---') || line.startsWith('+++');
                      const isHunk = line.startsWith('@@');
                      const isAdd = !isHeader && line.startsWith('+');
                      const isDel = !isHeader && line.startsWith('-');
                      return (
                        <div
                          key={idx}
                          className={`px-2 whitespace-pre-wrap break-all ${
                            isHunk
                              ? 'text-[#fbbf24] bg-white/5 py-0.5 my-1'
                              : isHeader
                                ? 'text-neutral-400 font-semibold'
                                : isAdd
                                  ? 'bg-[#16a34a]/20 text-[#bbf7d0]'
                                  : isDel
                                    ? 'bg-[#dc2626]/22 text-[#fecaca]'
                                    : 'text-neutral-300'
                          }`}
                        >
                          {line || ' '}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : activeTab === 'blocked' && preview.blockedEdits.length > 0 ? (
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#0a0a0a]">
                    Guardrail-Blocked Edits (Prevented Automatically)
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    The 4-layer server validator rejected these edits so your landing page layout,
                    fonts, and color palette remain untouched.
                  </p>
                </div>
                <div className="divide-y divide-[#0a0a0a]/12 border border-[#0a0a0a]/14 rounded-lg overflow-hidden">
                  {preview.blockedEdits.map((blk, idx) => (
                    <div key={`${blk.path}-${idx}`} className="p-4 space-y-2 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono text-xs font-semibold text-[#0a0a0a]">
                          {blk.path}
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[#dc2626]">
                          {blk.ruleCode}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#0a0a0a]">{blk.description}</p>
                      <p className="text-xs text-[#b91c1c]">{blk.reason}</p>
                      <div className="pt-1 flex items-start justify-between gap-3 text-xs text-neutral-700 bg-[#f4f1ea] rounded-md px-3 py-2 border border-[#0a0a0a]/10">
                        <span>
                          <strong className="text-[#0a0a0a]">Safe Alternative:</strong>{' '}
                          {blk.safeAlternative}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopySafeNote(blk.safeAlternative, idx)}
                          className="text-xs font-medium text-[#0a0a0a] hover:text-[#b8430d] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          {copiedRuleIdx === idx ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#16a34a]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Note
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-lg mx-auto space-y-3">
                <CheckCircle2 className="w-8 h-8 text-[#16a34a]" />
                <h3 className="text-sm font-semibold text-[#0a0a0a]">
                  Your Live Repository Is Already Clean &amp; Aligned
                </h3>
                <p className="text-xs text-neutral-600">
                  No new safe file changes were needed on <code className="font-mono">{preview.branch}</code>.
                </p>
                {preview.auditPatchNotes.length > 0 && (
                  <div className="w-full text-left bg-[#f4f1ea] border border-[#0a0a0a]/12 rounded-lg p-3 text-[11px] font-mono text-neutral-700 space-y-1">
                    {preview.auditPatchNotes.slice(0, 5).map((n, i) => (
                      <div key={i}>• {n}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="bg-[#ece8de] border-t border-[#0a0a0a]/15 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {readOnly ? (
            <>
              <div className="text-xs text-neutral-700 font-mono tabular-nums">
                {preview.files.length} committed file(s) preserved in change history
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {appliedCommitUrl && (
                  <a
                    href={appliedCommitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 text-xs font-semibold text-[#0a0a0a] bg-white border border-[#0a0a0a]/18 rounded-lg hover:bg-[#f4f1ea] inline-flex items-center gap-1.5"
                  >
                    View on GitHub
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-[#f4f1ea] bg-[#0a0a0a] hover:bg-[#1c1c1c] rounded-lg transition-colors whitespace-nowrap"
                >
                  Close Preview
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center rounded-lg border border-[#0a0a0a]/15 bg-white p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('direct_main')}
                    className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      deliveryMode === 'direct_main'
                        ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    Atomic Commit to Main
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('pull_request')}
                    className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                      deliveryMode === 'pull_request'
                        ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    <GitPullRequest className="w-3.5 h-3.5" />
                    Open Preview Pull Request
                  </button>
                </div>

                <div className="text-xs text-neutral-700 font-mono tabular-nums">
                  {selectedTotals.files} file(s) selected ·{' '}
                  <span className="text-[#16a34a]">+{selectedTotals.added}</span> /{' '}
                  <span className="text-[#dc2626]">-{selectedTotals.removed}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={committing}
                  className="px-4 py-2 text-xs font-semibold text-[#0a0a0a] bg-white border border-[#0a0a0a]/18 rounded-lg hover:bg-[#f4f1ea] transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={committing || selectedTotals.files === 0}
                  onClick={() =>
                    onConfirmPush({
                      patchToken: preview.patchToken,
                      selectedPaths,
                      deliveryMode,
                    })
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                >
                  {committing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {deliveryMode === 'pull_request' ? 'Opening Preview PR…' : 'Committing to Main…'}
                    </>
                  ) : deliveryMode === 'pull_request' ? (
                    <>
                      <GitPullRequest className="w-3.5 h-3.5" />
                      Approve &amp; Open Preview PR
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Approve &amp; Commit to Main
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Persistent post-commit preview panel kept on screen so the user can always inspect
 * exactly what files & lines were changed after approving a GitHub commit or Preview PR.
 */
export function AppliedSeoChangesPreviewCard({
  snapshot,
  onOpenFullModal,
  onDismiss,
}: {
  snapshot: AppliedSeoChangeSnapshot | null;
  onOpenFullModal: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [cardMode, setCardMode] = useState<'landing' | 'files'>('landing');
  const [activeIdx, setActiveIdx] = useState(0);

  if (!snapshot || snapshot.files.length === 0) return null;
  const activeFile = snapshot.files[Math.min(activeIdx, snapshot.files.length - 1)];

  return (
    <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
      <div className="px-5 py-3.5 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <Globe className="w-4 h-4 text-[#fc5d15] shrink-0" />
            <span>
              Landing Page Change Preview ({snapshot.files.length} file
              {snapshot.files.length === 1 ? '' : 's'})
            </span>
            <span className="text-[#f4f1ea]/40" aria-hidden="true">·</span>
            <span className="font-mono text-[11px] text-[#f4f1ea]/75">
              {snapshot.deliveryMode === 'pull_request' ? 'Preview PR' : `Committed to ${snapshot.branch}`}
            </span>
          </div>
          <p className="text-[11px] text-[#f4f1ea]/70 mt-0.5 truncate">
            {snapshot.skillLabel} · {new Date(snapshot.appliedAt).toLocaleTimeString()}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-md bg-white/10 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setCardMode('landing');
                setExpanded(true);
              }}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                cardMode === 'landing' ? 'bg-[#f4f1ea] text-[#0a0a0a]' : 'text-[#f4f1ea]/80 hover:text-white'
              }`}
            >
              <Globe className="w-3 h-3" />
              Landing Page
            </button>
            <button
              type="button"
              onClick={() => {
                setCardMode('files');
                setExpanded(true);
              }}
              className={`px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                cardMode === 'files' ? 'bg-[#f4f1ea] text-[#0a0a0a]' : 'text-[#f4f1ea]/80 hover:text-white'
              }`}
            >
              <FileCode2 className="w-3 h-3" />
              Changed Files
            </button>
          </div>
          {(snapshot.prUrl || snapshot.commitUrl) && (
            <a
              href={snapshot.prUrl || snapshot.commitUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 text-[11px] font-semibold text-[#f4f1ea] bg-white/10 hover:bg-white/20 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
            >
              GitHub
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button
            type="button"
            onClick={onOpenFullModal}
            className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-md inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Eye className="w-3 h-3" />
            Full Preview
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Collapse applied preview' : 'Expand applied preview'}
            className="p-1.5 rounded-md text-[#f4f1ea]/80 hover:bg-white/10"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss applied preview"
            className="p-1.5 rounded-md text-[#f4f1ea]/70 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded &&
        (cardMode === 'landing' ? (
          <LiveLandingPagePreviewPane files={snapshot.files} heightClass="h-[420px]" />
        ) : (
          <div className="divide-y divide-[#0a0a0a]/10">
            {/* File Tabs */}
            <div className="px-4 py-2.5 bg-[#ece8de]/70 flex flex-wrap items-center gap-1.5">
              {snapshot.files.map((f, idx) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors inline-flex items-center gap-1.5 ${
                    idx === activeIdx
                      ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                      : 'bg-white text-[#0a0a0a] border border-[#0a0a0a]/12 hover:bg-[#f4f1ea]'
                  }`}
                >
                  <span>{f.path}</span>
                  <span className="text-[#16a34a]">+{f.linesAdded}</span>
                  <span className="text-[#dc2626]">-{f.linesRemoved}</span>
                </button>
              ))}
            </div>

            {/* Visual Summary of Selected Applied File */}
            {activeFile && (
              <FileVisualPreviewPane
                file={activeFile}
                fingerprint={snapshot.designFingerprint}
              />
            )}
          </div>
        ))}
    </section>
  );
}
