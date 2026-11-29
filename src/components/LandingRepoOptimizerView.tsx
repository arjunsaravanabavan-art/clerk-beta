import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileWarning,
  GitBranch,
  GitPullRequest,
  LineChart,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Square,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  GscDashboardData,
  GscSiteEntry,
  GscUrlInspection,
  IndexingRecord,
  SiteProfile,
  StudioSeedTopic,
} from '../types';
import { SearchConsoleView } from './SearchConsoleView';
import { ClaudeSeoSkillView } from './ClaudeSeoSkillView';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

interface BlogSsrStatusData {
  githubConnected: boolean;
  repo: string;
  branch: string;
  repoFileFound: boolean;
  ssrBlogSyncFixed: boolean;
  readsLegacyVercelOnly: boolean;
  liveSitemapBlogCount: number;
  supabasePublishedCount: number;
  supabaseUnpublishedCount: number;
  missingFromLiveCount: number;
  missingFromLive: Array<{ slug: string; title: string; publishedAt: string }>;
  repoHtmlEditUrl: string;
  fixedFilePath: string;
  fixedSource: string;
  diagnosis: string;
}

interface GscPdfUrlAuditItem {
  url: string;
  path: string;
  slug: string;
  type: 'core' | 'blog' | 'internship';
  liveStatus: number;
  robots: string;
  hasNoindex: boolean;
  inSupabase: boolean;
  inSitemap: boolean;
  canonicalMatch: boolean;
  readyForNextCrawl: boolean;
  diagnosis: string;
}

interface SiteInventoryData {
  totalLandingPages: number;
  corePagesTotal: number;
  corePagesInSitemap: number;
  blogPagesTotal: number;
  blogPagesInSitemap: number;
  internshipPagesTotal: number;
  internshipRolesCount: number;
  internshipCitiesCount: number;
  internshipPagesInSitemap: number;
  internshipPagesBlockedCount: number;
  totalIndexedReadyInSitemap: number;
  totalNotYetInSitemap: number;
}

interface UnpublishedAndMissingData {
  totalSitePages: number;
  sitemapTotalUrls: number;
  unpublishedCount: number;
  unpublishedPosts: Array<{
    id: string;
    slug: string;
    title: string;
    createdAt: string;
    url: string;
  }>;
  missingFromSitemapCount: number;
  missingCoreAndBlog: Array<{ url: string; path: string; type: string }>;
  missingInternshipCount: number;
  missingSampleInternships: Array<{ url: string; path: string; type: string }>;
}

interface GscPdfAuditData {
  scope?: 'gsc379' | 'all';
  repo: string;
  branch: string;
  githubConnected: boolean;
  ssrBlogFixed: boolean;
  internshipRoutePath: string;
  sitemapRoutePath: string;
  detectedNoindexFiles?: string[];
  pendingFixFiles?: string[];
  internshipsIndexExists: boolean;
  internshipHasNoindex: boolean;
  internshipsRootSoft404: boolean;
  sitemapTotalUrls: number;
  sitemapBlogCount: number;
  sitemapInternshipCount: number;
  siteInventory?: SiteInventoryData;
  totalUrlsAudited: number;
  readyForNextCrawlCount: number;
  notReadyCount: number;
  httpErrorCount: number;
  noindexCount: number;
  missingFromSitemapCount: number;
  blogPdfTotal: number;
  blogPdfBrokenCount: number;
  blogPdfRecoverableFromSupabaseCount: number;
  internshipPdfTotal?: number;
  internshipPdfBrokenCount?: number;
  blogAudit: GscPdfUrlAuditItem[];
  all379Audit: GscPdfUrlAuditItem[];
  summary: string;
}

interface GscSaDiagData {
  ok?: boolean;
  present: boolean;
  valid: boolean;
  matchedEnvKey: string | null;
  clientEmail: string | null;
  siteUrl?: string | null;
  permissionLevel?: string | null;
  tokenExchangeOk?: boolean;
  propertyAccessOk?: boolean;
  sites?: Array<{ siteUrl: string; permissionLevel: string }>;
  errorDetail: string | null;
  checkedAliases?: string[];
  testedAt?: string;
}

