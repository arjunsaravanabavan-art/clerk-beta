import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  BlogPost,
  GscUrlInspection,
  IndexingRecord,
  IndexingStatus,
  PostStatus,
  SiteProfile,
  WorkspaceView,
} from '../types';
import {
  downloadTextFile,
  generateRobotsTxt,
  generateSitemapXml,
  LiveSitemapEntry,
  normalizeDomain,
} from '../lib/seoUtils';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { connectGoogleWorkspace, getWorkspaceAccessToken } from '../lib/firebase';
import { resolveCanonicalGscResourceId } from '../lib/searchConsole';

function normalizeSitemapCompareUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${host}${path}`.toLowerCase();
  } catch {
    return raw.trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
  }
}

interface IndexingCalendarViewProps {
  site: SiteProfile | null;
  posts: BlogPost[];
  indexingItems: IndexingRecord[];
  gscConnected?: boolean;
  selectedGscSite?: string;
  onInspectGscUrl?: (url: string) => Promise<GscUrlInspection>;
  onAddIndexingItem: (
    item: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateIndexingStatus: (itemId: string, status: IndexingStatus, notes: string) => Promise<void>;
  onDeleteIndexingItem: (itemId: string) => Promise<void>;
  onUpdatePostSchedule: (postId: string, status: PostStatus, scheduledDate: string) => Promise<void>;
  onEditPost: (post: BlogPost) => void;
  onNavigate?: (view: WorkspaceView) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export const IndexingCalendarView: React.FC<IndexingCalendarViewProps> = ({
  site,
  posts,
  indexingItems,
  gscConnected = false,
  selectedGscSite = '',
  onInspectGscUrl,
  onAddIndexingItem,
  onUpdateIndexingStatus,
  onDeleteIndexingItem,
  onUpdatePostSchedule,
  onEditPost,
  onNavigate,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'indexing' | 'calendar'>('indexing');
  const [urlInput, setUrlInput] = useState('');
  const [checkingUrl, setCheckingUrl] = useState(false);
  const [gscInspecting, setGscInspecting] = useState(false);
  const [artifactTab, setArtifactTab] = useState<'sitemap' | 'robots'>('sitemap');
  const [copiedArtifact, setCopiedArtifact] = useState(false);

  // Live Sitemap & IndexNow Submission state
  const [fetchingLiveSitemap, setFetchingLiveSitemap] = useState(false);
  const [liveSitemapInfo, setLiveSitemapInfo] = useState<{
    sitemapUrl: string;
    status: number;
    ok: boolean;
    totalUrls: number;
    urls: LiveSitemapEntry[];
    robotsStatus: number;
    hasSitemapDirective: boolean;
  } | null>(null);
  const [submittingIndexing, setSubmittingIndexing] = useState(false);
  const [forceSubmittingGsc, setForceSubmittingGsc] = useState(false);
  const [gscForceResult, setGscForceResult] = useState<{
    submittedViaApi: boolean;
    targetProperty: string;
    message: string;
    submittedAtFromGsc?: string;
    gscSitemapsUrl: string;
  } | null>(null);
  const [indexingSubmitResult, setIndexingSubmitResult] = useState<{
    sitemapReachable: boolean;
    sitemapStatus: number;
    submittedCount: number;
    indexNowStatus: number;
    indexNowMessage: string;
    keyLocation: string;
    indexNowKey: string;
    gscSitemapUrl: string;
  } | null>(null);

  // Always-on Live Sitemap Crawl & Blog SSR health state
  const [crawlSummary, setCrawlSummary] = useState<{
    totalSitemapUrls: number;
    crawledCount: number;
    indexedCount: number;
    notIndexedCount: number;
    nonCrawledUrls: Array<{ url: string; status: number; reason: string }>;
    missingFromSitemapCount: number;
  } | null>(null);
  const [ssrStatus, setSsrStatus] = useState<{
    ssrBlogSyncFixed: boolean;
    liveSitemapBlogCount: number;
    supabasePublishedCount: number;
    missingFromLiveCount: number;
    repoHtmlEditUrl: string;
    fixedSource: string;
    diagnosis: string;
  } | null>(null);
  const [fixingNonCrawled, setFixingNonCrawled] = useState(false);
  const [nonCrawledResult, setNonCrawledResult] = useState<{
    checkedCount: number;
    submittedCount: number;
    indexNowAccepted: boolean;
    indexNowStatus: number;
    indexNowDiagnostic: string;
    webSubPinged: boolean;
  } | null>(null);
  const [fixingSsr, setFixingSsr] = useState(false);
  const [copiedSsrFix, setCopiedSsrFix] = useState(false);

  const effectiveDomain = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const effectiveBrand = site?.brandName || 'Dreamclerk';

  // Calendar state
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const loadAlwaysOnSitemapHealth = useCallback(async () => {
    try {
      const [syncRes, ssrRes] = await Promise.all([
        apiFetch(`/api/dashboard/unified-sync?domain=${encodeURIComponent(effectiveDomain)}`),
        apiFetch('/api/github/blog-ssr-status'),
      ]);
      if (syncRes.ok) {
        const syncData = await syncRes.json();
        setCrawlSummary({
          totalSitemapUrls: Number(syncData?.indexing?.totalSitemapUrls || 0),
          crawledCount: Number(syncData?.indexing?.crawledCount || 0),
          indexedCount: Number(syncData?.indexing?.indexedCount || 0),
          notIndexedCount: Number(syncData?.indexing?.notIndexedCount || 0),
          nonCrawledUrls: Array.isArray(syncData?.indexing?.nonCrawledUrls)
            ? syncData.indexing.nonCrawledUrls
            : [],
          missingFromSitemapCount: Number(syncData?.blogSummary?.missingFromSitemapCount || 0),
        });
      }
      if (ssrRes.ok) {
        const ssrData = await ssrRes.json();
        setSsrStatus(ssrData);
      }
    } catch {
      // Non-fatal
    }
  }, [effectiveDomain]);

  const handleFixNonCrawled = async () => {
    setFixingNonCrawled(true);
    try {
      const urls = (crawlSummary?.nonCrawledUrls || []).map((u) => u.url);
      const res = await apiFetch('/api/seo/fix-uncrawled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: effectiveDomain,
          urls:
            urls.length > 0
              ? urls
              : [`${effectiveDomain}/`, `${effectiveDomain}/blog`, `${effectiveDomain}/sitemap.xml`],
        }),
      });
      const parsed = await parseJsonSafe<{
        checkedCount?: number;
        fixedUrlsCount?: number;
        submittedCount?: number;
        indexNowStatus?: number;
        indexNowAccepted?: boolean;
        indexNowDiagnostic?: string;
        webSubPinged?: boolean;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Non-crawled fix failed.');
      }
      const submittedCount = Number(parsed.data.submittedCount ?? parsed.data.fixedUrlsCount ?? 0);
      setNonCrawledResult({
        checkedCount: Number(parsed.data.checkedCount ?? 0),
        submittedCount,
        indexNowAccepted: Boolean(parsed.data.indexNowAccepted),
        indexNowStatus: Number(parsed.data.indexNowStatus ?? 0),
        indexNowDiagnostic: String(parsed.data.indexNowDiagnostic || ''),
        webSubPinged: Boolean(parsed.data.webSubPinged),
      });
      onNotify(
        parsed.data.indexNowAccepted ? 'success' : 'info',
        `Diagnosed ${parsed.data.checkedCount ?? 0} & pinged ${submittedCount} URL(s) via IndexNow`,
        parsed.data.indexNowDiagnostic || `HTTP ${parsed.data.indexNowStatus || 'OK'}`
      );
      await loadAlwaysOnSitemapHealth();
    } catch (err) {
      onNotify('error', 'Fix non-crawled failed', err instanceof Error ? err.message : String(err));
    } finally {
      setFixingNonCrawled(false);
    }
  };

  const handlePushBlogSsrFix = async () => {
    setFixingSsr(true);
    try {
      const res = await apiFetch('/api/github/fix-blog-ssr', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        onNotify('success', 'Pushed Sitemap & Blog SSR Fix to GitHub', data.message);
        await loadAlwaysOnSitemapHealth();
      } else {
        onNotify(
          'info',
          'GitHub token is read-only — copy fixed file or enable Contents: Read & write',
          data.error || 'Paste src/lib/blog.functions.ts on GitHub to trigger Cloudflare auto-deploy.'
        );
      }
    } catch (err) {
      onNotify('error', 'GitHub SSR fix failed', err instanceof Error ? err.message : String(err));
    } finally {
      setFixingSsr(false);
    }
  };

  const handleCopySsrFix = async () => {
    if (!ssrStatus?.fixedSource) return;
    await navigator.clipboard.writeText(ssrStatus.fixedSource);
    setCopiedSsrFix(true);
    setTimeout(() => setCopiedSsrFix(false), 2000);
    onNotify('success', 'Copied fixed src/lib/blog.functions.ts', 'Paste into GitHub to update live /sitemap.xml & /blog.');
  };

  const handleFetchLiveSitemap = async (silent = false) => {
    setFetchingLiveSitemap(true);
    try {
      const res = await apiFetch('/api/seo/live-sitemap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: effectiveDomain }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not fetch live sitemap.xml.');
      setLiveSitemapInfo({
        sitemapUrl: data.sitemapUrl || `${effectiveDomain}/sitemap.xml`,
        status: Number(data.status || 0),
        ok: Boolean(data.ok),
        totalUrls: Number(data.totalUrls || 0),
        urls: Array.isArray(data.urls) ? data.urls : [],
        robotsStatus: Number(data.robotsStatus || 0),
        hasSitemapDirective: Boolean(data.hasSitemapDirective),
      });
      if (!silent) {
        onNotify(
          'success',
          `Fetched live sitemap (${data.totalUrls || 0} URLs)`,
          `${data.sitemapUrl} (HTTP ${data.status})`
        );
      }
    } catch (err) {
      if (!silent) {
        onNotify('error', 'Live sitemap fetch failed', err instanceof Error ? err.message : String(err));
      }
    } finally {
      setFetchingLiveSitemap(false);
    }
  };

  useEffect(() => {
    handleFetchLiveSitemap(true);
    loadAlwaysOnSitemapHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDomain]);

  const sitemapXml = useMemo(
    () => generateSitemapXml(site, posts, indexingItems, liveSitemapInfo?.urls || []),
    [site, posts, indexingItems, liveSitemapInfo?.urls]
  );
  const robotsTxt = useMemo(() => generateRobotsTxt(site), [site]);

  const [pushingTrackedToSitemap, setPushingTrackedToSitemap] = useState(false);
  const [sitemapPushReport, setSitemapPushReport] = useState<{
    ok: boolean;
    message: string;
    commitUrl?: string;
    deployNote?: string;
    addedCount: number;
  } | null>(null);

  const liveSitemapUrlSet = useMemo(() => {
    const set = new Set<string>();
    for (const entry of liveSitemapInfo?.urls || []) {
      if (entry.loc) {
        set.add(normalizeSitemapCompareUrl(entry.loc));
      }
    }
    return set;
  }, [liveSitemapInfo?.urls]);

  const missingTrackedFromSitemap = useMemo(() => {
    if (!liveSitemapInfo?.ok) return [];
    return indexingItems.filter(
      (item) => !liveSitemapUrlSet.has(normalizeSitemapCompareUrl(item.url))
    );
  }, [indexingItems, liveSitemapInfo?.ok, liveSitemapUrlSet]);

  const handleSyncLiveSitemapToTracker = async () => {
    const liveUrls = liveSitemapInfo?.urls || [];
    if (liveUrls.length === 0) {
      onNotify('info', 'Fetch live sitemap first to import URLs');
      return;
    }
    const existing = new Set(indexingItems.map((i) => normalizeSitemapCompareUrl(i.url)));
    const missing = liveUrls.filter(
      (u) => u.loc && !existing.has(normalizeSitemapCompareUrl(u.loc))
    );
    if (missing.length === 0) {
      onNotify('info', `All ${liveUrls.length} live sitemap URLs are already in your Tracked URLs list`);
      return;
    }
    for (const entry of missing) {
      await onAddIndexingItem({
        url: entry.loc,
        title: entry.loc.replace(/^https?:\/\//, ''),
        canonicalUrl: entry.loc,
        schemaTypes: ['Live Sitemap'],
        status: 'Submitted',
        notes: `Verified in live ${liveSitemapInfo?.sitemapUrl}${entry.lastmod ? ` · lastmod ${entry.lastmod}` : ''}`,
      });
    }
    onNotify('success', `Synced all ${missing.length} live sitemap URLs into Tracked URLs`);
  };

  const handlePushMissingTrackedToSitemap = async () => {
    setPushingTrackedToSitemap(true);
    setSitemapPushReport(null);
    try {
      const customUrls = missingTrackedFromSitemap.map((item) => item.url);
      const res = await apiFetch('/api/seo/publish-and-sync-sitemap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customUrls,
          addAllMissingToSitemap: true,
        }),
      });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        needsWritePermission?: boolean;
        githubError?: string;
        error?: string;
        message?: string;
        commitUrl?: string;
        deployNote?: string;
        addedCustomPaths?: string[];
        committedFiles?: Array<{ path: string; commitUrl: string }>;
      }>(res);
      const data = parsed.data;
      if (!res.ok || !data || data.success === false) {
        const errMsg =
          data?.githubError || data?.error || data?.message || parsed.rawSnippet || 'Could not update sitemap.xml on GitHub.';
        setSitemapPushReport({
          ok: false,
          message: errMsg,
          addedCount: 0,
        });
        onNotify(
          data?.needsWritePermission ? 'info' : 'error',
          data?.needsWritePermission
            ? 'GitHub write token needed to update sitemap.xml'
            : 'GitHub Sitemap Commit Failed',
          errMsg
        );
        return;
      }

      const firstCommitUrl = data.commitUrl || data.committedFiles?.[0]?.commitUrl;
      setSitemapPushReport({
        ok: true,
        message:
          data.message || `Committed ${customUrls.length} missing URL(s) to GitHub sitemap route!`,
        commitUrl: firstCommitUrl,
        deployNote: data.deployNote,
        addedCount: data.addedCustomPaths?.length ?? customUrls.length,
      });
      onNotify(
        'success',
        `Committed ${data.addedCustomPaths?.length ?? customUrls.length} URL(s) to GitHub sitemap & pinged IndexNow!`,
        data.deployNote || data.message
      );
      await handleFetchLiveSitemap(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSitemapPushReport({ ok: false, message: msg, addedCount: 0 });
      onNotify('error', 'Sitemap sync failed', msg);
    } finally {
      setPushingTrackedToSitemap(false);
    }
  };

  const handleSubmitIndexNowAndVerify = async () => {
    setSubmittingIndexing(true);
    try {
      const publishedBlogUrls = posts
        .filter((p) => p.status === 'published')
        .map((p) => `${effectiveDomain}/blog/${p.slug}`);
      const trackedUrls = indexingItems.map((i) => i.url);
      const liveUrls = (liveSitemapInfo?.urls || []).map((u) => u.loc);
      const combinedUrls = Array.from(
        new Set([`${effectiveDomain}/`, `${effectiveDomain}/blog`, ...publishedBlogUrls, ...trackedUrls, ...liveUrls])
      ).slice(0, 100);

      const res = await apiFetch('/api/seo/submit-indexing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: effectiveDomain,
          urls: combinedUrls,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Indexing submission failed.');

      setIndexingSubmitResult({
        sitemapReachable: Boolean(data.sitemapReachable),
        sitemapStatus: Number(data.sitemapStatus || 0),
        submittedCount: Number(data.submittedCount || 0),
        indexNowStatus: Number(data.indexNowStatus || 0),
        indexNowMessage: String(data.indexNowMessage || ''),
        keyLocation: String(data.keyLocation || ''),
        indexNowKey: String(data.indexNowKey || ''),
        gscSitemapUrl: String(data.gscSitemapUrl || ''),
      });

      onNotify(
        data.indexNowStatus === 200 || data.indexNowStatus === 202 ? 'success' : 'info',
        `Verified live sitemap (HTTP ${data.sitemapStatus}) & pinged IndexNow (${data.submittedCount} URLs)`,
        data.indexNowMessage
      );
    } catch (err) {
      onNotify('error', 'Indexing submission failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingIndexing(false);
    }
  };

  const handleCheckAndTrackUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = urlInput.trim() || effectiveDomain;
    if (!target) return;

    setCheckingUrl(true);
    try {
      const res = await apiFetch('/api/ai/indexing-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target, brandName: effectiveBrand }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Indexing check failed.');

      const validStatuses: IndexingStatus[] = ['Draft', 'Ready to Submit', 'Submitted', 'Indexed'];
      const recStatus: IndexingStatus = validStatuses.includes(data.recommendedStatus)
        ? data.recommendedStatus
        : 'Ready to Submit';

      await onAddIndexingItem({
        url: data.url || target,
        title: String(data.title || target),
        canonicalUrl: String(data.canonicalUrl || data.url || target),
        schemaTypes: Array.isArray(data.schemaTypes) ? data.schemaTypes : ['WebPage'],
        status: recStatus,
        notes: String(data.notes || 'Ready for Google Search Console URL Inspection.'),
      });

      setUrlInput('');
      onNotify('success', 'URL analyzed and added to Indexing Tracker');
    } catch (err) {
      onNotify('error', 'Indexing diagnostic failed', err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUrl(false);
    }
  };

  const handleLiveGscInspect = async () => {
    if (!onInspectGscUrl) return;
    const target = urlInput.trim() || effectiveDomain;
    if (!target) {
      onNotify('info', 'Enter a URL to inspect in Google Search Console');
      return;
    }
    setGscInspecting(true);
    try {
      const res = await onInspectGscUrl(target);
      const isIndexed =
        res.verdict === 'PASS' || res.coverageState.toLowerCase().includes('indexed');
      const status: IndexingStatus = isIndexed
        ? 'Indexed'
        : res.coverageState.toLowerCase().includes('crawled') ||
            res.coverageState.toLowerCase().includes('discovered')
          ? 'Submitted'
          : 'Ready to Submit';

      await onAddIndexingItem({
        url: res.inspectionUrl,
        title: res.inspectionUrl.replace(/^https?:\/\//, ''),
        canonicalUrl: res.googleCanonical || res.userCanonical || res.inspectionUrl,
        schemaTypes: ['Google Search Console Live'],
        status,
        notes: `${res.coverageState} · Fetch: ${res.pageFetchState}${
          res.lastCrawlTime ? ` · Crawled: ${new Date(res.lastCrawlTime).toLocaleDateString()}` : ''
        }`,
      });
      setUrlInput('');
      onNotify('success', `Live GSC Verdict: ${res.verdict}`, res.coverageState);
    } catch (err) {
      onNotify(
        'error',
        'Live GSC URL Inspection failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setGscInspecting(false);
    }
  };

  const handleSyncPublishedPosts = async () => {
    const existingUrls = new Set(indexingItems.map((i) => i.url));
    const publishedToSync = posts.filter(
      (p) => p.status === 'published' && !existingUrls.has(`${effectiveDomain}/blog/${p.slug}`)
    );
    if (publishedToSync.length === 0) {
      onNotify('info', 'All published Blog Hub URLs are already tracked');
      return;
    }

    for (const p of publishedToSync) {
      const url = `${effectiveDomain}/blog/${p.slug}`;
      await onAddIndexingItem({
        url,
        title: p.title,
        canonicalUrl: url,
        schemaTypes: ['Article', 'BreadcrumbList', ...(p.faqs.length > 0 ? ['FAQPage'] : [])],
        status: 'Ready to Submit',
        notes: `Published blog post (${p.wordCount} words, SEO ${p.seoScore}/100). Merged into sitemap.xml & ready for submission.`,
      });
    }
    onNotify('success', `Added ${publishedToSync.length} published blog URLs to Indexing Tracker`);
  };

  const handleCopyArtifact = async () => {
    const content = artifactTab === 'sitemap' ? sitemapXml : robotsTxt;
    await navigator.clipboard.writeText(content);
    setCopiedArtifact(true);
    setTimeout(() => setCopiedArtifact(false), 1600);
    onNotify('success', `Copied ${artifactTab === 'sitemap' ? 'sitemap.xml' : 'robots.txt'}`);
  };

  // Calendar Grid calculation
  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [monthCursor]);

  const postsByDate = useMemo(() => {
    const map: Record<string, BlogPost[]> = {};
    for (const p of posts) {
      if (!p.scheduledDate) continue;
      if (!map[p.scheduledDate]) map[p.scheduledDate] = [];
      map[p.scheduledDate].push(p);
    }
    return map;
  }, [posts]);

  const monthLabel = monthCursor.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header + View Tabs */}
      <div className="border border-neutral-200 rounded-xl bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-neutral-950">
            Indexing Center &amp; Editorial Calendar
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Keep Google crawling fresh pages fast and maintain consistent publishing cadence
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
          <button
            type="button"
            onClick={() => setActiveTab('indexing')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'indexing'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Globe className={`w-3.5 h-3.5 ${activeTab === 'indexing' ? 'text-orange-500' : ''}`} />
            Indexing &amp; Sitemap
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'calendar'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Calendar className={`w-3.5 h-3.5 ${activeTab === 'calendar' ? 'text-orange-500' : ''}`} />
            Editorial Calendar
          </button>
        </div>
      </div>

      {activeTab === 'indexing' ? (
        <div className="space-y-6">
          {/* Always-On Google Indexing & Sitemap Health Strip */}
          {crawlSummary && (
            <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0a0a0a]">
                    Always-On Google Sitemap &amp; Crawl Monitor
                  </h2>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Real-time check of crawled, indexed, and non-crawled URLs across{' '}
                    <code className="font-mono text-[#0a0a0a]">{effectiveDomain}/sitemap.xml</code>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('index-status')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#e8e3d8] border border-[#0a0a0a]/15 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Indexed &amp; Not Indexed Page
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleFixNonCrawled}
                    disabled={fixingNonCrawled}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {fixingNonCrawled ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    {fixingNonCrawled ? 'Fixing & Pinging...' : 'Fix Non-Crawled & Ping IndexNow'}
                  </button>
                </div>
              </div>

              {nonCrawledResult && (
                <div className="px-6 py-3 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold">
                      {nonCrawledResult.indexNowAccepted
                        ? `IndexNow Accepted (HTTP ${nonCrawledResult.indexNowStatus})`
                        : `IndexNow HTTP ${nonCrawledResult.indexNowStatus || 'ERR'}`}
                    </span>{' '}
                    · {nonCrawledResult.submittedCount} URL(s) submitted · {nonCrawledResult.checkedCount} probed live
                    {nonCrawledResult.webSubPinged ? ' · Google WebSub RSS pinged' : ''}
                    {nonCrawledResult.indexNowDiagnostic ? ` — ${nonCrawledResult.indexNowDiagnostic}` : ''}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#0a0a0a]/10">
                <div className="p-4">
                  <div className="text-[11px] font-mono uppercase text-neutral-500">Sitemap URLs</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0a0a0a] mt-1">
                    {crawlSummary.totalSitemapUrls}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-mono uppercase text-neutral-500">Crawled (HTTP 200)</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                    {crawlSummary.crawledCount}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-mono uppercase text-neutral-500">Indexed Ready</div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0a0a0a] mt-1">
                    {crawlSummary.indexedCount}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-mono uppercase text-neutral-500">
                    Not Indexed / Missing
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums text-[#fc5d15] mt-1">
                    {crawlSummary.notIndexedCount + crawlSummary.missingFromSitemapCount}
                  </div>
                </div>
              </div>

              {ssrStatus && !ssrStatus.ssrBlogSyncFixed && (
                <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4 border-t border-[#1c1c1c]">
                  <div className="flex items-start gap-3 max-w-2xl">
                    <AlertTriangle className="w-4 h-4 text-[#fc5d15] shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <span className="font-bold text-[#fc5d15]">
                        {ssrStatus.missingFromLiveCount} published Supabase blog posts are missing
                        from live /sitemap.xml:
                      </span>{' '}
                      <span className="text-[#d6d2c9]">{ssrStatus.diagnosis}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handlePushBlogSsrFix}
                      disabled={fixingSsr}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap disabled:opacity-60"
                    >
                      {fixingSsr ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wrench className="w-3.5 h-3.5" />
                      )}
                      {fixingSsr ? 'Pushing...' : 'Push Sitemap Fix to GitHub'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopySsrFix}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#f4f1ea] bg-[#1a1a1a] hover:bg-[#262626] border border-[#333] rounded-lg whitespace-nowrap"
                    >
                      {copiedSsrFix ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedSsrFix ? 'Copied' : 'Copy blog.functions.ts'}
                    </button>
                    {ssrStatus.repoHtmlEditUrl && (
                      <a
                        href={ssrStatus.repoHtmlEditUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#fc5d15] hover:underline whitespace-nowrap"
                      >
                        Edit on GitHub
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Live Sitemap Sync & Indexing Submission Hub */}
          <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  Live Sitemap Sync &amp; Submission Hub ({effectiveBrand})
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Reads live <code className="font-mono text-neutral-900">{effectiveDomain}/sitemap.xml</code>, merges your newly published Blog Hub posts automatically, and submits URLs via IndexNow + Google Search Console.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleFetchLiveSitemap(false)}
                  disabled={fetchingLiveSitemap}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {fetchingLiveSitemap ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-orange-600" />
                  )}
                  Fetch Live Sitemap
                </button>
                <button
                  type="button"
                  onClick={handleSyncLiveSitemapToTracker}
                  disabled={!liveSitemapInfo || liveSitemapInfo.totalUrls === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5 text-orange-600" />
                  Sync Live URLs to Tracker
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setForceSubmittingGsc(true);
                    try {
                      const canonicalOrig = effectiveDomain.replace(/^https?:\/\/dreamclerk\.com/i, 'https://www.dreamclerk.com');
                      const gscResId = resolveCanonicalGscResourceId(selectedGscSite, canonicalOrig);
                      let token = getWorkspaceAccessToken() || '';
                      if (!token) {
                        const authRes = await connectGoogleWorkspace();
                        token = authRes.accessToken || '';
                        if (!token) {
                          throw new Error('Google sign-in did not return an OAuth token. Please allow Search Console access.');
                        }
                      }
                      const run = async (bearer: string) => {
                        const r = await apiFetch('/api/gsc/submit-sitemap', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            domain: canonicalOrig,
                            sitemapUrl: `${canonicalOrig}/sitemap.xml`,
                            gscSiteUrl: gscResId,
                            gscAccessToken: bearer,
                            forceReset: true,
                          }),
                        });
                        const p = await parseJsonSafe<{
                          submittedViaApi: boolean;
                          targetProperty: string;
                          message: string;
                          submittedAtFromGsc?: string;
                          gscSitemapsUrl: string;
                          needsReconnectForWrite?: boolean;
                          error?: string;
                        }>(r);
                        if (!r.ok || !p.data) {
                          throw new Error(p.data?.error || p.rawSnippet || 'GSC submit failed.');
                        }
                        return p.data;
                      };
                      let resData = await run(token);
                      if (!resData.submittedViaApi && resData.needsReconnectForWrite) {
                        const reAuth = await connectGoogleWorkspace();
                        if (reAuth.accessToken) {
                          resData = await run(reAuth.accessToken);
                        }
                      }
                      setGscForceResult(resData);
                      onNotify(
                        resData.submittedViaApi ? 'success' : 'error',
                        resData.submittedViaApi
                          ? `Sitemap submitted to ${resData.targetProperty} (Date Updated!)`
                          : 'GSC Sitemap submit needs permission',
                        resData.message
                      );
                    } catch (err) {
                      onNotify('error', 'GSC Sitemap submit failed', err instanceof Error ? err.message : String(err));
                    } finally {
                      setForceSubmittingGsc(false);
                    }
                  }}
                  disabled={forceSubmittingGsc}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {forceSubmittingGsc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  {forceSubmittingGsc
                    ? 'Submitting to GSC...'
                    : `Force Submit Sitemap to GSC (${resolveCanonicalGscResourceId(selectedGscSite, effectiveDomain)})`}
                </button>
                <button
                  type="button"
                  onClick={handleSubmitIndexNowAndVerify}
                  disabled={submittingIndexing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {submittingIndexing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {submittingIndexing ? 'Submitting...' : 'Submit via IndexNow & Verify'}
                </button>
              </div>
            </div>

            {gscForceResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-3 ${
                  gscForceResult.submittedViaApi
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-bold">
                    {gscForceResult.submittedViaApi
                      ? `GSC Submitted Date Updated (${gscForceResult.targetProperty})`
                      : `GSC Sitemap Action Needed (${gscForceResult.targetProperty})`}
                  </div>
                  <div>{gscForceResult.message}</div>
                </div>
                <a
                  href={gscForceResult.gscSitemapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold underline whitespace-nowrap"
                >
                  Verify in {gscForceResult.targetProperty} <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {liveSitemapInfo && (
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-neutral-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 bg-neutral-50/70">
                <div className="p-3.5">
                  <div className="text-[11px] font-medium text-neutral-500">Live Sitemap Status</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-0.5 text-neutral-950">
                    HTTP {liveSitemapInfo.status}{' '}
                    <span className={liveSitemapInfo.ok ? 'text-green-700' : 'text-red-700'}>
                      ({liveSitemapInfo.ok ? 'Reachable' : 'Check Needed'})
                    </span>
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-medium text-neutral-500">URLs in Live Sitemap</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-0.5 text-neutral-950">
                    {liveSitemapInfo.totalUrls} live + {posts.filter((p) => p.status === 'published').length} new posts
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] font-medium text-neutral-500">robots.txt Crawlability</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-0.5 text-neutral-950">
                    HTTP {liveSitemapInfo.robotsStatus} ·{' '}
                    <span className={liveSitemapInfo.hasSitemapDirective ? 'text-green-700' : 'text-orange-600'}>
                      {liveSitemapInfo.hasSitemapDirective ? 'Sitemap Linked' : 'Add Sitemap Line'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {indexingSubmitResult && (
              <div className="p-4 rounded-lg bg-neutral-950 text-white text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-orange-400">
                    Submission Report · {indexingSubmitResult.submittedCount} URLs Checked
                  </span>
                  <a
                    href={indexingSubmitResult.gscSitemapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-white hover:text-orange-400 underline"
                  >
                    Submit Sitemap in Google Search Console
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <div className="text-neutral-300">
                  Live sitemap HTTP {indexingSubmitResult.sitemapStatus} · {indexingSubmitResult.indexNowMessage}
                </div>
                {indexingSubmitResult.indexNowStatus !== 200 &&
                  indexingSubmitResult.indexNowStatus !== 202 && (
                    <div className="text-neutral-400 font-mono text-[11px]">
                      Tip: Host a plain text file at {indexingSubmitResult.keyLocation} containing{' '}
                      <span className="text-white">{indexingSubmitResult.indexNowKey}</span> for instant 200/202 IndexNow acceptance.
                    </div>
                  )}
              </div>
            )}
          </section>

          {/* AI Crawl & Indexing Check Input */}
          <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  AI Crawl &amp; URL Indexing Diagnostics
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Inspect any {effectiveBrand} URL to verify canonicals, schema readiness, and Google crawlability
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncPublishedPosts}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-orange-600" />
                Sync Published Blog URLs
              </button>
            </div>

            <form onSubmit={handleCheckAndTrackUrl} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={`${effectiveDomain}/internship-tracks`}
                className="flex-1 px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
              />
              <button
                type="submit"
                disabled={checkingUrl}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {checkingUrl ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Globe className="w-4 h-4" />
                )}
                {checkingUrl ? 'Inspecting URL...' : 'AI Crawl Check'}
              </button>
              {gscConnected && selectedGscSite && onInspectGscUrl && (
                <button
                  type="button"
                  onClick={handleLiveGscInspect}
                  disabled={gscInspecting}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {gscInspecting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                  ) : (
                    <Check className="w-4 h-4 text-orange-500" />
                  )}
                  {gscInspecting ? 'Querying GSC...' : 'Live GSC Inspect'}
                </button>
              )}
            </form>
          </section>

          {/* URL Indexing Status Table */}
          <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-neutral-950">
                  Tracked URLs ({indexingItems.length})
                  {liveSitemapInfo?.ok && (
                    <span className="ml-2 text-xs font-mono font-normal text-neutral-500">
                      · {indexingItems.length - missingTrackedFromSitemap.length} in sitemap.xml ·{' '}
                      <span
                        className={
                          missingTrackedFromSitemap.length > 0
                            ? 'text-orange-600 font-semibold'
                            : 'text-green-700 font-semibold'
                        }
                      >
                        {missingTrackedFromSitemap.length} missing from sitemap
                      </span>
                    </span>
                  )}
                </h2>
                <span className="text-xs text-neutral-500">
                  Every tracked link is verified live against{' '}
                  <code className="font-mono text-neutral-800">{effectiveDomain}/sitemap.xml</code>
                </span>
              </div>

              {missingTrackedFromSitemap.length > 0 && (
                <button
                  type="button"
                  onClick={handlePushMissingTrackedToSitemap}
                  disabled={pushingTrackedToSitemap}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {pushingTrackedToSitemap ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  {pushingTrackedToSitemap
                    ? 'Committing to GitHub...'
                    : `Add ${missingTrackedFromSitemap.length} Missing Tracked URL(s) to Sitemap`}
                </button>
              )}
            </div>

            {sitemapPushReport && (
              <div
                className={`px-6 py-3 border-b text-xs flex flex-wrap items-center justify-between gap-3 ${
                  sitemapPushReport.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-bold">{sitemapPushReport.message}</div>
                  {sitemapPushReport.deployNote && (
                    <div className="text-[11px] opacity-85">{sitemapPushReport.deployNote}</div>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {sitemapPushReport.commitUrl && (
                    <a
                      href={sitemapPushReport.commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold underline"
                    >
                      View GitHub Commit <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleFetchLiveSitemap(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-neutral-300 font-semibold text-neutral-900 hover:bg-neutral-100"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Re-verify Live Sitemap
                  </button>
                </div>
              </div>
            )}

            {indexingItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-neutral-500">
                Inspect a URL above or click &ldquo;Sync Live URLs to Tracker&rdquo; to track every
                URL in <code className="font-mono">sitemap.xml</code>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                      <th className="py-2.5 px-6">URL &amp; Schema</th>
                      <th className="py-2.5 px-4">In Sitemap</th>
                      <th className="py-2.5 px-4">Diagnostics</th>
                      <th className="py-2.5 px-4">Indexing Status</th>
                      <th className="py-2.5 px-6 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {indexingItems.map((item) => {
                      const inLiveSitemap = liveSitemapUrlSet.has(
                        normalizeSitemapCompareUrl(item.url)
                      );
                      return (
                        <tr key={item.id} className="hover:bg-neutral-50">
                          <td className="py-3 px-6 max-w-sm">
                            <div className="font-semibold text-neutral-950 truncate">{item.title}</div>
                            <div className="font-mono text-orange-600 truncate mt-0.5">{item.url}</div>
                            {item.schemaTypes.length > 0 && (
                              <div className="text-neutral-500 mt-0.5">
                                Schema: {item.schemaTypes.join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px]">
                            {!liveSitemapInfo?.ok ? (
                              <span className="text-neutral-400">Checking...</span>
                            ) : inLiveSitemap ? (
                              <span className="text-green-700 font-semibold">Yes (In Sitemap)</span>
                            ) : (
                              <span className="text-orange-600 font-semibold">Missing</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-neutral-600 max-w-md">{item.notes}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <select
                              value={item.status}
                              onChange={(e) =>
                                onUpdateIndexingStatus(
                                  item.id,
                                  e.target.value as IndexingStatus,
                                  item.notes
                                )
                              }
                              aria-label={`Indexing status for ${item.url}`}
                              className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg bg-white focus:outline-none focus:border-orange-600 ${
                                item.status === 'Indexed'
                                  ? 'text-green-700 border-green-300'
                                  : item.status === 'Submitted'
                                    ? 'text-orange-600 border-orange-300'
                                    : item.status === 'Ready to Submit'
                                      ? 'text-neutral-950 border-neutral-400'
                                      : 'text-neutral-600 border-neutral-300'
                              }`}
                            >
                              <option value="Draft">Draft</option>
                              <option value="Ready to Submit">Ready to Submit</option>
                              <option value="Submitted">Submitted</option>
                              <option value="Indexed">Indexed</option>
                            </select>
                          </td>
                          <td className="py-3 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteIndexingItem(item.id)}
                              className="p-1.5 text-neutral-400 hover:text-red-600 rounded-md transition-colors"
                              aria-label="Remove tracked URL"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Auto-Generated Sitemap.xml & Robots.txt */}
          <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
                <button
                  type="button"
                  onClick={() => setArtifactTab('sitemap')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    artifactTab === 'sitemap'
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  sitemap.xml
                </button>
                <button
                  type="button"
                  onClick={() => setArtifactTab('robots')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    artifactTab === 'robots'
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  robots.txt
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyArtifact}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                >
                  {copiedArtifact ? (
                    <Check className="w-3.5 h-3.5 text-green-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedArtifact ? 'Copied' : 'Copy File'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      artifactTab === 'sitemap' ? 'sitemap.xml' : 'robots.txt',
                      artifactTab === 'sitemap' ? sitemapXml : robotsTxt,
                      artifactTab === 'sitemap' ? 'application/xml' : 'text/plain'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>

            <pre className="p-5 bg-neutral-950 text-neutral-100 text-xs font-mono overflow-x-auto max-h-72 leading-relaxed">
              {artifactTab === 'sitemap' ? sitemapXml : robotsTxt}
            </pre>

            <div className="px-6 py-4 bg-neutral-50 border-t border-neutral-200 text-xs text-neutral-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                Upload <code className="font-mono text-neutral-950">sitemap.xml</code> and{' '}
                <code className="font-mono text-neutral-950">robots.txt</code> to your site root, then
                submit <code className="font-mono text-neutral-950">/sitemap.xml</code> in Google
                Search Console.
              </span>
              <a
                href={`https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(resolveCanonicalGscResourceId(selectedGscSite, effectiveDomain))}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-orange-600 hover:underline whitespace-nowrap"
              >
                Open Existing GSC Sitemaps ({resolveCanonicalGscResourceId(selectedGscSite, effectiveDomain)}) &rarr;
              </a>
            </div>
          </section>
        </div>
      ) : (
        /* EDITORIAL CALENDAR TAB */
        <div className="space-y-6">
          <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-neutral-950">{monthLabel}</h2>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setMonthCursor(
                      new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1)
                    )
                  }
                  className="p-2 border border-neutral-300 rounded-lg hover:bg-neutral-50 text-neutral-800"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setMonthCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-3 py-2 text-xs font-semibold border border-neutral-300 rounded-lg hover:bg-neutral-50 text-neutral-900"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMonthCursor(
                      new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1)
                    )
                  }
                  className="p-2 border border-neutral-300 rounded-lg hover:bg-neutral-50 text-neutral-800"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <div key={day} className="py-2 px-3 text-center">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-neutral-100">
              {calendarDays.map((cell, idx) => {
                const dayPosts = cell.dateStr ? postsByDate[cell.dateStr] || [] : [];
                return (
                  <div
                    key={idx}
                    className={`min-h-[104px] p-2.5 ${
                      cell.dayNum ? 'bg-white' : 'bg-neutral-50'
                    }`}
                  >
                    {cell.dayNum && (
                      <div className="text-xs font-mono tabular-nums text-neutral-500 mb-1.5">
                        {cell.dayNum}
                      </div>
                    )}
                    <div className="space-y-1">
                      {dayPosts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onEditPost(p)}
                          className={`w-full text-left px-2 py-1 rounded text-[11px] font-semibold truncate transition-colors ${
                            p.status === 'published'
                              ? 'bg-neutral-950 text-white hover:bg-neutral-800'
                              : p.status === 'scheduled'
                                ? 'bg-orange-100 text-orange-900 hover:bg-orange-200'
                                : 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200'
                          }`}
                          title={p.title}
                        >
                          {p.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Editorial Schedule Queue */}
          <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200">
              <h3 className="text-sm font-bold text-neutral-950">Editorial Publishing Queue</h3>
            </div>
            {posts.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                Create posts in the AI Blog Studio to schedule them on your calendar.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {posts.map((post) => (
                  <div
                    key={post.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onEditPost(post)}
                        className="font-semibold text-neutral-950 hover:text-orange-600 text-left truncate block max-w-lg"
                      >
                        {post.title}
                      </button>
                      <div className="text-neutral-500 mt-0.5">
                        {post.primaryKeyword} · SEO {post.seoScore}/100
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <input
                        type="date"
                        value={post.scheduledDate || ''}
                        onChange={(e) =>
                          onUpdatePostSchedule(post.id, post.status, e.target.value)
                        }
                        aria-label={`Schedule date for ${post.title}`}
                        className="px-2.5 py-1.5 font-mono border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600"
                      />
                      <select
                        value={post.status}
                        onChange={(e) =>
                          onUpdatePostSchedule(
                            post.id,
                            e.target.value as PostStatus,
                            post.scheduledDate || new Date().toISOString().slice(0, 10)
                          )
                        }
                        aria-label={`Publish status for ${post.title}`}
                        className="px-2.5 py-1.5 font-semibold border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-orange-600"
                      >
                        <option value="draft">Draft</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="published">Published</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
