import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  GitBranch,
  Globe,
  LineChart,
  Loader2,
  RefreshCw,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  BlogPost,
  GscDashboardData,
  IndexingRecord,
  SeoAudit,
  SiteProfile,
  TrafficCluster,
  WorkspaceView,
} from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

interface OverviewViewProps {
  site: SiteProfile | null;
  posts: BlogPost[];
  clusters: TrafficCluster[];
  audits: SeoAudit[];
  indexingItems: IndexingRecord[];
  gscConnected: boolean;
  gscConnecting: boolean;
  gscAlwaysOn?: boolean;
  gscData: GscDashboardData | null;
  onConnectGsc: () => Promise<void>;
  onSaveSite: (
    data: Omit<SiteProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onNavigate: (view: WorkspaceView) => void;
  onEditPost: (post: BlogPost) => void;
  onOpenHubPost: (post: BlogPost) => void;
  onStartAutopilot: (topic: string, primaryKeyword?: string, secondaryKeywords?: string[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

interface UnifiedSyncPayload {
  origin: string;
  syncedAt: string;
  supabase: {
    configured: boolean;
    projectHost: string;
    blogTable: string;
    notifyTable: string;
    subscribersTable: string;
  };
  github: {
    configured: boolean;
    repo: string;
    branch: string;
  };
  notify: {
    stats: {
      totalNotifySignups: number;
      todayCount: number;
      last7DaysCount: number;
      last30DaysCount: number;
      marketingConsentCount: number;
      totalSubscribers: number;
    };
    dailySeries: Array<{ date: string; count: number }>;
  };
  liveBlogs: Array<{
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    tags: string[];
    published: boolean;
    publishedAt: string;
    readingTime: number;
    inSitemap?: boolean;
  }>;
  blogSummary?: {
    total: number;
    publishedCount: number;
    unpublishedCount: number;
    missingFromSitemapCount: number;
  };
  indexing: {
    sitemapUrl: string;
    sitemapOk: boolean;
    sitemapStatus: number;
    robotsOk: boolean;
    hasSitemapInRobots: boolean;
    totalSitemapUrls: number;
    crawledCount: number;
    needsFixCount: number;
    uncrawledCount: number;
    urls: Array<{
      url: string;
      httpStatus: number;
      crawlState: 'Crawled' | 'Needs Fix' | 'Uncrawled';
      blockerReason: string;
    }>;
  };
}

interface BlogSsrDiagnostic {
  githubConnected: boolean;
  repo: string;
  branch: string;
  ssrBlogSyncFixed: boolean;
  missingFromLiveCount: number;
  missingFromLive: Array<{ slug: string; title: string; publishedAt: string }>;
  repoHtmlEditUrl: string;
  fixedSource: string;
  diagnosis: string;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  site,
  posts,
  indexingItems,
  gscConnected,
  gscConnecting,
  gscAlwaysOn,
  gscData,
  onConnectGsc,
  onNavigate,
  onEditPost,
  onNotify,
}) => {
  const [syncData, setSyncData] = useState<UnifiedSyncPayload | null>(null);
  const [loadingSync, setLoadingSync] = useState(true);
  const [ssrDiag, setSsrDiag] = useState<BlogSsrDiagnostic | null>(null);
  const [pushingSsrFix, setPushingSsrFix] = useState(false);
  const [copiedPatch, setCopiedPatch] = useState(false);
  const [fixingUncrawled, setFixingUncrawled] = useState(false);
  const [blogFilter, setBlogFilter] = useState<'all' | 'published' | 'unpublished' | 'unindexed'>('all');

  const effectiveDomain = site?.domain || 'https://www.dreamclerk.com';

  const loadExecutiveSync = useCallback(async () => {
    setLoadingSync(true);
    try {
      const [syncRes, ssrRes] = await Promise.all([
        apiFetch(`/api/dashboard/unified-sync?domain=${encodeURIComponent(effectiveDomain)}`),
        apiFetch('/api/github/blog-ssr-status'),
      ]);
      if (syncRes.ok) {
        const sd = (await syncRes.json()) as UnifiedSyncPayload;
        setSyncData(sd);
      }
      if (ssrRes.ok) {
        const diag = (await ssrRes.json()) as BlogSsrDiagnostic;
        setSsrDiag(diag);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingSync(false);
    }
  }, [effectiveDomain]);

  useEffect(() => {
    void loadExecutiveSync();
  }, [loadExecutiveSync]);

  const handlePushBlogSsrFix = async () => {
    setPushingSsrFix(true);
    try {
      const res = await apiFetch('/api/github/fix-blog-ssr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(
          'error',
          'GitHub token needs Contents: Write',
          data?.error || 'Update GITHUB_TOKEN with Contents: Read & Write or copy the fixed file.'
        );
        return;
      }
      onNotify('success', 'Pushed live blog SSR & sitemap fix to GitHub!', data.message);
      await loadExecutiveSync();
    } catch (err) {
      onNotify('error', 'GitHub push failed', err instanceof Error ? err.message : String(err));
    } finally {
      setPushingSsrFix(false);
    }
  };

  const handleCopySsrPatch = async () => {
    if (!ssrDiag?.fixedSource) return;
    await navigator.clipboard.writeText(ssrDiag.fixedSource);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 2000);
    onNotify('success', 'Copied fixed src/lib/blog.functions.ts');
  };

  const handleFixUncrawledUrls = async () => {
    const problemUrls = (syncData?.indexing.urls || [])
      .filter((u) => u.crawlState !== 'Crawled')
      .map((u) => u.url);
    const missingBlogUrls = (ssrDiag?.missingFromLive || []).map(
      (b) => `${syncData?.origin || effectiveDomain}/blog/${b.slug}`
    );
    const targets = Array.from(new Set([...problemUrls, ...missingBlogUrls])).slice(0, 40);
    setFixingUncrawled(true);
    try {
      const res = await apiFetch('/api/seo/fix-uncrawled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: effectiveDomain,
          urls: targets.length > 0 ? targets : [`${syncData?.origin || effectiveDomain}/`, `${syncData?.origin || effectiveDomain}/blog`],
        }),
      });
      const parsed = await parseJsonSafe<{
        checkedCount?: number;
        fixedUrlsCount?: number;
        submittedCount?: number;
        indexNowStatus?: number;
        indexNowAccepted?: boolean;
        indexNowDiagnostic?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Crawl recovery failed.');
      }
      onNotify(
        parsed.data.indexNowAccepted ? 'success' : 'info',
        `Diagnosed ${parsed.data.checkedCount ?? targets.length} URL(s) & pinged ${parsed.data.submittedCount ?? parsed.data.fixedUrlsCount ?? targets.length} URL(s) via IndexNow`,
        parsed.data.indexNowDiagnostic || `IndexNow HTTP ${parsed.data.indexNowStatus || 'OK'}`
      );
      await loadExecutiveSync();
    } catch (err) {
      onNotify('error', 'Crawl fix failed', err instanceof Error ? err.message : String(err));
    } finally {
      setFixingUncrawled(false);
    }
  };

  // Combine Supabase live posts + local/Studio drafts cleanly without duplicates
  const supabaseBlogs = syncData?.liveBlogs || [];
  const supabaseSlugSet = new Set(supabaseBlogs.map((b) => b.slug.toLowerCase()));
  const localDraftOnly = posts.filter((p) => !supabaseSlugSet.has((p.slug || '').toLowerCase()));

  const totalPublishedCount =
    (syncData?.blogSummary?.publishedCount ?? supabaseBlogs.filter((b) => b.published).length) +
    localDraftOnly.filter((p) => p.status === 'published').length;
  const totalUnpublishedCount =
    (syncData?.blogSummary?.unpublishedCount ?? supabaseBlogs.filter((b) => !b.published).length) +
    localDraftOnly.filter((p) => p.status !== 'published').length;
  const missingFromLiveCount =
    ssrDiag?.missingFromLiveCount ?? syncData?.blogSummary?.missingFromSitemapCount ?? 0;

  const sitemapTotal = syncData?.indexing.totalSitemapUrls ?? 0;
  const crawledCount = syncData?.indexing.crawledCount ?? 0;
  const gscIndexedPages = gscData?.pages?.length ?? 0;
  const trackerIndexed = indexingItems.filter((i) => i.status === 'Indexed').length;
  const googleIndexedCount = gscIndexedPages > 0 ? gscIndexedPages : trackerIndexed > 0 ? trackerIndexed : crawledCount;
  const notIndexedCount =
    (syncData?.indexing.uncrawledCount ?? 0) +
    (syncData?.indexing.needsFixCount ?? 0) +
    missingFromLiveCount;

  const dailySeries = syncData?.notify.dailySeries || [];
  const maxDailyNotify = Math.max(1, ...dailySeries.map((d) => d.count));

  const unindexedUrls = [
    ...(syncData?.indexing.urls.filter((u) => u.crawlState !== 'Crawled') || []).map((u) => ({
      url: u.url,
      reason: u.blockerReason || `HTTP ${u.httpStatus}`,
      state: u.crawlState,
    })),
    ...(ssrDiag?.missingFromLive || []).map((b) => ({
      url: `${effectiveDomain.replace(/\/+$/, '')}/blog/${b.slug}`,
      reason: 'In Supabase posts table, missing from live SSR & sitemap.xml',
      state: 'Not Indexed',
    })),
  ];

  // Unified inventory rows for the overview blog table
  type InventoryRow = {
    id: string;
    slug: string;
    title: string;
    published: boolean;
    inSitemap: boolean;
    source: 'Supabase' | 'Studio Draft';
    date: string;
    localPost?: BlogPost;
  };

  const inventoryRows: InventoryRow[] = [
    ...supabaseBlogs.map((b) => ({
      id: b.id,
      slug: b.slug,
      title: b.title,
      published: b.published,
      inSitemap: Boolean(b.inSitemap),
      source: 'Supabase' as const,
      date: b.publishedAt ? b.publishedAt.slice(0, 10) : '',
      localPost: posts.find((p) => p.slug?.toLowerCase() === b.slug.toLowerCase()),
    })),
    ...localDraftOnly.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      published: p.status === 'published',
      inSitemap: false,
      source: 'Studio Draft' as const,
      date: p.scheduledDate || '',
      localPost: p,
    })),
  ];

  const filteredInventory = inventoryRows.filter((row) => {
    if (blogFilter === 'published') return row.published;
    if (blogFilter === 'unpublished') return !row.published;
    if (blogFilter === 'unindexed') return row.published && !row.inSitemap;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Live Blog Visibility & Sitemap Root-Cause Fix Banner (Only shown when dreamclerk-landing-page needs the SSR sync fix) */}
      {ssrDiag && !ssrDiag.ssrBlogSyncFixed && (
        <section className="border border-[#fc5d15] rounded-xl bg-[#0a0a0a] text-[#f4f1ea] p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3 max-w-2xl">
              <AlertTriangle className="w-5 h-5 text-[#fc5d15] shrink-0 mt-0.5" />
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                  Live Blog Visibility Fix Required · {ssrDiag.repo || 'dreamclerk-landing-page'}
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[#f4f1ea] mt-0.5">
                  {ssrDiag.missingFromLiveCount} Published Blog Posts Appear Then Vanish / 404 on Refresh
                </h2>
                <p className="text-xs text-[#a8a49c] mt-1 leading-relaxed">
                  {ssrDiag.diagnosis}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePushBlogSsrFix}
                disabled={pushingSsrFix}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                {pushingSsrFix ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                {pushingSsrFix ? 'Pushing Fix...' : 'Push Fix to GitHub'}
              </button>
              <button
                type="button"
                onClick={handleCopySsrPatch}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#f4f1ea] bg-[#171717] hover:bg-[#242424] border border-neutral-700 rounded-lg whitespace-nowrap"
              >
                {copiedPatch ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPatch ? 'Copied Fix' : 'Copy blog.functions.ts'}
              </button>
              {ssrDiag.repoHtmlEditUrl && (
                <a
                  href={ssrDiag.repoHtmlEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#a8a49c] hover:text-[#f4f1ea] border border-neutral-800 rounded-lg whitespace-nowrap"
                >
                  Edit on GitHub
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Executive All-Data Header + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0a0a0a] tracking-tight">
            dreamclerk.com · Live Traffic, Notify Me &amp; Indexing Overview
          </h1>
          <p className="text-xs text-neutral-600 mt-0.5 font-mono">
            {syncData
              ? `Synced ${new Date(syncData.syncedAt).toLocaleTimeString()} · ${syncData.supabase.projectHost || 'Supabase'} · ${syncData.github.repo || 'GitHub'}`
              : 'Syncing live Notify Me signups, Google indexing counts, and published/unpublished blogs...'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            Open 10-Post Daily Engine
          </button>
          <button
            type="button"
            onClick={() => void loadExecutiveSync()}
            disabled={loadingSync}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-white border border-[#0a0a0a]/15 hover:bg-[#ece8de] rounded-lg whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSync ? 'animate-spin' : ''}`} />
            Refresh Live Data
          </button>
        </div>
      </div>

      {/* 4 Executive All-Data KPI Columns */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#0a0a0a]/15 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#0a0a0a]/12">
        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Notify Me Signups</span>
            <button
              type="button"
              onClick={() => onNavigate('notify')}
              className="text-[#b8430d] hover:underline"
            >
              Details &rarr;
            </button>
          </div>
          <div className="mt-2 text-3xl font-bold text-[#0a0a0a] font-mono tabular-nums">
            {loadingSync && !syncData
              ? '—'
              : (syncData?.notify.stats.totalNotifySignups ?? 0).toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-neutral-600">
            <span className="text-[#b8430d] font-bold">
              +{syncData?.notify.stats.todayCount ?? 0} today
            </span>{' '}
            · {syncData?.notify.stats.last7DaysCount ?? 0} (7d) ·{' '}
            {syncData?.notify.stats.last30DaysCount ?? 0} (30d)
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Google Indexed &amp; Crawled</span>
            <button
              type="button"
              onClick={() => onNavigate('indexing')}
              className="text-[#b8430d] hover:underline"
            >
              Sitemap &rarr;
            </button>
          </div>
          <div className="mt-2 text-3xl font-bold text-[#0a0a0a] font-mono tabular-nums">
            {googleIndexedCount}
            <span className="text-base font-normal text-neutral-400">/{sitemapTotal}</span>
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-neutral-600">
            <span className="text-emerald-700 font-bold">{crawledCount} crawled</span> ·{' '}
            <span className={notIndexedCount > 0 ? 'text-[#b8430d] font-bold' : 'text-neutral-600'}>
              {notIndexedCount} not indexed
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Published &amp; Unpublished</span>
            <button
              type="button"
              onClick={() => onNavigate('hub')}
              className="text-[#b8430d] hover:underline"
            >
              Blog Hub &rarr;
            </button>
          </div>
          <div className="mt-2 text-3xl font-bold text-[#0a0a0a] font-mono tabular-nums">
            {totalPublishedCount}
            <span className="text-sm font-sans font-medium text-neutral-500 ml-1.5">published</span>
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-neutral-600">
            <span>{totalUnpublishedCount} unpublished</span> ·{' '}
            <span className={missingFromLiveCount > 0 ? 'text-[#b8430d] font-bold' : 'text-emerald-700'}>
              {missingFromLiveCount > 0 ? `${missingFromLiveCount} pending SSR` : '100% live'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Search Console ({gscData?.days || 28}d)</span>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-[#b8430d] hover:underline"
            >
              GSC &rarr;
            </button>
          </div>
          {gscData ? (
            <>
              <div className="mt-2 text-3xl font-bold text-[#0a0a0a] font-mono tabular-nums">
                {gscData.totals.clicks.toLocaleString()}
                <span className="text-sm font-sans font-medium text-neutral-500 ml-1.5">clicks</span>
              </div>
              <div className="mt-1.5 text-xs font-mono tabular-nums text-neutral-600">
                {gscData.totals.impressions.toLocaleString()} impr · pos{' '}
                {gscData.totals.position > 0 ? gscData.totals.position.toFixed(1) : '—'}
                {gscAlwaysOn ? ' · Always-On' : ''}
              </div>
            </>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="text-xs text-neutral-500">
                {gscConnected ? 'Loading Search Console...' : 'Connect for live clicks & impressions'}
              </div>
              <button
                type="button"
                onClick={onConnectGsc}
                disabled={gscConnecting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors"
              >
                <LineChart className="w-3.5 h-3.5" />
                {gscConnecting ? 'Connecting...' : 'Activate GSC'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Middle Row: Daily Notify Me Chart + Unindexed / Non-Crawled Pages Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Daily Notify Me Signups (14-Day Chart) */}
        <section className="lg:col-span-5 border border-[#0a0a0a]/15 rounded-xl bg-white p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0a0a0a]">Daily Notify Me Signups (14 Days)</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Live waitlist growth from <code className="font-mono">notify_signups</code>
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#b8430d]">
              {syncData?.notify.stats.totalNotifySignups ?? 0} total
            </span>
          </div>

          <div className="h-44 flex items-end gap-1.5 pt-4 border-t border-[#0a0a0a]/10">
            {dailySeries.length === 0 ? (
              <div className="w-full text-center text-xs text-neutral-400 self-center">
                {loadingSync ? 'Loading daily signups...' : 'No signup history loaded yet.'}
              </div>
            ) : (
              dailySeries.map((day) => {
                const pct = Math.max(6, Math.round((day.count / maxDailyNotify) * 100));
                return (
                  <div
                    key={day.date}
                    className="flex-1 flex flex-col items-center justify-end gap-1 h-full group"
                    title={`${day.date}: ${day.count} signups`}
                  >
                    <span className="text-[10px] font-mono tabular-nums text-neutral-500 opacity-0 group-hover:opacity-100 transition-opacity">
                      {day.count}
                    </span>
                    <div
                      className={`w-full rounded-t transition-colors ${
                        day.count > 0 ? 'bg-[#fc5d15] group-hover:bg-[#0a0a0a]' : 'bg-[#ece8de]'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span className="text-[9px] font-mono text-neutral-500">
                      {day.date.slice(8)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Pages Not Indexed Yet & Sitemap Health */}
        <section className="lg:col-span-7 border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#0a0a0a]">
                Pages Not Indexed Yet &amp; Crawl Blockers ({unindexedUrls.length})
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Live check across <span className="font-mono">/sitemap.xml</span> ({sitemapTotal}{' '}
                URLs) and Supabase published posts
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('index-status')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#e8e3d8] border border-[#0a0a0a]/15 rounded-lg transition-colors whitespace-nowrap"
              >
                Open Full Indexed / Not Indexed Page
              </button>
              <button
                type="button"
                onClick={handleFixUncrawledUrls}
                disabled={fixingUncrawled}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {fixingUncrawled ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                {fixingUncrawled ? 'Fixing & Pinging...' : 'Fix Non-Crawled & Ping IndexNow'}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto max-h-56 divide-y divide-[#0a0a0a]/10 text-xs">
            {unindexedUrls.length === 0 ? (
              <div className="p-8 text-center text-neutral-600 flex flex-col items-center gap-1.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span className="font-semibold text-[#0a0a0a]">
                  All sitemap URLs and published blogs are crawled &amp; healthy.
                </span>
              </div>
            ) : (
              unindexedUrls.slice(0, 12).map((item, idx) => (
                <div key={idx} className="px-5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[#0a0a0a] truncate">{item.url}</div>
                    <div className="text-[11px] text-neutral-600 truncate mt-0.5">{item.reason}</div>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#b8430d] shrink-0">
                    {item.state}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Synced Blogs Inventory: Published, Unpublished & Index Visibility */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0a0a0a]">
              All Blog Posts — Published, Unpublished &amp; Google Sitemap Status ({inventoryRows.length})
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Synced from Supabase <code className="font-mono">posts</code> table and local drafts
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-[#0a0a0a]/15 bg-[#ece8de] p-0.5 text-xs font-semibold">
            {(
              [
                ['all', `All (${inventoryRows.length})`],
                ['published', `Published (${totalPublishedCount})`],
                ['unpublished', `Unpublished (${totalUnpublishedCount})`],
                ['unindexed', `Not in Sitemap (${missingFromLiveCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBlogFilter(key)}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  blogFilter === key
                    ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                    : 'text-neutral-700 hover:text-[#0a0a0a]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#f4f1ea] border-b border-[#0a0a0a]/10 text-neutral-700 font-semibold">
              <tr>
                <th className="py-2.5 px-6">Title &amp; Live URL</th>
                <th className="py-2.5 px-3 w-28">Publish State</th>
                <th className="py-2.5 px-3 w-40">Google Sitemap</th>
                <th className="py-2.5 px-3 w-28">Date</th>
                <th className="py-2.5 px-6 text-right w-28">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0a0a0a]/10">
              {filteredInventory.slice(0, 30).map((row) => (
                <tr key={`${row.source}-${row.id}`} className="hover:bg-[#f4f1ea]/50">
                  <td className="py-2.5 px-6">
                    <div className="font-semibold text-[#0a0a0a] line-clamp-1">{row.title}</div>
                    <div className="text-[11px] font-mono text-neutral-500 truncate">
                      /blog/{row.slug}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    <span className={row.published ? 'text-emerald-700 font-bold' : 'text-neutral-500'}>
                      {row.published ? 'Published' : 'Unpublished'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    {!row.published ? (
                      <span className="text-neutral-400">Draft</span>
                    ) : row.inSitemap ? (
                      <span className="text-emerald-700 font-semibold">In sitemap.xml</span>
                    ) : (
                      <span className="text-[#b8430d] font-bold">Missing (SSR Fix)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-neutral-500 whitespace-nowrap">
                    {row.date || '—'}
                  </td>
                  <td className="py-2.5 px-6 text-right whitespace-nowrap">
                    {row.localPost ? (
                      <button
                        type="button"
                        onClick={() => onEditPost(row.localPost!)}
                        className="inline-flex items-center gap-1 font-semibold text-[#0a0a0a] hover:text-[#fc5d15]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    ) : (
                      <a
                        href={`${effectiveDomain.replace(/\/+$/, '')}/blog/${row.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#b8430d] hover:underline"
                      >
                        Live
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
              {filteredInventory.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-neutral-500">
                    No blog posts match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Compact Live Infrastructure Footer Strip */}
      <section className="border border-[#0a0a0a]/12 rounded-xl bg-[#ece8de]/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-[#b8430d]" />
            <strong>Supabase:</strong>{' '}
            {syncData?.supabase.configured ? syncData.supabase.projectHost : 'Not configured'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-[#b8430d]" />
            <strong>GitHub / Cloudflare:</strong>{' '}
            {syncData?.github.configured
              ? `${syncData.github.repo} (${syncData.github.branch})`
              : 'Not linked'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LineChart className="w-3.5 h-3.5 text-[#b8430d]" />
            <strong>GSC:</strong>{' '}
            {gscAlwaysOn ? 'Always-On Service Account' : gscConnected ? 'Live OAuth' : 'Standby'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('audit')}
          className="font-sans font-bold text-[#0a0a0a] hover:text-[#fc5d15]"
        >
          Manage Repo &amp; GSC &rarr;
        </button>
      </section>
    </div>
  );
};
