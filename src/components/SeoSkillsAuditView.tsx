import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { SiteProfile, StudioSeedTopic } from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { ClaudeSeoSkillView } from './ClaudeSeoSkillView';
import { ConfirmModal } from './ConfirmModal';
import {
  AppliedSeoChangesPreviewCard,
  SeoDesignGuardrailBar,
  SeoPatchPreviewModal,
  loadLastAppliedSeoPreview,
  saveLastAppliedSeoPreview,
  useSeoDesignGuardrail,
  type AppliedSeoChangeSnapshot,
  type CommitPreviewResponse,
  type PushDeliveryMode,
  type StagedPreviewResponse,
} from './SeoDesignGuardrailModal';
import {
  FindingAlternativesDrawer,
  SeoSkillChatPanel,
  type SeoSkillAlternative,
  type SeoSkillAuditContext,
} from './SeoSkillAdvisorPanel';

interface SeoSkillsAuditViewProps {
  site: SiteProfile | null;
  onSendToEngine: (seed: StudioSeedTopic) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

interface IllyismSkillOption {
  id: string;
  label: string;
  category: string;
  summary: string;
}

const ILLYISM_SKILLS: IllyismSkillOption[] = [
  {
    id: 'seo-roast',
    label: 'SEO Roast',
    category: 'Technical & Audit',
    summary: 'Brutal technical, noindex, sitemap, and CTR audit across dreamclerk.com.',
  },
  {
    id: 'seo-autopilot',
    label: 'SEO Autopilot',
    category: 'Technical & Audit',
    summary: 'Daily highest-leverage PR-ready technical fixes and traffic tasks.',
  },
  {
    id: 'internal-linking',
    label: 'Internal Linking',
    category: 'Technical & Audit',
    summary: 'Rescue orphan city/role pages & build high-authority internal link hubs.',
  },
  {
    id: 'unslop-seo',
    label: 'Unslop SEO',
    category: 'Content & Proof',
    summary: 'Strip generic AI filler and inject concrete Dreamclerk proof & benchmarks.',
  },
  {
    id: 'seo-title-optimization',
    label: 'Title & H1 CTR',
    category: 'On-Page & CTR',
    summary: 'Rewrite meta titles, H1s, and descriptions to boost Google SERP clicks.',
  },
  {
    id: 'blog-refresher',
    label: 'Blog Refresher',
    category: 'Content & Proof',
    summary: 'Spot aging articles needing 2026 freshness updates, tables, and FAQs.',
  },
  {
    id: 'vs-and-alternatives',
    label: 'VS & Alternatives',
    category: 'Conversion & BOFU',
    summary: 'Build bottom-of-funnel comparison pages (Dreamclerk vs Internshala/Forage).',
  },
  {
    id: 'ai-seo-report',
    label: 'AI Search & GEO',
    category: 'GEO & AI Search',
    summary: 'Audit ChatGPT, Perplexity, Claude & Gemini crawlability + llms.txt.',
  },
  {
    id: 'blitz-seo',
    label: 'Blitz SEO (30-Day)',
    category: 'Growth Strategy',
    summary: '30-day sprint to dominate money pages like /internship-tracks.',
  },
  {
    id: 'proof-kb',
    label: 'Proof Knowledge Base',
    category: 'Content & Proof',
    summary: 'Package verifiable Dreamclerk sprint deliverables & /verify evidence.',
  },
  {
    id: 'content-coverage',
    label: 'Content Coverage',
    category: 'Growth Strategy',
    summary: 'Find missing topical clusters across 19 roles and 28 Indian cities.',
  },
  {
    id: 'reddit-serp',
    label: 'Reddit SERP Hijack',
    category: 'Distribution',
    summary: 'Capture Indian student & fresher questions ranking on Reddit/Quora SERPs.',
  },
];

interface ShippableFix {
  priority: string;
  area: string;
  issue: string;
  exactFix: string;
  impact: string;
  autoFixable?: boolean;
}

interface RewriteItem {
  page: string;
  current: string;
  recommended: string;
}

interface ContentOpportunity {
  title: string;
  primaryKeyword: string;
  angle: string;
}

interface IllyismRunResult {
  skillId: string;
  skillLabel: string;
  skillCategory: string;
  deliverable: string;
  provider?: string;
  score: number;
  verdict: string;
  telemetry: {
    targetUrl: string;
    httpStatus: number;
    title: string;
    metaDescription: string;
    h1: string;
    internalLinksCount: number;
    sitemapTotalUrls: number;
    sitemapBlogCount: number;
    sitemapInternshipCount: number;
    totalPlatformPages: number;
    internshipPagesBlockedByNoindex: number;
    robotsHasSitemap: boolean;
    llmsTxtLive: boolean;
    supabasePublishedBlogs: number;
    supabaseUnpublishedBlogs: number;
  };
  alreadyImplemented?: string[];
  shippableFixes: ShippableFix[];
  rewrites: RewriteItem[];
  contentOpportunities: ContentOpportunity[];
  auditedAt: string;
}

interface ImplementFixResult {
  success?: boolean;
  committed?: boolean;
  message?: string;
  error?: string;
  needsWritePermission?: boolean;
  commitUrl?: string;
  commitSha?: string;
  committedFiles?: Array<{ path: string; commitUrl: string }>;
  structuralChanges?: string[];
  skippedUnchanged?: string[];
  auditPatchNotes?: string[];
  cronWorkflowResult?: { ok: boolean; commitUrl?: string; path: string; message: string };
  pendingFiles?: Array<{ path: string; editUrl: string }>;
  publishedSlugs?: string[];
  indexNow?: {
    submitted: number;
    batches: number;
    statuses: number[];
    accepted?: boolean;
    diagnostic?: string;
  };
}

export const SeoSkillsAuditView: React.FC<SeoSkillsAuditViewProps> = ({
  site,
  onSendToEngine,
  onNotify,
}) => {
  const [engineTab, setEngineTab] = useState<'illyism' | 'claude'>('illyism');
  const [selectedSkill, setSelectedSkill] = useState<string>('seo-roast');
  const [targetUrl, setTargetUrl] = useState<string>(
    site?.domain || 'https://www.dreamclerk.com'
  );
  const [runningSkill, setRunningSkill] = useState(false);
  const [skillResult, setSkillResult] = useState<IllyismRunResult | null>(null);

  // Unified 1-click overall platform fix options (pushed in ONE single atomic commit)
  const [fixStructuralSeo, setFixStructuralSeo] = useState(true);
  const [fixIndexingAndSitemap, setFixIndexingAndSitemap] = useState(true);
  const [fixRobotsAndLlms, setFixRobotsAndLlms] = useState(true);
  const [publishUnpublished, setPublishUnpublished] = useState(true);
  const [installGithubCron, setInstallGithubCron] = useState(false);
  const [implementingFix, setImplementingFix] = useState(false);
  const [fixResult, setFixResult] = useState<ImplementFixResult | null>(null);
  const [loadingLatestCommit, setLoadingLatestCommit] = useState(false);
  const [revertingCommit, setRevertingCommit] = useState(false);
  const [confirmRollbackCommit, setConfirmRollbackCommit] = useState<{
    repo: string;
    branch: string;
    sha: string;
    shortSha: string;
    message: string;
    date: string;
    parentSha: string;
  } | null>(null);
  const [stagedPreview, setStagedPreview] = useState<StagedPreviewResponse | null>(null);
  const [committingPreview, setCommittingPreview] = useState(false);

  const {
    safetyMode,
    setSafetyMode,
    fingerprint,
    loadingFingerprint,
    refreshFingerprint,
  } = useSeoDesignGuardrail();

  const activeAbortRef = useRef<AbortController | null>(null);

  const handleStopNow = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setRunningSkill(false);
    setImplementingFix(false);
    onNotify('info', 'Stopped running SEO task');
  };