interface LandingRepoOptimizerViewProps {
  site: SiteProfile | null;
  gscConnected: boolean;
  gscConnecting: boolean;
  gscSites: GscSiteEntry[];
  selectedGscSite: string;
  gscData: GscDashboardData | null;
  gscDays: number;
  gscLoading: boolean;
  gscError: string | null;
  gscAlwaysOn: boolean;
  onConnectGsc: () => Promise<void>;
  onRetryGscSites: () => Promise<void>;
  onImportGscCsv: (files: FileList) => Promise<void>;
  onSelectGscSite: (siteUrl: string) => void;
  onChangeGscDays: (days: number) => void;
  onRefreshGsc: () => Promise<void>;
  onSyncGscSiteToProfile: (siteUrl: string) => Promise<void>;
  onInspectGscUrl: (url: string) => Promise<GscUrlInspection>;
  onSaveInspectionToTracker: (
    item: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onSendToEngine: (seed: StudioSeedTopic) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export const LandingRepoOptimizerView: React.FC<LandingRepoOptimizerViewProps> = ({
  site,
  gscConnected,
  gscConnecting,
  gscSites,
  selectedGscSite,
  gscData,
  gscDays,
  gscLoading,
  gscError,
  gscAlwaysOn,
  onConnectGsc,
  onRetryGscSites,
  onImportGscCsv,
  onSelectGscSite,
  onChangeGscDays,
  onRefreshGsc,
  onSyncGscSiteToProfile,
  onInspectGscUrl,
  onSaveInspectionToTracker,
  onSendToEngine,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'repo' | 'gsc' | 'claude'>('repo');
  const [ssrStatus, setSsrStatus] = useState<BlogSsrStatusData | null>(null);
  const [loadingSsr, setLoadingSsr] = useState(true);
  const [pushingSsrFix, setPushingSsrFix] = useState(false);
  const [ssrFixResult, setSsrFixResult] = useState<{
    message: string;
    url?: string;
    needsWritePermission?: boolean;
  } | null>(null);
  const [copiedSource, setCopiedSource] = useState(false);
  const [showPatchCode, setShowPatchCode] = useState(false);

  // Google Search Console 379-URL & Full Site Inventory individual audit state
  const [auditScope, setAuditScope] = useState<'gsc379' | 'all'>('gsc379');
  const [gscPdfAudit, setGscPdfAudit] = useState<GscPdfAuditData | null>(null);
  const [loadingPdfAudit, setLoadingPdfAudit] = useState(true);
  const [pushingGscFix, setPushingGscFix] = useState(false);
  const [pingingAll379, setPingingAll379] = useState(false);
  const [urlFilter, setUrlFilter] = useState<'all' | 'blocked' | 'ready' | 'blog' | 'internship'>('all');
  const [urlSearch, setUrlSearch] = useState('');
  const [gscFixResult, setGscFixResult] = useState<{
    message: string;
    needsWritePermission?: boolean;
    committedFiles?: Array<{ path: string; commitUrl: string }>;
    pendingFiles?: Array<{ path: string; editUrl: string }>;
  } | null>(null);

  // Unpublished Blogs & Missing Sitemap URLs Sync Manager state
  const [syncInventory, setSyncInventory] = useState<UnpublishedAndMissingData | null>(null);
  const [loadingSyncInventory, setLoadingSyncInventory] = useState(true);
  const [customSitemapInput, setCustomSitemapInput] = useState('');
  const [includeAllMissingSitemap, setIncludeAllMissingSitemap] = useState(true);
  const [syncingUrls, setSyncingUrls] = useState(false);
  const [syncActionResult, setSyncActionResult] = useState<{
    message: string;
    needsWritePermission?: boolean;
    committedFiles?: Array<{ path: string; commitUrl: string }>;
  } | null>(null);

  // Landing page SEO code optimizer state
  const [focusKeywords, setFocusKeywords] = useState(
    'online internship india, proof of work hiring freshers, virtual internship with certificate'
  );
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [pushingPlan, setPushingPlan] = useState(false);
  const [codePlan, setCodePlan] = useState<{
    summary: string;
    targetKeywords: string[];
    files: Array<{ path: string; reason: string; content: string }>;
  } | null>(null);
  const [prResultUrl, setPrResultUrl] = useState('');
  const [gscSaDiag, setGscSaDiag] = useState<GscSaDiagData | null>(null);
  const [testingGscSa, setTestingGscSa] = useState(false);
  const [copiedSaEmail, setCopiedSaEmail] = useState(false);
  const activeAbortRef = useRef<AbortController | null>(null);

  const anyRunning =
    loadingSsr ||
    pushingSsrFix ||
    loadingPdfAudit ||
    pushingGscFix ||
    pingingAll379 ||
    syncingUrls ||
    generatingPlan ||
    pushingPlan;

  const handleStopNow = () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setLoadingSsr(false);
    setPushingSsrFix(false);
    setLoadingPdfAudit(false);
    setPushingGscFix(false);
    setPingingAll379(false);
    setSyncingUrls(false);
    setGeneratingPlan(false);
    setPushingPlan(false);
    onNotify('info', 'Stopped running repo / indexing task');
  };

  const makeAbortSignal = (): AbortSignal => {
    if (activeAbortRef.current) activeAbortRef.current.abort();
    const ctrl = new AbortController();
    activeAbortRef.current = ctrl;
    return ctrl.signal;
  };

  const loadSsrStatus = useCallback(async () => {
    setLoadingSsr(true);
    try {
      const res = await apiFetch('/api/github/blog-ssr-status');
      const parsed = await parseJsonSafe<BlogSsrStatusData>(res);
      if (parsed.ok && parsed.data) setSsrStatus(parsed.data);
    } catch {
      // ignore
    } finally {
      setLoadingSsr(false);
    }
  }, []);

  const loadGscPdfAudit = useCallback(async (scopeOverride?: 'gsc379' | 'all') => {
    const scope = scopeOverride || auditScope;
    setLoadingPdfAudit(true);
    const signal = makeAbortSignal();
    try {
      const res = await apiFetch(`/api/github/gsc-pdf-audit?scope=${scope}`, { signal });
      const parsed = await parseJsonSafe<GscPdfAuditData>(res);
      if (parsed.ok && parsed.data) setGscPdfAudit(parsed.data);
    } catch {
      // ignore
    } finally {
      setLoadingPdfAudit(false);
    }
  }, [auditScope]);

  const loadSyncInventory = useCallback(async () => {
    setLoadingSyncInventory(true);
    try {
      const res = await apiFetch('/api/seo/unpublished-and-missing-sitemap');
      const parsed = await parseJsonSafe<UnpublishedAndMissingData>(res);
      if (parsed.ok && parsed.data) setSyncInventory(parsed.data);
    } catch {
      // ignore
    } finally {
      setLoadingSyncInventory(false);
    }
  }, []);

  const loadGscSaStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/api/gsc/sa-status');
      const parsed = await parseJsonSafe<GscSaDiagData>(res);
      if (parsed.ok && parsed.data) setGscSaDiag(parsed.data);
    } catch {
      // ignore
    }
  }, []);

  const handleTestGscSa = useCallback(async () => {
    setTestingGscSa(true);
    try {
      const res = await apiFetch('/api/gsc/sa-test', { method: 'POST' });
      const parsed = await parseJsonSafe<GscSaDiagData>(res);
      if (parsed.ok && parsed.data) {
        setGscSaDiag(parsed.data);
        if (parsed.data.ok) {
          onNotify(
            'success',
            '24/7 GSC Service Account Verified',
            `${parsed.data.clientEmail || 'Service account'} connected (${parsed.data.permissionLevel || 'verified'})`
          );
          await onRefreshGsc();
        } else {
          onNotify(
            'error',
            '24/7 GSC Verification Needs Attention',
            parsed.data.errorDetail || 'Check secret configuration or Search Console permissions.'
          );
        }
      } else {
        onNotify('error', '24/7 GSC test failed', parsed.rawSnippet || 'Server error');
      }
    } catch (err) {
      onNotify(
        'error',
        '24/7 GSC test failed',
        err instanceof Error ? err.message : 'Unable to reach diagnostics endpoint.'
      );
    } finally {
      setTestingGscSa(false);
    }
  }, [onNotify, onRefreshGsc]);

  useEffect(() => {
    void loadSsrStatus();
    void loadGscPdfAudit('gsc379');
    void loadSyncInventory();
    void loadGscSaStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePublishOrSyncSitemap = async (options: {
    publishSlugs?: string[];
    publishAllUnpublished?: boolean;
    customUrls?: string[];
    addAllMissingToSitemap?: boolean;
  }) => {
    setSyncingUrls(true);
    setSyncActionResult(null);
    try {
      const res = await apiFetch('/api/seo/publish-and-sync-sitemap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      });
      const parsed = await parseJsonSafe<{
        message?: string;
        error?: string;
        needsWritePermission?: boolean;
        committedFiles?: Array<{ path: string; commitUrl: string }>;
      }>(res);
      const data = parsed.data;
      if (!res.ok || !data) {
        const msg = data?.error || parsed.rawSnippet || `Sync failed (HTTP ${res.status}).`;
        setSyncActionResult({ message: msg, needsWritePermission: Boolean(data?.needsWritePermission) });
        onNotify('error', 'Sitemap / Publish sync failed', msg);
        return;
      }
      setSyncActionResult({
        message: data.message || 'Published & synced sitemap URLs!',
        needsWritePermission: Boolean(data.needsWritePermission),
        committedFiles: Array.isArray(data.committedFiles) ? data.committedFiles : [],
      });
      if (options.customUrls && options.customUrls.length > 0) {
        setCustomSitemapInput('');
      }
      onNotify(
        data.needsWritePermission ? 'info' : 'success',
        data.needsWritePermission ? 'GitHub write token needed for sitemap commit' : 'Sitemap & Posts Updated!',
        data.message
      );
      await Promise.all([loadSyncInventory(), loadGscPdfAudit(), loadSsrStatus()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSyncActionResult({ message: msg });
      onNotify('error', 'Update failed', msg);
    } finally {
      setSyncingUrls(false);
    }
  };

  const handlePushFullGscFix = async () => {
    setPushingGscFix(true);
    setGscFixResult(null);
    const signal = makeAbortSignal();
    try {
      const res = await apiFetch('/api/github/fix-gsc-indexing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
      });
      const parsed = await parseJsonSafe<{
        message?: string;
        error?: string;
        needsWritePermission?: boolean;
        committedFiles?: Array<{ path: string; commitUrl: string }>;
        pendingFiles?: Array<{ path: string; editUrl: string }>;
      }>(res);
      const data = parsed.data;
      if (!res.ok || !data) {
        setGscFixResult({
          message: data?.error || `Could not push GSC indexing fixes (HTTP ${res.status}).`,
          needsWritePermission: Boolean(data?.needsWritePermission),
          pendingFiles: Array.isArray(data?.pendingFiles) ? data.pendingFiles : undefined,
        });
        onNotify('error', 'GitHub write token required', data?.error);
        return;
      }
      setGscFixResult({
        message: data.message || 'Full-site GSC & sitemap fixes pushed in 1 atomic GitHub commit!',
        committedFiles: Array.isArray(data.committedFiles) ? data.committedFiles : [],
      });
      onNotify('success', 'Single Atomic GitHub Commit Pushed!', data.message);
      await Promise.all([loadSsrStatus(), loadGscPdfAudit(), loadSyncInventory()]);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setGscFixResult({ message: msg });
      onNotify('error', 'GSC GitHub push failed', msg);
    } finally {
      setPushingGscFix(false);
    }
  };

  const handlePingAll379IndexNow = async () => {
    setPingingAll379(true);
    const signal = makeAbortSignal();
    try {
      const res = await apiFetch('/api/github/ping-all-379', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
      });
      const parsed = await parseJsonSafe<{
        message?: string;
        error?: string;
        accepted?: boolean;
        keyFileCommitted?: { path: string; commitUrl: string } | null;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || 'IndexNow submission failed.');
      }
      setGscFixResult({
        message: parsed.data.message || 'Submitted URLs to IndexNow.',
        committedFiles: parsed.data.keyFileCommitted ? [parsed.data.keyFileCommitted] : undefined,
      });
      onNotify(
        parsed.data.accepted ? 'success' : 'info',
        parsed.data.accepted
          ? 'IndexNow Accepted All Landing URLs (HTTP 200/202)'
          : 'IndexNow Key File Check',
        parsed.data.message
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      onNotify('error', 'IndexNow ping failed', err instanceof Error ? err.message : String(err));
    } finally {
      setPingingAll379(false);
    }
  };

  const handlePushBlogSsrFix = async () => {
    setPushingSsrFix(true);
    setSsrFixResult(null);
    try {
      const res = await apiFetch('/api/github/fix-blog-ssr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) {
        setSsrFixResult({
          message: data?.error || 'Could not push fix to GitHub.',
          url: data?.repoHtmlEditUrl,
          needsWritePermission: Boolean(data?.needsWritePermission),
        });
        if (data?.needsWritePermission) setShowPatchCode(true);
        onNotify('error', 'GitHub push requires write permission', data?.error);
        return;
      }
      setSsrFixResult({
        message: data.message,
        url: data.commitUrl || data.prUrl,
      });
      onNotify('success', 'Live Blog SSR & Sitemap Fix Pushed!', data.message);
      await loadSsrStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSsrFixResult({ message: msg });
      onNotify('error', 'GitHub push failed', msg);
    } finally {
      setPushingSsrFix(false);
    }
  };

  const handleCopyFixedSource = async () => {
    if (!ssrStatus?.fixedSource) return;
    await navigator.clipboard.writeText(ssrStatus.fixedSource);
    setCopiedSource(true);
    setTimeout(() => setCopiedSource(false), 2000);
    onNotify('success', 'Copied fixed src/lib/blog.functions.ts');
  };

  const handleGenerateLandingPlan = async () => {
    setGeneratingPlan(true);
    setPrResultUrl('');
    try {
      const res = await apiFetch('/api/github/optimize-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: site?.domain || 'https://www.dreamclerk.com',
          focusKeywords,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to generate landing page SEO plan.');
      setCodePlan({
        summary: data.summary || '',
        targetKeywords: Array.isArray(data.targetKeywords) ? data.targetKeywords : [],
        files: Array.isArray(data.files) ? data.files : [],
      });
      onNotify('success', 'Generated Cloudflare landing page SEO upgrade plan');
    } catch (err) {
      onNotify('error', 'Plan generation failed', err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handlePushLandingPlan = async () => {
    if (!codePlan?.files?.length) return;
    setPushingPlan(true);
    try {
      const res = await apiFetch('/api/github/push-optimization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: codePlan.files,
          summary: codePlan.summary,
          prTitle: 'SEO & AI Search Optimization for dreamclerk.com (Cloudflare Pages)',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'GitHub PR push failed.');
      setPrResultUrl(data.prUrl || '');
      onNotify('success', 'Opened SEO Pull Request on GitHub', data.prUrl);
    } catch (err) {
      onNotify('error', 'GitHub push failed', err instanceof Error ? err.message : String(err));
    } finally {
      setPushingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      {anyRunning && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#fc5d15]">
          <div className="flex items-center gap-2.5 text-xs font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15] shrink-0" />
            <span>
              {pushingGscFix
                ? 'Pushing 1 atomic GitHub commit (sitemap + IndexNow key)...'
                : pingingAll379
                  ? 'Pinging IndexNow for all site URLs...'
                  : loadingPdfAudit
                    ? 'Live-verifying URLs against dreamclerk.com & sitemap.xml...'
                    : syncingUrls
                      ? 'Publishing drafts & syncing sitemap...'
                      : 'Running landing repository task...'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleStopNow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop Now
          </button>
        </div>
      )}

      {/* Clean 3-mode Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#0a0a0a]/12 pb-3">
        <div>
          <h1 className="text-xl font-bold text-[#0a0a0a]">
            Landing Repo, Always-On Search Console &amp; Claude-SEO
          </h1>
          <p className="text-xs text-neutral-600 mt-0.5">
            Direct Cloudflare Pages repo sync ({ssrStatus?.repo || 'dreamclerk-landing-page'}),
            Search Console analytics, and 7-pillar SEO diagnostics.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#0a0a0a]/15 bg-[#ece8de] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('repo')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'repo' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Cloudflare Repo &amp; SSR Fix
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gsc')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'gsc' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" />
            Search Console {gscAlwaysOn ? '(Always-On)' : ''}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('claude')}
            className={`px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'claude' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Claude-SEO Diagnostics
          </button>
        </div>
      </div>

      {subTab === 'repo' && (
        <div className="space-y-6">
          {/* Live Blog SSR & Sitemap Sync Fixer */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-[#171717] border border-neutral-800 text-[#fc5d15] shrink-0">
                  {ssrStatus?.ssrBlogSyncFixed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-[#fc5d15]" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                    Live Blog Visibility &amp; Sitemap Sync · {ssrStatus?.repo || 'dreamclerk-landing-page'}
                  </div>
                  <h2 className="text-base font-bold text-[#f4f1ea] mt-0.5">
                    {loadingSsr
                      ? 'Checking dreamclerk-landing-page SSR blog loader...'
                      : ssrStatus?.ssrBlogSyncFixed
                        ? 'Live SSR Blog & Sitemap Synced to Primary Supabase'
                        : `${ssrStatus?.missingFromLiveCount ?? 0} Published Supabase Posts Vanish / 404 on Refresh`}
                  </h2>
                  <p className="text-xs text-[#a8a49c] mt-1 max-w-2xl leading-relaxed">
                    {ssrStatus?.diagnosis ||
                      'Inspecting src/lib/blog.functions.ts on GitHub against live Supabase posts.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!ssrStatus?.ssrBlogSyncFixed && (
                  <button
                    type="button"
                    onClick={handlePushBlogSsrFix}
                    disabled={pushingSsrFix || loadingSsr}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {pushingSsrFix ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    {pushingSsrFix ? 'Pushing Fix...' : 'Push Fix to GitHub (Cloudflare Auto-Deploy)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadSsrStatus()}
                  disabled={loadingSsr}
                  className="p-2 text-neutral-300 hover:text-white bg-[#171717] border border-neutral-700 rounded-lg"
                  title="Re-check repo status"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSsr ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {ssrStatus && (
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Supabase Published</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {ssrStatus.supabasePublishedCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Live Sitemap /blog URLs</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {ssrStatus.liveSitemapBlogCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Missing From Live SSR</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        ssrStatus.missingFromLiveCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
                      }`}
                    >
                      {ssrStatus.missingFromLiveCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Target File</div>
                    <div className="text-xs font-bold text-[#0a0a0a] mt-1.5 truncate">
                      {ssrStatus.fixedFilePath}
                    </div>
                  </div>
                </div>

                {ssrFixResult && (
                  <div
                    className={`p-4 rounded-lg border text-xs space-y-2 ${
                      ssrFixResult.needsWritePermission
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    }`}
                  >
                    <div className="font-semibold">{ssrFixResult.message}</div>
                    {ssrFixResult.url && (
                      <a
                        href={ssrFixResult.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold underline"
                      >
                        Open {ssrFixResult.needsWritePermission ? 'file in GitHub Web Editor' : 'GitHub Commit / PR'}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}

                {ssrStatus.missingFromLive.length > 0 && (
                  <div className="border border-[#0a0a0a]/12 rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 text-xs font-bold text-[#0a0a0a]">
                      Published Supabase Posts Currently Missing From Live dreamclerk.com SSR &amp; Sitemap
                    </div>
                    <ul className="divide-y divide-[#0a0a0a]/10 text-xs max-h-48 overflow-y-auto">
                      {ssrStatus.missingFromLive.map((item) => (
                        <li key={item.slug} className="px-4 py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#0a0a0a] truncate">{item.title}</div>
                            <div className="text-[11px] font-mono text-neutral-500 truncate">
                              /blog/{item.slug}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-[#b8430d] shrink-0">
                            404 until SSR fix
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyFixedSource}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
                  >
                    {copiedSource ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedSource ? 'Copied Fixed blog.functions.ts' : 'Copy Fixed src/lib/blog.functions.ts'}
                  </button>
                  {ssrStatus.repoHtmlEditUrl && (
                    <a
                      href={ssrStatus.repoHtmlEditUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Edit Directly on GitHub
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPatchCode((prev) => !prev)}
                    className="px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:text-[#0a0a0a]"
                  >
                    {showPatchCode ? 'Hide Source Code' : 'View Fixed Source Code'}
                  </button>
                </div>

                {showPatchCode && (
                  <pre className="p-4 rounded-lg bg-[#0a0a0a] text-[#f4f1ea] text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
                    {ssrStatus.fixedSource}
                  </pre>
                )}
              </div>
            )}
          </section>

          {/* Google Search Console 379-URL Individual Auditor & End-to-End Repair Panel */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#f4f1ea] border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-white border border-[#0a0a0a]/12 text-[#fc5d15] shrink-0">
                  {gscPdfAudit && gscPdfAudit.notReadyCount === 0 ? (
                    <ShieldCheck className="w-5 h-5 text-emerald-700" />
                  ) : (
                    <FileWarning className="w-5 h-5 text-[#fc5d15]" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                    Search Console 379-URL Individual Live Verifier · dreamclerk.com
                  </div>
                  <h2 className="text-base font-bold text-[#0a0a0a] mt-0.5">
                    {loadingPdfAudit
                      ? 'Checking all 379 Search Console URLs individually against live dreamclerk.com...'
                      : gscPdfAudit
                        ? `${gscPdfAudit.readyForNextCrawlCount} / ${gscPdfAudit.totalUrlsAudited} URLs Ready for Next Google Crawl · ${gscPdfAudit.notReadyCount} Blocked`
                        : 'Google Search Console 379-URL Repair'}
                  </h2>
                  <p className="text-xs text-neutral-600 mt-1 max-w-2xl leading-relaxed">
                    {gscPdfAudit?.summary ||
                      'Live-checking every single one of the 379 Search Console URLs (16 /blog/* + 363 /internships/*) for HTTP 200, indexable robots meta, and sitemap.xml inclusion.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#0a0a0a]/15 bg-white p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuditScope('gsc379');
                      void loadGscPdfAudit('gsc379');
                    }}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      auditScope === 'gsc379' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-600'
                    }`}
                  >
                    GSC 379 Report
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuditScope('all');
                      void loadGscPdfAudit('all');
                    }}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      auditScope === 'all' ? 'bg-[#0a0a0a] text-[#f4f1ea]' : 'text-neutral-600'
                    }`}
                  >
                    All {gscPdfAudit?.siteInventory?.totalLandingPages || 648} Site Pages
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handlePushFullGscFix}
                  disabled={pushingGscFix || loadingPdfAudit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {pushingGscFix ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  {pushingGscFix
                    ? 'Pushing Full Sitemap & IndexNow Fix...'
                    : 'Push Full Sitemap + IndexNow Key Fix to GitHub'}
                </button>
                <button
                  type="button"
                  onClick={handlePingAll379IndexNow}
                  disabled={pingingAll379 || loadingPdfAudit}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {pingingAll379 ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Ping All Pages (IndexNow)
                </button>
                <button
                  type="button"
                  onClick={() => void loadGscPdfAudit()}
                  disabled={loadingPdfAudit}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
                  title="Re-check every URL live"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPdfAudit ? 'animate-spin' : ''}`} />
                  Re-Verify
                </button>
              </div>
            </div>

            {gscPdfAudit?.siteInventory && (
              <div className="px-6 py-3 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                <div>
                  <span className="text-[#fc5d15] font-bold">
                    Total Live Landing Site Pages: {gscPdfAudit.siteInventory.totalLandingPages}
                  </span>{' '}
                  <span className="text-[#a8a49c]">
                    ({gscPdfAudit.siteInventory.corePagesTotal} Core ·{' '}
                    {gscPdfAudit.siteInventory.blogPagesTotal} Blogs ·{' '}
                    {gscPdfAudit.siteInventory.internshipPagesTotal} Internship Role×City Pages)
                  </span>
                </div>
                <div className="text-[#d6d2c9]">
                  In Sitemap:{' '}
                  <strong className="text-emerald-400">
                    {gscPdfAudit.siteInventory.totalIndexedReadyInSitemap}
                  </strong>{' '}
                  · Missing:{' '}
                  <strong className="text-[#fc5d15]">
                    {gscPdfAudit.siteInventory.totalNotYetInSitemap}
                  </strong>
                </div>
              </div>
            )}

            {gscPdfAudit && (
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Ready for Next Crawl</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        gscPdfAudit.notReadyCount === 0 ? 'text-emerald-700' : 'text-[#0a0a0a]'
                      }`}
                    >
                      {gscPdfAudit.readyForNextCrawlCount} / {gscPdfAudit.totalUrlsAudited}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Blocked by noindex</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        gscPdfAudit.noindexCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
                      }`}
                    >
                      {gscPdfAudit.noindexCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Missing From Sitemap</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        gscPdfAudit.missingFromSitemapCount > 0
                          ? 'text-[#b8430d]'
                          : 'text-emerald-700'
                      }`}
                    >
                      {gscPdfAudit.missingFromSitemapCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Live Sitemap URLs</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {gscPdfAudit.sitemapTotalUrls}
                      <span className="text-[10px] font-sans font-normal text-neutral-500 ml-1">
                        ({gscPdfAudit.sitemapBlogCount} blog · {gscPdfAudit.sitemapInternshipCount}{' '}
                        intern)
                      </span>
                    </div>
                  </div>
                </div>

                {gscPdfAudit.pendingFixFiles && gscPdfAudit.pendingFixFiles.length > 0 && (
                  <div className="px-4 py-2.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/12 text-xs text-neutral-700 flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0a0a0a]">Auto-patch targets in repo:</span>
                    {gscPdfAudit.pendingFixFiles.map((filePath) => (
                      <code
                        key={filePath}
                        className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-[#0a0a0a]/15 text-[#0a0a0a]"
                      >
                        {filePath}
                      </code>
                    ))}
                  </div>
                )}

                {gscFixResult && (
                  <div
                    className={`p-4 rounded-lg border text-xs space-y-2 ${
                      gscFixResult.needsWritePermission
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    }`}
                  >
                    <div className="font-semibold">{gscFixResult.message}</div>
                    {gscFixResult.needsWritePermission && (
                      <div className="text-[11px] leading-relaxed">
                        Update <code className="font-mono font-bold">GITHUB_TOKEN</code> in{' '}
                        <strong>AI Studio Settings &gt; Secrets</strong> with your write-enabled
                        token (<code className="font-mono">Contents: Read and write</code>), then
                        click <strong>Push End-to-End 379-URL Fix to GitHub</strong> again.
                      </div>
                    )}
                    {gscFixResult.committedFiles && gscFixResult.committedFiles.length > 0 && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {gscFixResult.committedFiles.map((f) => (
                          <a
                            key={f.path}
                            href={f.commitUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold underline"
                          >
                            Committed {f.path}
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ))}
                      </div>
                    )}
                    {gscFixResult.pendingFiles && gscFixResult.pendingFiles.length > 0 && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {gscFixResult.pendingFiles.map((f) => (
                          <a
                            key={f.path}
                            href={f.editUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold underline"
                          >
                            Edit {f.path} on GitHub
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Individual 379-URL Inspector Controls */}
                {(() => {
                  const sourceList = gscPdfAudit.all379Audit || gscPdfAudit.blogAudit || [];
                  const q = urlSearch.trim().toLowerCase();
                  const filtered = sourceList.filter((row) => {
                    if (urlFilter === 'blocked' && row.readyForNextCrawl) return false;
                    if (urlFilter === 'ready' && !row.readyForNextCrawl) return false;
                    if (urlFilter === 'blog' && row.type !== 'blog') return false;
                    if (urlFilter === 'internship' && row.type !== 'internship') return false;
                    if (q && !row.path.toLowerCase().includes(q) && !row.diagnosis.toLowerCase().includes(q)) {
                      return false;
                    }
                    return true;
                  });

                  return (
                    <div className="border border-[#0a0a0a]/12 rounded-lg overflow-hidden">
                      <div className="px-4 py-3 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              ['all', `All (${sourceList.length})`],
                              ['blocked', `Needs Fix (${gscPdfAudit.notReadyCount})`],
                              ['ready', `Ready (${gscPdfAudit.readyForNextCrawlCount})`],
                              ['blog', `Blog (${gscPdfAudit.blogPdfTotal})`],
                              [
                                'internship',
                                `Internships (${gscPdfAudit.internshipPdfTotal ?? sourceList.length - gscPdfAudit.blogPdfTotal})`,
                              ],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setUrlFilter(key)}
                              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                                urlFilter === key
                                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                                  : 'bg-white text-neutral-700 border border-[#0a0a0a]/12 hover:text-[#0a0a0a]'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="relative min-w-[210px]">
                          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={urlSearch}
                            onChange={(e) => setUrlSearch(e.target.value)}
                            placeholder="Filter city, role, or slug..."
                            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#0a0a0a]/15 rounded-md focus:outline-none focus:border-[#fc5d15]"
                          />
                        </div>
                      </div>

                      <div className="overflow-x-auto max-h-96 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#f4f1ea] text-[11px] font-mono uppercase text-neutral-600 sticky top-0">
                            <tr>
                              <th className="px-3 py-2 w-10">#</th>
                              <th className="px-3 py-2">Live URL Path</th>
                              <th className="px-3 py-2">HTTP</th>
                              <th className="px-3 py-2">Robots</th>
                              <th className="px-3 py-2">Sitemap</th>
                              <th className="px-4 py-2">Next Crawl Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#0a0a0a]/10">
                            {filtered.map((row, index) => (
                              <tr key={row.url} className="hover:bg-[#f4f1ea]/50">
                                <td className="px-3 py-2 font-mono text-[11px] text-neutral-500 tabular-nums">
                                  {index + 1}
                                </td>
                                <td className="px-3 py-2 font-mono text-[11px] text-[#0a0a0a] max-w-[290px] truncate">
                                  <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:underline"
                                  >
                                    {row.path || `/blog/${row.slug}`}
                                  </a>
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums font-bold">
                                  <span
                                    className={
                                      row.liveStatus === 200
                                        ? 'text-emerald-700'
                                        : 'text-[#b8430d]'
                                    }
                                  >
                                    {row.liveStatus || 'ERR'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 font-mono text-[11px]">
                                  {row.hasNoindex ? (
                                    <span className="text-[#b8430d] font-semibold">noindex</span>
                                  ) : (
                                    <span className="text-emerald-700 font-semibold">index</span>
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-[11px]">
                                  {row.inSitemap ? (
                                    <span className="text-emerald-700 font-semibold">Yes</span>
                                  ) : (
                                    <span className="text-[#b8430d] font-semibold">No</span>
                                  )}
                                </td>
                                <td className="px-4 py-2 text-[11px]">
                                  <span
                                    className={
                                      row.readyForNextCrawl
                                        ? 'text-emerald-700 font-medium'
                                        : 'text-neutral-700'
                                    }
                                  >
                                    {row.diagnosis}
                                  </span>
                                </td>
                              </tr>
                            ))}
                            {filtered.length === 0 && (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-6 text-center text-xs text-neutral-500"
                                >
                                  No URLs match this filter.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </section>

          {/* Unpublished Blogs & Missing Sitemap URLs — Manual + 1-Click Updater */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#f4f1ea] border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                  Sitemap &amp; Publication Sync Manager
                </div>
                <h2 className="text-base font-bold text-[#0a0a0a] mt-0.5">
                  Update Unpublished Posts &amp; Add Missing URLs to Sitemap
                </h2>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Publish any draft in Supabase or add any URL missing from{' '}
                  <code className="font-mono text-[#0a0a0a]">sitemap.xml</code> directly to GitHub + IndexNow.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadSyncInventory()}
                disabled={loadingSyncInventory}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSyncInventory ? 'animate-spin' : ''}`} />
                Refresh Status
              </button>
            </div>

            <div className="p-6 space-y-5">
              {syncInventory && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Unpublished Supabase Posts</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        syncInventory.unpublishedCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
                      }`}
                    >
                      {syncInventory.unpublishedCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">URLs Missing From Sitemap</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        syncInventory.missingFromSitemapCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
                      }`}
                    >
                      {syncInventory.missingFromSitemapCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Current Live Sitemap / Total</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {syncInventory.sitemapTotalUrls} / {syncInventory.totalSitePages}
                    </div>
                  </div>
                </div>
              )}

              {/* Unpublished Supabase Posts List */}
              {syncInventory && syncInventory.unpublishedPosts.length > 0 && (
                <div className="border border-[#0a0a0a]/12 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-[#0a0a0a]">
                      Unpublished Drafts in Supabase ({syncInventory.unpublishedPosts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handlePublishOrSyncSitemap({
                          publishAllUnpublished: true,
                          addAllMissingToSitemap: false,
                        })
                      }
                      disabled={syncingUrls}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-md disabled:opacity-50"
                    >
                      Publish All Unpublished Now
                    </button>
                  </div>
                  <ul className="divide-y divide-[#0a0a0a]/10 text-xs max-h-48 overflow-y-auto">
                    {syncInventory.unpublishedPosts.map((post) => (
                      <li key={post.slug} className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0a0a0a] truncate">{post.title}</div>
                          <div className="font-mono text-[11px] text-neutral-500 truncate">
                            /blog/{post.slug}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handlePublishOrSyncSitemap({
                              publishSlugs: [post.slug],
                              addAllMissingToSitemap: false,
                            })
                          }
                          disabled={syncingUrls}
                          className="shrink-0 px-3 py-1 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-md transition-colors"
                        >
                          Publish Now
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Add Missing or Custom URLs Directly to Sitemap.xml */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-[#0a0a0a]">
                  Add Specific Missing URLs to <code className="font-mono">sitemap.xml</code> (one per line — e.g. <code className="font-mono">/beta</code>, <code className="font-mono">/internships/ai-ml/guwahati</code>, or full URL)
                </label>
                <textarea
                  rows={3}
                  value={customSitemapInput}
                  onChange={(e) => setCustomSitemapInput(e.target.value)}
                  placeholder={'/beta\n/how-beta\nhttps://www.dreamclerk.com/internships/ai-ml/guwahati'}
                  className="w-full px-3.5 py-2 text-xs font-mono bg-[#f4f1ea]/50 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAllMissingSitemap}
                      onChange={(e) => setIncludeAllMissingSitemap(e.target.checked)}
                      className="accent-[#fc5d15]"
                    />
                    <span>
                      Also auto-add all {syncInventory?.missingFromSitemapCount ?? 0} detected missing
                      internship &amp; core URLs into <code className="font-mono">sitemap.xml</code>
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={
                      syncingUrls ||
                      (!includeAllMissingSitemap && !customSitemapInput.trim())
                    }
                    onClick={() => {
                      const parsedLines = customSitemapInput
                        .split(/[\n,]+/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      void handlePublishOrSyncSitemap({
                        customUrls: parsedLines,
                        addAllMissingToSitemap: includeAllMissingSitemap,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {syncingUrls ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    {syncingUrls ? 'Updating Sitemap on GitHub...' : 'Update Sitemap & Push to GitHub'}
                  </button>
                </div>
              </div>

              {syncActionResult && (
                <div
                  className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                    syncActionResult.needsWritePermission
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <div className="font-semibold">{syncActionResult.message}</div>
                  {syncActionResult.committedFiles && syncActionResult.committedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                      {syncActionResult.committedFiles.map((f) => (
                        <a
                          key={f.path}
                          href={f.commitUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold underline"
                        >
                          Committed {f.path}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Cloudflare Pages Landing Page Code Optimizer */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#0a0a0a]">
                  Optimize Landing Page SEO Files in GitHub (Cloudflare Pages)
                </h2>
                <p className="text-xs text-neutral-600 mt-1">
                  Updates <code className="font-mono">public/robots.txt</code> (AI crawler policy +
                  sitemap link) and <code className="font-mono">public/llms.txt</code> for live
                  trending keywords and opens a Pull Request on{' '}
                  <span className="font-mono">{ssrStatus?.repo || 'dreamclerk-landing-page'}</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateLandingPlan}
                disabled={generatingPlan}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                {generatingPlan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                {generatingPlan ? 'Analyzing Repo & Trends...' : 'Generate Trend SEO Upgrade'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0a0a0a] mb-1">
                Priority Landing Keywords
              </label>
              <input
                type="text"
                value={focusKeywords}
                onChange={(e) => setFocusKeywords(e.target.value)}
                className="w-full px-3.5 py-2 text-xs border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
              />
            </div>

            {codePlan && (
              <div className="space-y-4 pt-2 border-t border-[#0a0a0a]/10">
                <div className="text-xs text-neutral-700 leading-relaxed">{codePlan.summary}</div>
                <div className="space-y-3">
                  {codePlan.files.map((file) => (
                    <div key={file.path} className="border border-[#0a0a0a]/12 rounded-lg overflow-hidden">
                      <div className="px-4 py-2 bg-[#ece8de]/70 flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-[#0a0a0a]">{file.path}</span>
                        <span className="text-neutral-600">{file.reason}</span>
                      </div>
                      <pre className="p-3 bg-[#0a0a0a] text-[#f4f1ea] text-[11px] font-mono overflow-x-auto max-h-48">
                        {file.content}
                      </pre>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handlePushLandingPlan}
                    disabled={pushingPlan}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg disabled:opacity-60"
                  >
                    {pushingPlan ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <GitPullRequest className="w-3.5 h-3.5" />
                    )}
                    {pushingPlan ? 'Creating PR...' : 'Push Optimization PR to GitHub'}
                  </button>
                  {prResultUrl && (
                    <a
                      href={prResultUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#b8430d] hover:underline"
                    >
                      Open Pull Request
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'gsc' && (
        <div className="space-y-5">
          {/* 24/7 GSC Service Account Live Diagnostics */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      gscSaDiag?.propertyAccessOk || (gscAlwaysOn && gscSaDiag?.valid)
                        ? 'text-emerald-700'
                        : 'text-[#fc5d15]'
                    }`}
                  />
                  <h2 className="text-sm font-bold text-[#0a0a0a]">
                    24/7 Google Search Console Service Account
                  </h2>
                  <span
                    className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                      gscSaDiag?.propertyAccessOk || (gscAlwaysOn && gscSaDiag?.valid)
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : gscSaDiag?.present && gscSaDiag?.valid
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-neutral-100 border-neutral-300 text-neutral-700'
                    }`}
                  >
                    {gscSaDiag?.propertyAccessOk || (gscAlwaysOn && gscSaDiag?.valid)
                      ? '24/7 ACTIVE'
                      : gscSaDiag?.present && gscSaDiag?.valid
                        ? 'NEEDS GSC PROPERTY ACCESS'
                        : gscSaDiag?.present
                          ? 'INVALID JSON SECRET'
                          : 'SECRET NOT DETECTED'}
                  </span>
                </div>
                <p className="text-xs text-neutral-600">
                  Enables unattended sitemap submissions, URL inspections, and daily analytics refreshes without browser OAuth sign-in.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestGscSa}
                disabled={testingGscSa}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#f4f1ea] bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {testingGscSa ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                {testingGscSa ? 'Verifying with Google...' : 'Verify 24/7 GSC Now'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="border border-[#0a0a0a]/10 rounded-lg p-3 bg-[#f9f7f2]">
                <div className="text-[11px] uppercase tracking-wider text-neutral-500 font-semibold">
                  Detected Secret Key
                </div>
                <div className="mt-1 font-mono font-semibold text-[#0a0a0a] truncate">
                  {gscSaDiag?.matchedEnvKey || 'None detected'}
                </div>
              </div>

              <div className="border border-[#0a0a0a]/10 rounded-lg p-3 bg-[#f9f7f2]">
                <div className="text-[11px] uppercase tracking-wider text-neutral-500 font-semibold">
                  Service Account Email
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-[#0a0a0a] truncate">
                    {gscSaDiag?.clientEmail || 'Not configured'}
                  </span>
                  {gscSaDiag?.clientEmail && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(gscSaDiag.clientEmail || '');
                        setCopiedSaEmail(true);
                        setTimeout(() => setCopiedSaEmail(false), 1800);
                      }}
                      className="text-neutral-600 hover:text-[#0a0a0a] shrink-0"
                      title="Copy service account email"
                    >
                      {copiedSaEmail ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="border border-[#0a0a0a]/10 rounded-lg p-3 bg-[#f9f7f2]">
                <div className="text-[11px] uppercase tracking-wider text-neutral-500 font-semibold">
                  Target Property Access
                </div>
                <div className="mt-1 font-mono text-[#0a0a0a] truncate">
                  {gscSaDiag?.siteUrl || 'sc-domain:dreamclerk.com'}
                  {gscSaDiag?.permissionLevel ? ` (${gscSaDiag.permissionLevel})` : ''}
                </div>
              </div>
            </div>

            {gscSaDiag?.errorDetail && (
              <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Action Required for 24/7 Run</div>
                  <div>{gscSaDiag.errorDetail}</div>
                </div>
              </div>
            )}

            {!gscSaDiag?.present && (
              <div className="p-3 rounded-lg border border-[#0a0a0a]/10 bg-[#f4f1ea]/70 text-xs text-neutral-700 space-y-1">
                <div className="font-semibold text-[#0a0a0a]">How to enable 24/7 unattended GSC:</div>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>
                    Open AI Studio <span className="font-semibold">Settings &gt; Secrets</span> and add your Google Cloud Service Account JSON under{' '}
                    <code className="font-mono bg-white px-1 py-0.5 rounded border border-[#0a0a0a]/10">GSC_SERVICE_ACCOUNT_JSON</code>.
                  </li>
                  <li>
                    Add the JSON&apos;s <code className="font-mono">client_email</code> as a <span className="font-semibold">Full User</span> inside Google Search Console &gt; Settings &gt; Users and permissions for <code className="font-mono">dreamclerk.com</code>.
                  </li>
                  <li>
                    Click <span className="font-semibold">Verify 24/7 GSC Now</span> above to confirm live token exchange and property access.
                  </li>
                </ol>
              </div>
            )}
          </section>

          <SearchConsoleView
            connected={gscConnected}
            connecting={gscConnecting}
            sites={gscSites}
            selectedSite={selectedGscSite}
            data={gscData}
            days={gscDays}
            loading={gscLoading}
            error={gscError}
            onConnect={onConnectGsc}
            onRetrySites={onRetryGscSites}
            onImportCsv={onImportGscCsv}
            onSelectSite={onSelectGscSite}
            onChangeDays={onChangeGscDays}
            onRefresh={onRefreshGsc}
            onSyncSiteToProfile={onSyncGscSiteToProfile}
            onInspectUrl={onInspectGscUrl}
            onSendKeywordToStudio={onSendToEngine}
            onSendKeywordToRadar={(kw) =>
              onSendToEngine({ topic: kw, primaryKeyword: kw, autoRun: true })
            }
            onSendPageToAudit={() => setSubTab('claude')}
            onSaveInspectionToTracker={onSaveInspectionToTracker}
            onNotify={onNotify}
          />
        </div>
      )}

      {subTab === 'claude' && (
        <ClaudeSeoSkillView
          site={site}
          onSendToStudio={onSendToEngine}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