  const handleRunSkill = async (skillOverride?: string) => {
    const skillId = skillOverride || selectedSkill;
    if (skillOverride) setSelectedSkill(skillOverride);
    if (activeAbortRef.current) activeAbortRef.current.abort();
    const ctrl = new AbortController();
    activeAbortRef.current = ctrl;
    setRunningSkill(true);
    try {
      const res = await apiFetch('/api/seo-skills/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skillId,
          url: targetUrl.trim() || 'https://www.dreamclerk.com',
          safetyMode,
        }),
        signal: ctrl.signal,
      });
      const parsed = await parseJsonSafe<IllyismRunResult & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'SEO Skill audit failed.');
      }
      setSkillResult(parsed.data);
      onNotify(
        'success',
        `Completed ${parsed.data.skillLabel}`,
        `Score ${parsed.data.score}/100 · ${parsed.data.shippableFixes.length} net-new unimplemented fixes found.`
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      onNotify(
        'error',
        'SEO Skill audit failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setRunningSkill(false);
      activeAbortRef.current = null;
    }
  };

  const [pendingFixSelection, setPendingFixSelection] = useState<{
    onlyFixes?: ShippableFix[];
    onlyRewrites?: RewriteItem[];
    all?: boolean;
  } | null>(null);
  const [lastAppliedPreview, setLastAppliedPreview] = useState<AppliedSeoChangeSnapshot | null>(
    () => loadLastAppliedSeoPreview()
  );
  const [inspectAppliedModal, setInspectAppliedModal] = useState(false);
  const [openFixAdvisorIdx, setOpenFixAdvisorIdx] = useState<number | null>(null);
  const [openRewriteAdvisorIdx, setOpenRewriteAdvisorIdx] = useState<number | null>(null);

  const handleApplySkillAlternative = (
    alt: SeoSkillAlternative,
    sourceFix?: ShippableFix,
    sourceRewrite?: RewriteItem
  ) => {
    const wantsRewrite =
      Boolean(sourceRewrite) ||
      alt.changeKind === 'title' ||
      alt.changeKind === 'meta_description' ||
      alt.changeKind === 'heading_or_copy';
    const customFix: ShippableFix = {
      priority: sourceFix?.priority || 'P1',
      area: sourceFix?.area || alt.changeKind,
      issue: sourceFix ? `${sourceFix.issue} — ${alt.label}` : `Custom Wording: ${alt.label}`,
      exactFix: `${alt.exactFix} Exact wording: "${alt.wording}"`,
      impact: alt.whyItWorks || sourceFix?.impact || 'Custom alternative selected for preview',
    };
    const customRewrite: RewriteItem[] = wantsRewrite
      ? [
          {
            page: sourceRewrite?.page || alt.targetPage || '/',
            current: sourceRewrite?.current || alt.currentText || '',
            recommended: alt.wording,
          },
        ]
      : [];
    void handleImplementOverallFix({
      onlyFixes: [customFix],
      onlyRewrites: customRewrite,
    });
  };

  const handleImplementOverallFix = async (opts?: {
    onlyFixes?: ShippableFix[];
    onlyRewrites?: RewriteItem[];
  }) => {
    if (activeAbortRef.current) activeAbortRef.current.abort();
    const ctrl = new AbortController();
    activeAbortRef.current = ctrl;
    setImplementingFix(true);
    setFixResult(null);
    const fixesToSend = opts?.onlyFixes ?? skillResult?.shippableFixes ?? [];
    const rewritesToSend = opts?.onlyRewrites ?? skillResult?.rewrites ?? [];
    setPendingFixSelection(opts ? opts : { all: true });
    try {
      const res = await apiFetch('/api/seo-skills/preview-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixStructuralSeo,
          fixIndexingAndSitemap,
          fixRobotsAndLlms,
          publishUnpublished,
          installGithubCron,
          auditFixes: fixesToSend,
          auditRewrites: rewritesToSend,
          skillLabel: skillResult?.skillLabel || 'Platform Structural SEO',
          targetUrl: targetUrl.trim() || 'https://www.dreamclerk.com',
          safetyMode,
        }),
        signal: ctrl.signal,
      });
      const parsed = await parseJsonSafe<StagedPreviewResponse>(res);
      const data = parsed.data;
      if (!res.ok || !data || !data.ok) {
        const msg = data?.error || parsed.rawSnippet || `Diff preview failed (HTTP ${res.status}).`;
        setFixResult({ error: msg });
        onNotify('error', 'Could not prepare SEO diff preview', msg);
        return;
      }
      setStagedPreview(data);
      onNotify(
        'info',
        `Diff preview ready (${data.files.length} file${data.files.length === 1 ? '' : 's'})`,
        data.blockedEdits.length > 0
          ? `${data.blockedEdits.length} unsafe layout/style edit(s) were automatically blocked by guardrails.`
          : 'Inspect every line below before approving the push to GitHub.'
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setFixResult({ error: msg });
      onNotify('error', 'Overall platform fix preview failed', msg);
    } finally {
      setImplementingFix(false);
      activeAbortRef.current = null;
    }
  };

  const handleConfirmStagedPush = async (opts: {
    patchToken: string;
    selectedPaths: string[];
    deliveryMode: PushDeliveryMode;
  }) => {
    setCommittingPreview(true);
    try {
      const res = await apiFetch('/api/seo-skills/commit-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patchToken: opts.patchToken,
          selectedPaths: opts.selectedPaths,
          deliveryMode: opts.deliveryMode,
          publishUnpublished,
          installGithubCron,
        }),
      });
      const parsed = await parseJsonSafe<CommitPreviewResponse>(res);
      const data = parsed.data;
      if (!res.ok || !data) {
        const msg = data?.error || parsed.rawSnippet || `GitHub push failed (HTTP ${res.status}).`;
        if (res.status === 410) {
          setStagedPreview(null);
          setPendingFixSelection(null);
        }
        setFixResult({
          error: msg,
          needsWritePermission: Boolean(data?.needsWritePermission),
          pendingFiles: Array.isArray(data?.pendingFiles) ? data?.pendingFiles : undefined,
        });
        onNotify('error', res.status === 410 ? 'Diff preview expired' : 'GitHub commit needs attention', msg);
        return;
      }
      setFixResult(data as ImplementFixResult);
      const activeSnapshotSource = stagedPreview;
      setStagedPreview(null);
      const committedCount = data.committedFiles?.length || 0;
      const didPushOrPr = committedCount > 0 || Boolean(data.prUrl);
      if (didPushOrPr && activeSnapshotSource) {
        const committedPathSet = new Set(
          (data.committedFiles || []).map((f) => f.path).length > 0
            ? (data.committedFiles || []).map((f) => f.path)
            : opts.selectedPaths
        );
        const appliedFiles = activeSnapshotSource.files.filter((f) => committedPathSet.has(f.path));
        if (appliedFiles.length > 0) {
          const snapshot: AppliedSeoChangeSnapshot = {
            id: `applied_${Date.now().toString(36)}`,
            appliedAt: new Date().toISOString(),
            skillLabel: activeSnapshotSource.skillLabel,
            repo: activeSnapshotSource.repo,
            branch: activeSnapshotSource.branch,
            mode: activeSnapshotSource.mode,
            deliveryMode: opts.deliveryMode,
            commitUrl: data.commitUrl,
            prUrl: data.prUrl,
            designFingerprint: activeSnapshotSource.designFingerprint,
            files: appliedFiles,
            blockedEdits: activeSnapshotSource.blockedEdits,
          };
          setLastAppliedPreview(snapshot);
          saveLastAppliedSeoPreview(snapshot);
        }
      }
      if (didPushOrPr && pendingFixSelection) {
        setSkillResult((prev) => {
          if (!prev) return prev;
          if (pendingFixSelection.all) {
            return { ...prev, shippableFixes: [], rewrites: [] };
          }
          const solvedFixIssues = new Set((pendingFixSelection.onlyFixes || []).map((f) => f.issue));
          const solvedRewriteRecs = new Set(
            (pendingFixSelection.onlyRewrites || []).map((r) => `${r.page}::${r.recommended}`)
          );
          return {
            ...prev,
            shippableFixes: prev.shippableFixes.filter((f) => !solvedFixIssues.has(f.issue)),
            rewrites: prev.rewrites.filter((r) => !solvedRewriteRecs.has(`${r.page}::${r.recommended}`)),
          };
        });
      }
      setPendingFixSelection(null);
      if (opts.deliveryMode === 'pull_request' && data.prUrl) {
        onNotify(
          'success',
          `Opened Preview Pull Request (${committedCount} file${committedCount === 1 ? '' : 's'})`,
          data.message || 'Review the Cloudflare Pages preview build before merging to main.'
        );
      } else if (committedCount > 0) {
        onNotify(
          'success',
          `Committed ${committedCount} design-locked file(s) to GitHub!`,
          data.message || 'Pushed verified SEO fixes without altering landing page structure.'
        );
      } else {
        onNotify(
          'info',
          'No new GitHub file diffs pushed',
          data.message || 'Checked files already match main.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFixResult({ error: msg });
      onNotify('error', 'GitHub push failed', msg);
    } finally {
      setCommittingPreview(false);
    }
  };

  const handleOpenRollbackLastCommit = async () => {
    setLoadingLatestCommit(true);
    try {
      const res = await apiFetch('/api/github/recent-commits');
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        repo?: string;
        branch?: string;
        commits?: Array<{
          sha: string;
          shortSha: string;
          message: string;
          date: string;
          parentSha: string;
        }>;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.ok || !parsed.data.commits?.length) {
        throw new Error(parsed.data?.error || 'Could not load recent GitHub commits.');
      }
      const latest = parsed.data.commits[0];
      setConfirmRollbackCommit({
        repo: parsed.data.repo || 'dreamclerk-landing-page',
        branch: parsed.data.branch || 'main',
        sha: latest.sha,
        shortSha: latest.shortSha,
        message: latest.message,
        date: latest.date,
        parentSha: latest.parentSha,
      });
    } catch (err) {
      onNotify('error', 'Could not inspect GitHub commits', err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingLatestCommit(false);
    }
  };

  const handleConfirmRollbackCommit = async () => {
    if (!confirmRollbackCommit) return;
    setRevertingCommit(true);
    try {
      const res = await apiFetch('/api/github/revert-last-commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedHeadSha: confirmRollbackCommit.sha }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        message?: string;
        commitUrl?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.ok) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'GitHub rollback failed.');
      }
      onNotify('success', 'Removed last GitHub commit!', parsed.data.message);
      setFixResult({
        success: true,
        committed: true,
        message: parsed.data.message,
        commitUrl: parsed.data.commitUrl,
      });
      setConfirmRollbackCommit(null);
    } catch (err) {
      onNotify('error', 'GitHub rollback failed', err instanceof Error ? err.message : String(err));
    } finally {
      setRevertingCommit(false);
    }
  };

  const activeSkillInfo =
    ILLYISM_SKILLS.find((s) => s.id === selectedSkill) || ILLYISM_SKILLS[0];

  return (
    <div className="space-y-6">
      {/* Top Header & Dual-Engine Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0a0a0a]/12 pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Illyism/seo-skills + AgriciDaniel/claude-seo · Live Platform Audit &amp; Auto-Fix</span>
          </div>
          <h1 className="text-xl font-bold text-[#0a0a0a] mt-0.5">
            SEO Skills &amp; Overall Platform Audit Center
          </h1>
          <p className="text-xs text-neutral-600 mt-1 max-w-2xl">
            Run real-time audits across <code className="font-mono text-[#0a0a0a]">dreamclerk.com</code> using
            both open-source SEO skill engines and deploy fixes directly to GitHub (Cloudflare Pages),
            Supabase, and IndexNow in one click.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#0a0a0a]/15 bg-[#ece8de] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setEngineTab('illyism')}
            className={`px-3.5 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              engineTab === 'illyism'
                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <Rocket className="w-3.5 h-3.5 text-[#fc5d15]" />
            Illyism SEO-Skills (12)
          </button>
          <button
            type="button"
            onClick={() => setEngineTab('claude')}
            className={`px-3.5 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              engineTab === 'claude'
                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-[#fc5d15]" />
            Claude-SEO (7-Pillar)
          </button>
        </div>
      </div>

      {/* Shared Landing Page Design-System & Structure Lock Guardrail Bar (applies to BOTH Illyism & Claude-SEO) */}
      <SeoDesignGuardrailBar
        safetyMode={safetyMode}
        onChangeMode={setSafetyMode}
        fingerprint={fingerprint}
        loadingFingerprint={loadingFingerprint}
        onRefreshFingerprint={() => void refreshFingerprint()}
      />

      {/* Unified 1-Click Overall Platform Fix Implementer */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] overflow-hidden">
        <div className="px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" />
              <span>1-Click Platform Fix Implementer (GitHub + Supabase + IndexNow)</span>
            </div>
            <h2 className="text-base font-bold text-[#f4f1ea]">
              Implement Overall Audit Fixes on dreamclerk.com
            </h2>
            <p className="text-xs text-[#a8a49c] leading-relaxed">
              Ships real structural code changes directly to{' '}
              <code className="font-mono text-[#f4f1ea]">arjunsaravanabavan-art/dreamclerk-landing-page</code>{' '}
              in <strong className="text-[#f4f1ea]">ONE single atomic GitHub commit</strong> so Cloudflare Pages
              never skips builds—skipping any files already identical on <code className="font-mono text-[#f4f1ea]">main</code>.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#d6d2c9]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fixStructuralSeo}
                  onChange={(e) => setFixStructuralSeo(e.target.checked)}
                  className="accent-[#fc5d15] rounded"
                />
                <span>Structural Code (JSON-LD + Footer Links + Cloudflare _headers)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fixIndexingAndSitemap}
                  onChange={(e) => setFixIndexingAndSitemap(e.target.checked)}
                  className="accent-[#fc5d15] rounded"
                />
                <span>Full Sitemap + Clean IndexNow Key File</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fixRobotsAndLlms}
                  onChange={(e) => setFixRobotsAndLlms(e.target.checked)}
                  className="accent-[#fc5d15] rounded"
                />
                <span>robots.txt (Content-Signal) &amp; llms.txt</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishUnpublished}
                  onChange={(e) => setPublishUnpublished(e.target.checked)}
                  className="accent-[#fc5d15] rounded"
                />
                <span>Publish unpublished Supabase blogs</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={installGithubCron}
                  onChange={(e) => setInstallGithubCron(e.target.checked)}
                  className="accent-[#fc5d15] rounded"
                />
                <span>Sync 24/7 GitHub Actions Cron</span>
              </label>
            </div>
            {skillResult && (skillResult.shippableFixes.length > 0 || skillResult.rewrites.length > 0) && (
              <div className="text-[11px] font-mono text-[#fc5d15]">
                Loaded from {skillResult.skillLabel}: will surgically patch {skillResult.shippableFixes.length} audit fix(es) &amp; {skillResult.rewrites.length} page CTR rewrite(s) directly into repo files.
              </div>
            )}
          </div>

          <div className="shrink-0 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpenRollbackLastCommit()}
              disabled={implementingFix || loadingLatestCommit || revertingCommit}
              className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-bold text-[#f4f1ea] bg-[#1a1a1a] hover:bg-red-700 border border-neutral-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {loadingLatestCommit ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 text-[#fc5d15]" />
              )}
              Remove Last Commit
            </button>
            <button
              type="button"
              onClick={() => void handleImplementOverallFix()}
              disabled={
                implementingFix ||
                (!fixStructuralSeo &&
                  !fixIndexingAndSitemap &&
                  !fixRobotsAndLlms &&
                  !publishUnpublished &&
                  !installGithubCron &&
                  !skillResult)
              }
              className="inline-flex items-center gap-2 px-5 py-3 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {implementingFix ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              {implementingFix
                ? 'Patching & Committing...'
                : 'Push 1 Atomic GitHub Commit Live'}
            </button>
            {implementingFix && (
              <button
                type="button"
                onClick={handleStopNow}
                className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop
              </button>
            )}
          </div>
        </div>

        {fixResult && (
          <div
            className={`px-6 py-4 border-t text-xs space-y-2 ${
              fixResult.error
                ? 'bg-[#21130e] border-[#fc5d15]/40 text-[#fbd5c4]'
                : fixResult.committedFiles && fixResult.committedFiles.length > 0
                  ? 'bg-[#121a14] border-emerald-500/30 text-emerald-100'
                  : 'bg-[#171717] border-neutral-700 text-neutral-200'
            }`}
          >
            <div className="font-semibold flex items-center gap-2">
              {fixResult.error ? (
                <AlertTriangle className="w-4 h-4 text-[#fc5d15] shrink-0" />
              ) : (
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    fixResult.committedFiles && fixResult.committedFiles.length > 0
                      ? 'text-emerald-400'
                      : 'text-[#fc5d15]'
                  }`}
                />
              )}
              <span>{fixResult.error || fixResult.message}</span>
            </div>

            {fixResult.structuralChanges && fixResult.structuralChanges.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-emerald-200/90">
                {fixResult.structuralChanges.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}

            {fixResult.cronWorkflowResult && (
              <div
                className={`text-[11px] font-mono ${
                  fixResult.cronWorkflowResult.ok ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                GitHub Action ({fixResult.cronWorkflowResult.path}): {fixResult.cronWorkflowResult.message}
              </div>
            )}

            {fixResult.indexNow?.diagnostic && (
              <div className="text-[11px] font-mono text-[#d6d2c9]">
                IndexNow: {fixResult.indexNow.diagnostic}
              </div>
            )}

            {fixResult.committedFiles && fixResult.committedFiles.length > 0 && (
              <div className="flex flex-wrap gap-3 pt-1">
                {fixResult.committedFiles.map((f) => (
                  <a
                    key={f.path}
                    href={f.commitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#fc5d15] hover:underline"
                  >
                    Committed {f.path}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}

            {fixResult.pendingFiles && fixResult.pendingFiles.length > 0 && (
              <div className="flex flex-wrap gap-3 pt-1">
                {fixResult.pendingFiles.map((f) => (
                  <a
                    key={f.path}
                    href={f.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#fc5d15] hover:underline"
                  >
                    Edit {f.path} on GitHub
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {engineTab === 'illyism' && lastAppliedPreview && (
        <AppliedSeoChangesPreviewCard
          snapshot={lastAppliedPreview}
          onOpenFullModal={() => setInspectAppliedModal(true)}
          onDismiss={() => {
            setLastAppliedPreview(null);
            saveLastAppliedSeoPreview(null);
          }}
        />
      )}

      {/* Engine Mode 1: Illyism/seo-skills */}
      {engineTab === 'illyism' && (
        <div className="space-y-6">
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex-1">
                <label className="block text-xs font-bold text-[#0a0a0a] mb-1">
                  Target URL on dreamclerk.com to Audit
                </label>
                <input
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://www.dreamclerk.com"
                  className="w-full px-3.5 py-2 text-xs font-mono bg-[#f4f1ea]/60 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRunSkill()}
                  disabled={runningSkill}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {runningSkill ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  {runningSkill
                    ? `Running ${activeSkillInfo.label}...`
                    : `Run ${activeSkillInfo.label} Audit`}
                </button>
                {runningSkill && (
                  <button
                    type="button"
                    onClick={handleStopNow}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            {/* 12 Illyism/seo-skills Selector Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ILLYISM_SKILLS.map((skill) => {
                const active = selectedSkill === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => setSelectedSkill(skill.id)}
                    className={`text-left p-3.5 rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
                        : 'bg-[#f4f1ea]/50 text-[#0a0a0a] border-[#0a0a0a]/12 hover:border-[#fc5d15]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{skill.label}</span>
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          active ? 'text-[#fc5d15]' : 'text-neutral-500'
                        }`}
                      >
                        {skill.category}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] mt-1 leading-snug ${
                        active ? 'text-[#a8a49c]' : 'text-neutral-600'
                      }`}
                    >
                      {skill.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Illyism Live Audit Output */}
          {skillResult && (
            <div className="space-y-6">
              {/* Score + Live Telemetry Banner */}
              <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                <div className="px-6 py-4 bg-[#f4f1ea] border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[#b8430d] font-semibold">
                      Illyism/seo-skills · {skillResult.skillId} · {skillResult.deliverable}
                    </div>
                    <h2 className="text-base font-bold text-[#0a0a0a] mt-0.5">
                      {skillResult.skillLabel}
                    </h2>
                    <p className="text-xs text-neutral-700 mt-1 max-w-2xl leading-relaxed">
                      {skillResult.verdict}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[11px] uppercase text-neutral-500">Audit Score</div>
                    <div
                      className={`text-3xl font-extrabold ${
                        skillResult.score >= 85
                          ? 'text-emerald-700'
                          : skillResult.score >= 65
                            ? 'text-[#b8430d]'
                            : 'text-red-700'
                      }`}
                    >
                      {skillResult.score}
                      <span className="text-sm text-neutral-500">/100</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#0a0a0a]/10 text-xs font-mono tabular-nums">
                  <div className="p-3.5">
                    <div className="text-neutral-500 font-sans text-[11px]">Total Live Pages</div>
                    <div className="text-base font-bold text-[#0a0a0a] mt-0.5">
                      {skillResult.telemetry.totalPlatformPages}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-neutral-500 font-sans text-[11px]">In Sitemap Now</div>
                    <div className="text-base font-bold text-[#0a0a0a] mt-0.5">
                      {skillResult.telemetry.sitemapTotalUrls}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-neutral-500 font-sans text-[11px]">Internal Links</div>
                    <div className="text-base font-bold text-[#0a0a0a] mt-0.5">
                      {skillResult.telemetry.internalLinksCount}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-neutral-500 font-sans text-[11px]">llms.txt Status</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        skillResult.telemetry.llmsTxtLive ? 'text-emerald-700' : 'text-[#b8430d]'
                      }`}
                    >
                      {skillResult.telemetry.llmsTxtLive ? 'Live' : 'Missing'}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="text-neutral-500 font-sans text-[11px]">Unpublished Drafts</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        skillResult.telemetry.supabaseUnpublishedBlogs > 0
                          ? 'text-[#b8430d]'
                          : 'text-emerald-700'
                      }`}
                    >
                      {skillResult.telemetry.supabaseUnpublishedBlogs}
                    </div>
                  </div>
                </div>
              </section>

              {/* Prioritized Shippable Fixes (Unresolved Only) */}
              {skillResult.shippableFixes.length === 0 ? (
                <section className="border border-[#0a0a0a]/15 rounded-xl bg-white px-6 py-5 flex items-center gap-3 text-sm text-[#0a0a0a]">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <div className="font-bold">No unresolved SEO issues remaining for this skill.</div>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      Already-solved checks and previously committed fixes are hidden automatically.
                    </p>
                  </div>
                </section>
              ) : (
                <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                  <div className="px-6 py-3.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#fc5d15]" />
                      Net-New Unimplemented Fixes ({skillResult.shippableFixes.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleImplementOverallFix()}
                        disabled={implementingFix}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg disabled:opacity-60"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Push All in 1 Atomic Commit
                      </button>
                      {implementingFix && (
                        <button
                          type="button"
                          onClick={handleStopNow}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          Stop
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="divide-y divide-[#0a0a0a]/10">
                    {skillResult.shippableFixes.map((fix, idx) => (
                      <div key={idx} className="p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span
                                className={`font-bold ${
                                  fix.priority === 'P0'
                                    ? 'text-[#b8430d]'
                                    : fix.priority === 'P1'
                                      ? 'text-[#0a0a0a]'
                                      : 'text-neutral-600'
                                }`}
                              >
                                [{fix.priority}]
                              </span>
                              <span className="text-neutral-500 uppercase">{fix.area}</span>
                            </div>
                            <div className="text-sm font-bold text-[#0a0a0a]">{fix.issue}</div>
                            <div className="text-xs text-neutral-700">
                              <strong className="text-[#0a0a0a]">Fix:</strong> {fix.exactFix}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              <strong>Impact:</strong> {fix.impact}
                            </div>
                          </div>
                          <div className="shrink-0 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenFixAdvisorIdx((prev) => (prev === idx ? null : idx))
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                                openFixAdvisorIdx === idx
                                  ? 'bg-[#fc5d15]/15 border-[#fc5d15] text-[#b8430d]'
                                  : 'bg-[#f4f1ea] border-[#0a0a0a]/15 text-[#0a0a0a] hover:bg-[#ece8de]'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#fc5d15]" />
                              {openFixAdvisorIdx === idx ? 'Hide Options' : 'Different Wording / Ask'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleImplementOverallFix({ onlyFixes: [fix], onlyRewrites: [] })}
                              disabled={implementingFix}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              Commit Fix to GitHub
                            </button>
                          </div>
                        </div>

                        {openFixAdvisorIdx === idx && (
                          <FindingAlternativesDrawer
                            engine="illyism"
                            skillLabel={skillResult.skillLabel}
                            targetUrl={skillResult.telemetry.targetUrl || targetUrl}
                            finding={{
                              issue: fix.issue,
                              area: fix.area,
                              priority: fix.priority,
                              exactFix: fix.exactFix,
                              impact: fix.impact,
                            }}
                            auditContext={{
                              score: skillResult.score,
                              summary: skillResult.verdict,
                              telemetrySummary: `Live Title: "${skillResult.telemetry.title}", H1: "${skillResult.telemetry.h1}", Meta: "${skillResult.telemetry.metaDescription}"`,
                            }}
                            busy={implementingFix}
                            onApplyAlternative={(alt) => handleApplySkillAlternative(alt, fix)}
                            onClose={() => setOpenFixAdvisorIdx(null)}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Before / After Copy & Title Rewrites */}
              {skillResult.rewrites.length > 0 && (
                <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                  <div className="px-6 py-3.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0a0a0a]">
                      Proof-Backed Copy &amp; CTR Rewrites ({skillResult.rewrites.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        void handleImplementOverallFix({
                          onlyFixes: [],
                          onlyRewrites: skillResult.rewrites,
                        })
                      }
                      disabled={implementingFix}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Commit Rewrites to GitHub
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f4f1ea] text-[11px] font-mono uppercase text-neutral-600">
                        <tr>
                          <th className="px-4 py-2.5 w-32">Page</th>
                          <th className="px-4 py-2.5">Current</th>
                          <th className="px-4 py-2.5">Recommended Replacement</th>
                          <th className="px-4 py-2.5 w-44 text-right">Options</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#0a0a0a]/10">
                        {skillResult.rewrites.map((rw, idx) => (
                          <React.Fragment key={idx}>
                            <tr>
                              <td className="px-4 py-3 font-mono font-semibold text-[#0a0a0a]">
                                {rw.page}
                              </td>
                              <td className="px-4 py-3 text-neutral-600">{rw.current}</td>
                              <td className="px-4 py-3 font-medium text-[#0a0a0a]">
                                {rw.recommended}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenRewriteAdvisorIdx((prev) => (prev === idx ? null : idx))
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                                    openRewriteAdvisorIdx === idx
                                      ? 'bg-[#fc5d15]/15 border-[#fc5d15] text-[#b8430d]'
                                      : 'bg-[#f4f1ea] border-[#0a0a0a]/15 text-[#0a0a0a] hover:bg-[#ece8de]'
                                  }`}
                                >
                                  <Sparkles className="w-3 h-3 text-[#fc5d15]" />
                                  {openRewriteAdvisorIdx === idx ? 'Hide' : 'Different Wording'}
                                </button>
                              </td>
                            </tr>
                            {openRewriteAdvisorIdx === idx && (
                              <tr>
                                <td colSpan={4} className="px-4 pb-4 pt-1 bg-[#f4f1ea]/40">
                                  <FindingAlternativesDrawer
                                    engine="illyism"
                                    skillLabel={skillResult.skillLabel}
                                    targetUrl={skillResult.telemetry.targetUrl || targetUrl}
                                    finding={{
                                      title: `Copy / Title Rewrite for ${rw.page}`,
                                      page: rw.page,
                                      current: rw.current,
                                      recommended: rw.recommended,
                                    }}
                                    auditContext={{
                                      score: skillResult.score,
                                      summary: skillResult.verdict,
                                      telemetrySummary: `Live Title: "${skillResult.telemetry.title}", H1: "${skillResult.telemetry.h1}"`,
                                    }}
                                    busy={implementingFix}
                                    onApplyAlternative={(alt) =>
                                      handleApplySkillAlternative(alt, undefined, rw)
                                    }
                                    onClose={() => setOpenRewriteAdvisorIdx(null)}
                                  />
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Content Opportunities -> Send Directly to Daily Traffic Engine */}
              {skillResult.contentOpportunities.length > 0 && (
                <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                  <div className="px-6 py-3.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10">
                    <h3 className="text-sm font-bold text-[#0a0a0a]">
                      High-Intent Content &amp; /vs/ Opportunities ({skillResult.contentOpportunities.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-[#0a0a0a]/10">
                    {skillResult.contentOpportunities.map((opp, idx) => (
                      <div key={idx} className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[#0a0a0a]">{opp.title}</div>
                          <div className="text-[11px] font-mono text-[#b8430d] mt-0.5">
                            KW: {opp.primaryKeyword}
                          </div>
                          <div className="text-[11px] text-neutral-600 mt-0.5">{opp.angle}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onSendToEngine({
                              topic: opp.title,
                              primaryKeyword: opp.primaryKeyword || opp.title,
                              autoRun: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Publish in Traffic Engine
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {/* Interactive Ask This SEO Skill Panel */}
              <SeoSkillChatPanel
                key={`${skillResult.skillId}-${skillResult.telemetry.targetUrl || targetUrl}`}
                engine="illyism"
                skillLabel={skillResult.skillLabel}
                targetUrl={skillResult.telemetry.targetUrl || targetUrl}
                auditContext={
                  {
                    score: skillResult.score,
                    summary: skillResult.verdict,
                    telemetrySummary: `Live Title: "${skillResult.telemetry.title}", H1: "${skillResult.telemetry.h1}", Sitemap URLs: ${skillResult.telemetry.sitemapTotalUrls}, Internal links: ${skillResult.telemetry.internalLinksCount}, llms.txt: ${skillResult.telemetry.llmsTxtLive ? 'Live' : 'Missing'}, Unpublished drafts: ${skillResult.telemetry.supabaseUnpublishedBlogs}`,
                    findingsSummary: skillResult.shippableFixes.map((f) => ({
                      title: f.issue,
                      priority: f.priority,
                      fix: f.exactFix,
                    })),
                  } satisfies SeoSkillAuditContext
                }
                busy={implementingFix}
                onApplyAlternative={(alt) => handleApplySkillAlternative(alt)}
              />
            </div>
          )}
        </div>
      )}

      {/* Engine Mode 2: AgriciDaniel/claude-seo */}
      {engineTab === 'claude' && (
        <ClaudeSeoSkillView
          site={site}
          onSendToStudio={onSendToEngine}
          onNotify={onNotify}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmRollbackCommit)}
        title="Remove Last Commit from GitHub main?"
        description={
          confirmRollbackCommit
            ? `This will remove commit ${confirmRollbackCommit.shortSha} from ${confirmRollbackCommit.repo} (${confirmRollbackCommit.branch}) and trigger a clean Cloudflare Pages redeploy.`
            : ''
        }
        details={
          confirmRollbackCommit
            ? [
                `Commit to remove: ${confirmRollbackCommit.shortSha} — "${confirmRollbackCommit.message}"`,
                `Restore HEAD to parent: ${confirmRollbackCommit.parentSha.slice(0, 7)}`,
                `If branch protection blocks force-reset, a clean tree-restore revert commit will be pushed instead.`,
              ]
            : []
        }
        confirmLabel="Remove Last Commit"
        destructive
        busy={revertingCommit}
        onConfirm={() => void handleConfirmRollbackCommit()}
        onCancel={() => setConfirmRollbackCommit(null)}
      />

      <SeoPatchPreviewModal
        preview={
          stagedPreview ||
          (inspectAppliedModal && lastAppliedPreview
            ? {
                ok: true,
                patchToken: lastAppliedPreview.id,
                mode: lastAppliedPreview.mode,
                repo: lastAppliedPreview.repo,
                branch: lastAppliedPreview.branch,
                skillLabel: lastAppliedPreview.skillLabel,
                designFingerprint: lastAppliedPreview.designFingerprint,
                files: lastAppliedPreview.files,
                blockedEdits: lastAppliedPreview.blockedEdits,
                alreadyPresent: [],
                auditPatchNotes: [],
                skippedUnchanged: [],
              }
            : null)
        }
        committing={committingPreview}
        readOnly={!stagedPreview && inspectAppliedModal}
        appliedCommitUrl={lastAppliedPreview?.prUrl || lastAppliedPreview?.commitUrl}
        onClose={() => {
          setStagedPreview(null);
          setInspectAppliedModal(false);
        }}
        onConfirmPush={(opts) => void handleConfirmStagedPush(opts)}
      />
    </div>
  );
};
