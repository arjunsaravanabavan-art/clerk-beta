import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  GitBranch,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  BlogPost,
  GscDashboardData,
  GscUrlInspection,
  IndexingRecord,
  IndexingStatus,
  SiteProfile,
  WorkspaceView,
} from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { connectGoogleWorkspace, getWorkspaceAccessToken } from '../lib/firebase';
import { resolveCanonicalGscResourceId } from '../lib/searchConsole';
import { normalizeDomain } from '../lib/seoUtils';
import { formatHttpStatus } from '../lib/httpStatusLabels';

interface IndexedStatusViewProps {
  site: SiteProfile | null;
  posts: BlogPost[];
  indexingItems: IndexingRecord[];
  gscConnected?: boolean;
  selectedGscSite?: string;
  gscData?: GscDashboardData | null;
  onConnectGsc?: () => Promise<void>;
  onInspectGscUrl?: (url: string) => Promise<GscUrlInspection>;
  onAddIndexingItem: (
    item: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateIndexingStatus: (itemId: string, status: IndexingStatus, notes: string) => Promise<void>;
  onNavigate: (view: WorkspaceView) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

interface UnifiedCrawlUrlRow {
  url: string;
  lastmod?: string;
  httpStatus: number;
  ttfbMs: number;
  title: string;
  hasCanonical: boolean;
  hasNoindex: boolean;
  ssrWords: number;
  crawlState: 'Crawled' | 'Needs Fix' | 'Uncrawled';
  blockerReason: string;
}

interface FixDiagnosticRow {
  url: string;
  httpStatus: number;
  ssrWords: number;
  hasCanonical: boolean;
  hasNoindex: boolean;
  hasJsonLd?: boolean;
  issues: string[];
  fixes: string[];
  gscInspectUrl?: string;
}

interface FixUncrawledReport {
  origin: string;
  checkedCount: number;
  healthyCount?: number;
  blockerCount?: number;
  removedDeadUrls?: string[];
  deadSitemapCommitUrl?: string;
  fixedUrlsCount: number;
  submittedCount: number;
  indexNowStatus: number;
  indexNowStatusLabel?: string;
  indexNowAccepted: boolean;
  indexNowKeyVerified: boolean;
  indexNowDiagnostic: string;
  keyLocation: string;
  keyAutoCommitted?: boolean;
  gscSitemapSubmitted?: boolean;
  gscSitemapNote?: string;
  webSubPinged?: boolean;
  webSubStatus?: number;
  gscInspectBaseUrl: string;
  diagnostics: FixDiagnosticRow[];
}

interface BlogVisibilityRow {
  slug: string;
  title: string;
  url: string;
  publishedAt: string;
  httpStatus: number;
  indexable: boolean;
  hasCanonical: boolean;
  hasArticleSchema: boolean;
  ssrWords: number;
  inSitemap: boolean;
  inFeedXml: boolean;
  linkedOnBlogIndex: boolean;
  statusLabel: 'Discoverable' | 'Missing from Sitemap' | 'Not Linked on /blog' | 'Blocked / 404';
  issues: string[];
  googleSiteQueryUrl: string;
  gscInspectUrl: string;
}

interface BlogVisibilityReport {
  origin: string;
  checkedAt: string;
  sitemapTotalUrls: number;
  sitemapBlogCount: number;
  feedXmlReachable: boolean;
  feedBlogCount: number;
  blogIndexReachable: boolean;
  blogIndexLinkCount: number;
  indexNowKeyVerified: boolean;
  indexNowKeyUrl: string;
  totalAudited: number;
  discoverableCount: number;
  missingFromSitemapCount: number;
  blockedCount: number;
  ghostSitemapBlogUrls: string[];
  blogs: BlogVisibilityRow[];
}

interface GitHubStatusSummary {
  configured: boolean;
  reachable?: boolean;
  canPush?: boolean;
  repo?: string;
  branch?: string;
  message?: string;
}

interface GscRenderAuditSummary {
  githubConfigured: boolean;
  repo: string;
  branch: string;
  popupFilePath: string | null;
  fontsFilePath: string | null;
  feedFilePath: string | null;
  popupIssueDetected: boolean;
  popupDetail: string;
  fontsIssueDetected: boolean;
  fontsDetail: string;
  feedIssueDetected: boolean;
  feedDetail: string;
  allClear: boolean;
}

interface GscSitemapRow {
  path?: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  warnings?: string;
  errors?: string;
  contents?: Array<{ type?: string; submitted?: string; indexed?: string }>;
}

interface GscSitemapSubmitResult {
  submittedViaApi: boolean;
  apiStatus?: number;
  apiErrorDetail?: string;
  targetProperty: string;
  propertySelectionNote: string;
  sitemapUrl: string;
  liveSitemapUrlCount: number;
  liveBlogUrlCount: number;
  submittedAtFromGsc?: string;
  lastReadFromGsc?: string;
  gscSitemaps?: GscSitemapRow[];
  gscSitemapsUrl: string;
  needsReconnectForWrite?: boolean;
  message: string;
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${host}${path}`.toLowerCase();
  } catch {
    return raw.trim().replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
  }
}

export const IndexedStatusView: React.FC<IndexedStatusViewProps> = ({
  site,
  indexingItems,
  gscConnected = false,
  selectedGscSite = '',
  gscData = null,
  onConnectGsc,
  onInspectGscUrl,
  onAddIndexingItem,
  onNavigate,
  onNotify,
}) => {
  const effectiveDomain = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const canonicalOrigin = effectiveDomain.replace(/^https?:\/\/dreamclerk\.com/i, 'https://www.dreamclerk.com');
  const gscResourceId = resolveCanonicalGscResourceId(selectedGscSite, canonicalOrigin);
  const canonicalSitemapUrl = `${canonicalOrigin}/sitemap.xml`;
  const existingGscSitemapsHref = `https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(gscResourceId)}`;

  const [activeTab, setActiveTab] = useState<'not-indexed' | 'indexed' | 'recent-blogs'>('not-indexed');
  const [searchQuery, setSearchQuery] = useState('');
  const [indexedFilter, setIndexedFilter] = useState<'all' | 'gsc' | 'blog' | 'internships' | 'core'>('all');
  const [notIndexedFilter, setNotIndexedFilter] = useState<'blockers' | 'awaiting' | 'all'>('blockers');

  const [loadingSync, setLoadingSync] = useState(true);
  const [loadingBlogs, setLoadingBlogs] = useState(true);
  const [crawlUrls, setCrawlUrls] = useState<UnifiedCrawlUrlRow[]>([]);
  const [sitemapTotal, setSitemapTotal] = useState(0);
  const [blogReport, setBlogReport] = useState<BlogVisibilityReport | null>(null);
  const [githubStatus, setGithubStatus] = useState<GitHubStatusSummary | null>(null);

  // Action states
  const [fixingUrls, setFixingUrls] = useState(false);
  const [fixingSingleUrl, setFixingSingleUrl] = useState<string | null>(null);
  const [fixReport, setFixReport] = useState<FixUncrawledReport | null>(null);
  const [syncingSitemap, setSyncingSitemap] = useState(false);
  const [sitemapCommitNote, setSitemapCommitNote] = useState<{
    ok: boolean;
    message: string;
    commitUrl?: string;
  } | null>(null);
  const [pingingDiscovery, setPingingDiscovery] = useState(false);
  const [discoveryReport, setDiscoveryReport] = useState<{
    indexNowAccepted: boolean;
    indexNowDiagnostic: string;
    webSubFeedPinged: boolean;
    webSubStatus: number;
    gscSitemapNote: string;
    gscSitemapsUrl: string;
  } | null>(null);
  const [inspectingUrl, setInspectingUrl] = useState<string | null>(null);
  const [gscVerdicts, setGscVerdicts] = useState<Record<string, GscUrlInspection>>({});
  const [renderAudit, setRenderAudit] = useState<GscRenderAuditSummary | null>(null);
  const [fixingRender, setFixingRender] = useState(false);
  const [renderFixNote, setRenderFixNote] = useState<{
    ok: boolean;
    message: string;
    commitUrl?: string;
    changesSummary?: string[];
  } | null>(null);
  const [submittingGscSitemap, setSubmittingGscSitemap] = useState(false);
  const [gscSitemapResult, setGscSitemapResult] = useState<GscSitemapSubmitResult | null>(null);
  const [copiedSitemap, setCopiedSitemap] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fixReportRef = useRef<HTMLElement | null>(null);

  const loadAllStatus = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoadingSync(true);
    setLoadingBlogs(true);
    try {
      const [syncRes, blogRes, ghRes, renderRes] = await Promise.all([
        apiFetch(`/api/dashboard/unified-sync?domain=${encodeURIComponent(canonicalOrigin)}`, {
          signal: ctrl.signal,
        }),
        apiFetch('/api/seo/blog-google-visibility', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ domain: canonicalOrigin, gscSiteUrl: gscResourceId }),
          signal: ctrl.signal,
        }),
        apiFetch('/api/github/status', { signal: ctrl.signal }),
        apiFetch('/api/github/gsc-render-audit', { signal: ctrl.signal }),
      ]);

      const [syncParsed, blogParsed, ghParsed, renderParsed] = await Promise.all([
        parseJsonSafe<{
          indexing?: { totalSitemapUrls?: number; urls?: UnifiedCrawlUrlRow[] };
        }>(syncRes),
        parseJsonSafe<BlogVisibilityReport>(blogRes),
        parseJsonSafe<GitHubStatusSummary>(ghRes),
        parseJsonSafe<GscRenderAuditSummary>(renderRes),
      ]);

      if (syncParsed.ok && syncParsed.data?.indexing) {
        setSitemapTotal(Number(syncParsed.data.indexing.totalSitemapUrls || 0));
        setCrawlUrls(Array.isArray(syncParsed.data.indexing.urls) ? syncParsed.data.indexing.urls : []);
      }
      if (blogParsed.ok && blogParsed.data) {
        setBlogReport(blogParsed.data);
      }
      if (ghParsed.ok && ghParsed.data) {
        setGithubStatus(ghParsed.data);
      }
      if (renderParsed.ok && renderParsed.data) {
        setRenderAudit(renderParsed.data);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    } finally {
      setLoadingSync(false);
      setLoadingBlogs(false);
    }
  }, [canonicalOrigin, gscResourceId]);

  useEffect(() => {
    void loadAllStatus();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadAllStatus]);

  const handleStop = () => {
    abortRef.current?.abort();
    setLoadingSync(false);
    setLoadingBlogs(false);
    setFixingUrls(false);
    setFixingSingleUrl(null);
    setSyncingSitemap(false);
    setPingingDiscovery(false);
    onNotify('info', 'Stopped active check');
  };

  // Build clean normalized lookup maps
  const sitemapKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const row of crawlUrls) {
      s.add(normalizeUrlForCompare(row.url));
    }
    return s;
  }, [crawlUrls]);

  const gscPageMap = useMemo(() => {
    const m = new Map<string, { page: string; clicks: number; impressions: number; position: number }>();
    for (const p of gscData?.pages || []) {
      m.set(normalizeUrlForCompare(p.key), {
        page: p.key,
        clicks: p.clicks,
        impressions: p.impressions,
        position: p.position,
      });
    }
    return m;
  }, [gscData?.pages]);

  // 1. NOT INDEXED YET & CRAWL BLOCKERS list (deduplicated)
  const notIndexedList = useMemo(() => {
    const map = new Map<
      string,
      {
        url: string;
        category: 'Crawl Blocker' | 'Missing from Sitemap' | 'Tracked Not Indexed' | 'Recent Blog Issue';
        reason: string;
        httpStatus?: number;
        inSitemap: boolean;
      }
    >();

    // Crawl blockers from live sitemap probe
    for (const row of crawlUrls) {
      if (row.crawlState !== 'Crawled') {
        const key = normalizeUrlForCompare(row.url);
        map.set(key, {
          url: row.url,
          category: 'Crawl Blocker',
          reason: row.blockerReason || `HTTP ${row.httpStatus || 'ERR'} (${row.crawlState})`,
          httpStatus: row.httpStatus,
          inSitemap: true,
        });
      }
    }

    // Recent blogs that are blocked or missing from sitemap / /blog index
    for (const b of blogReport?.blogs || []) {
      if (b.statusLabel !== 'Discoverable') {
        const key = normalizeUrlForCompare(b.url);
        if (!map.has(key)) {
          map.set(key, {
            url: b.url,
            category: 'Recent Blog Issue',
            reason: b.issues.join(' · ') || b.statusLabel,
            httpStatus: b.httpStatus,
            inSitemap: b.inSitemap,
          });
        }
      }
    }

    // Tracked URLs missing from sitemap OR explicitly not Indexed yet
    for (const item of indexingItems) {
      const key = normalizeUrlForCompare(item.url);
      const inSm = sitemapKeySet.size === 0 ? true : sitemapKeySet.has(key);
      const inGsc = gscPageMap.has(key);
      if (!inSm) {
        if (!map.has(key)) {
          map.set(key, {
            url: item.url,
            category: 'Missing from Sitemap',
            reason: 'Tracked URL is missing from live sitemap.xml',
            inSitemap: false,
          });
        }
      } else if (item.status !== 'Indexed' && !inGsc) {
        if (!map.has(key)) {
          map.set(key, {
            url: item.url,
            category: 'Tracked Not Indexed',
            reason:
              item.notes && !/auto-synced/i.test(item.notes)
                ? item.notes
                : `Crawl-healthy in sitemap.xml · Local tracker marked "${item.status}" (not broken — awaiting GSC index verification)`,
            inSitemap: true,
          });
        }
      }
    }

    return Array.from(map.values());
  }, [crawlUrls, blogReport?.blogs, indexingItems, sitemapKeySet, gscPageMap]);

  const realBlockersList = useMemo(
    () => notIndexedList.filter((r) => r.category !== 'Tracked Not Indexed'),
    [notIndexedList]
  );

  const awaitingGoogleList = useMemo(
    () => notIndexedList.filter((r) => r.category === 'Tracked Not Indexed'),
    [notIndexedList]
  );

  // 2. INDEXED PAGES list (GSC confirmed + live crawl-verified sitemap URLs + tracked Indexed)
  const indexedList = useMemo(() => {
    const map = new Map<
      string,
      {
        url: string;
        source: 'GSC Verified' | 'Tracker Indexed' | 'Sitemap Crawl-Ready';
        clicks: number;
        impressions: number;
        position: number;
        lastmod?: string;
        type: 'blog' | 'internships' | 'core';
      }
    >();

    const classify = (u: string): 'blog' | 'internships' | 'core' => {
      if (u.includes('/blog/')) return 'blog';
      if (u.includes('/internships/')) return 'internships';
      return 'core';
    };

    for (const p of gscData?.pages || []) {
      const key = normalizeUrlForCompare(p.key);
      map.set(key, {
        url: p.key,
        source: 'GSC Verified',
        clicks: p.clicks,
        impressions: p.impressions,
        position: p.position,
        type: classify(p.key),
      });
    }

    for (const item of indexingItems) {
      if (item.status !== 'Indexed') continue;
      const key = normalizeUrlForCompare(item.url);
      if (!map.has(key)) {
        map.set(key, {
          url: item.url,
          source: 'Tracker Indexed',
          clicks: 0,
          impressions: 0,
          position: 0,
          type: classify(item.url),
        });
      }
    }

    for (const row of crawlUrls) {
      if (row.crawlState !== 'Crawled') continue;
      const key = normalizeUrlForCompare(row.url);
      if (!map.has(key)) {
        map.set(key, {
          url: row.url,
          source: 'Sitemap Crawl-Ready',
          clicks: 0,
          impressions: 0,
          position: 0,
          lastmod: row.lastmod,
          type: classify(row.url),
        });
      }
    }

    return Array.from(map.values());
  }, [gscData?.pages, indexingItems, crawlUrls]);

  const filteredNotIndexed = useMemo(() => {
    const base =
      notIndexedFilter === 'blockers'
        ? realBlockersList
        : notIndexedFilter === 'awaiting'
          ? awaitingGoogleList
          : notIndexedList;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) => r.url.toLowerCase().includes(q) || r.reason.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
    );
  }, [notIndexedFilter, realBlockersList, awaitingGoogleList, notIndexedList, searchQuery]);

  const filteredIndexed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return indexedList.filter((r) => {
      if (indexedFilter === 'gsc' && r.source !== 'GSC Verified') return false;
      if (indexedFilter === 'blog' && r.type !== 'blog') return false;
      if (indexedFilter === 'internships' && r.type !== 'internships') return false;
      if (indexedFilter === 'core' && r.type !== 'core') return false;
      if (q && !r.url.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [indexedList, indexedFilter, searchQuery]);

  const filteredRecentBlogs = useMemo(() => {
    const list = blogReport?.blogs || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (b) => b.title.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q) || b.statusLabel.toLowerCase().includes(q)
    );
  }, [blogReport?.blogs, searchQuery]);

  const handleFixNonCrawledAndPing = async (specificUrls?: string[]) => {
    const targetUrls =
      specificUrls && specificUrls.length > 0
        ? specificUrls
        : realBlockersList.length > 0
          ? realBlockersList.map((r) => r.url).slice(0, 40)
          : notIndexedList.length > 0
            ? notIndexedList.map((r) => r.url).slice(0, 40)
            : (blogReport?.blogs || []).slice(0, 15).map((b) => b.url);

    if (specificUrls && specificUrls.length === 1) {
      setFixingSingleUrl(specificUrls[0]);
    } else {
      setFixingUrls(true);
    }

    try {
      const res = await apiFetch('/api/seo/fix-uncrawled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: canonicalOrigin,
          gscSiteUrl: gscResourceId,
          urls: targetUrls.length > 0 ? targetUrls : [`${canonicalOrigin}/`, `${canonicalOrigin}/blog`],
        }),
      });
      const parsed = await parseJsonSafe<FixUncrawledReport & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Fix Non-Crawled request failed.');
      }
      const report = parsed.data;
      setFixReport(report);
      setTimeout(() => {
        fixReportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);

      // Immediately update local crawlUrls so fixed/pruned items clear out of Real Crawl Blockers right away
      const removedSet = new Set(
        (report.removedDeadUrls || []).map((u) => normalizeUrlForCompare(u))
      );
      const healthyDiagSet = new Set(
        (report.diagnostics || [])
          .filter((d) => d.issues.length === 0 && d.httpStatus >= 200 && d.httpStatus < 300)
          .map((d) => normalizeUrlForCompare(d.url))
      );
      if (removedSet.size > 0 || healthyDiagSet.size > 0) {
        setCrawlUrls((prev) =>
          prev
            .filter((row) => !removedSet.has(normalizeUrlForCompare(row.url)))
            .map((row) =>
              healthyDiagSet.has(normalizeUrlForCompare(row.url))
                ? { ...row, crawlState: 'Crawled' as const, blockerReason: '', httpStatus: 200 }
                : row
            )
        );
      }

      const prunedCount = report.removedDeadUrls?.length || 0;
      onNotify(
        report.indexNowAccepted || prunedCount > 0 ? 'success' : 'info',
        prunedCount > 0
          ? `Removed ${prunedCount} dead 404 (Page Missing) link(s) from sitemap & pinged ${report.submittedCount} URLs`
          : `Checked ${report.checkedCount} URL(s) & submitted ${report.submittedCount} URL(s) to IndexNow`,
        report.indexNowDiagnostic
      );
    } catch (err) {
      onNotify('error', 'Fix Non-Crawled failed', err instanceof Error ? err.message : String(err));
    } finally {
      setFixingUrls(false);
      setFixingSingleUrl(null);
    }
  };

  const handleSyncMissingUrlsToSitemap = async (urlsToAdd?: string[]) => {
    const missing =
      urlsToAdd && urlsToAdd.length > 0
        ? urlsToAdd
        : notIndexedList.filter((r) => !r.inSitemap).map((r) => r.url);

    if (missing.length === 0) {
      onNotify('info', 'All listed URLs are already present in live sitemap.xml');
      return;
    }

    setSyncingSitemap(true);
    setSitemapCommitNote(null);
    try {
      const res = await apiFetch('/api/seo/publish-and-sync-sitemap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customUrls: missing,
          addAllMissingToSitemap: true,
        }),
      });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        message?: string;
        commitUrl?: string;
        githubError?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data || parsed.data.success === false) {
        const errMsg =
          parsed.data?.githubError || parsed.data?.error || parsed.data?.message || 'Sitemap GitHub sync failed.';
        setSitemapCommitNote({ ok: false, message: errMsg });
        onNotify('error', 'GitHub Sitemap Sync Failed', errMsg);
        return;
      }
      setSitemapCommitNote({
        ok: true,
        message: parsed.data.message || 'Committed sitemap update to GitHub!',
        commitUrl: parsed.data.commitUrl,
      });
      onNotify('success', 'Sitemap Updated on GitHub & Pinged IndexNow', parsed.data.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSitemapCommitNote({ ok: false, message: msg });
      onNotify('error', 'Sitemap sync failed', msg);
    } finally {
      setSyncingSitemap(false);
    }
  };

  const handlePingGoogleDiscovery = async (urls?: string[]) => {
    const targets =
      urls && urls.length > 0
        ? urls
        : (blogReport?.blogs || []).map((b) => b.url);
    setPingingDiscovery(true);
    try {
      const res = await apiFetch('/api/seo/ping-google-discovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: canonicalOrigin,
          urls: targets,
          gscSiteUrl: gscResourceId,
          gscAccessToken: getWorkspaceAccessToken() || '',
        }),
      });
      const parsed = await parseJsonSafe<{
        indexNow?: { accepted?: boolean; diagnostic?: string };
        webSub?: { feedPinged?: boolean; feedStatus?: number };
        gscSitemapNote?: string;
        gscSitemapsUrl?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Discovery ping failed.');
      }
      setDiscoveryReport({
        indexNowAccepted: Boolean(parsed.data.indexNow?.accepted),
        indexNowDiagnostic: String(parsed.data.indexNow?.diagnostic || ''),
        webSubFeedPinged: Boolean(parsed.data.webSub?.feedPinged),
        webSubStatus: Number(parsed.data.webSub?.feedStatus || 0),
        gscSitemapNote: String(parsed.data.gscSitemapNote || ''),
        gscSitemapsUrl: String(parsed.data.gscSitemapsUrl || ''),
      });
      onNotify(
        parsed.data.indexNow?.accepted ? 'success' : 'info',
        'Pinged IndexNow + Google WebSub RSS Hub',
        parsed.data.indexNow?.diagnostic
      );
    } catch (err) {
      onNotify('error', 'Discovery ping failed', err instanceof Error ? err.message : String(err));
    } finally {
      setPingingDiscovery(false);
    }
  };

  const handleLiveGscInspectRow = async (url: string) => {
    if (!onInspectGscUrl) {
      onNotify('info', 'Connect Google Search Console in Landing & GSC to run live URL inspection API');
      return;
    }
    setInspectingUrl(url);
    try {
      const result = await onInspectGscUrl(url);
      setGscVerdicts((prev) => ({ ...prev, [url]: result }));
      const isIndexed =
        result.verdict === 'PASS' || result.coverageState.toLowerCase().includes('indexed');
      await onAddIndexingItem({
        url: result.inspectionUrl || url,
        title: (result.inspectionUrl || url).replace(/^https?:\/\//, ''),
        canonicalUrl: result.googleCanonical || result.userCanonical || url,
        schemaTypes: ['Google Search Console Live'],
        status: isIndexed ? 'Indexed' : 'Submitted',
        notes: `${result.coverageState} · Fetch: ${result.pageFetchState}`,
      });
      onNotify(
        isIndexed ? 'success' : 'info',
        `GSC Verdict: ${result.verdict}`,
        result.coverageState
      );
    } catch (err) {
      onNotify('error', 'GSC Inspect failed', err instanceof Error ? err.message : String(err));
    } finally {
      setInspectingUrl(null);
    }
  };

  const handleSubmitSitemapToExistingGsc = async (
    forceReconnect: boolean = false,
    forceReset: boolean = true
  ) => {
    setSubmittingGscSitemap(true);
    try {
      let token = getWorkspaceAccessToken() || '';
      // Automatically open Google Search Console OAuth consent if no active token yet
      if (!token || forceReconnect) {
        const authRes = await connectGoogleWorkspace();
        token = authRes.accessToken || '';
        if (!token) {
          throw new Error(
            'Google sign-in did not return an OAuth access token. Please allow Search Console access in the popup and try again.'
          );
        }
      }

      const executeSubmit = async (bearerToken: string) => {
        const res = await apiFetch('/api/gsc/submit-sitemap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            domain: canonicalOrigin,
            sitemapUrl: canonicalSitemapUrl,
            gscSiteUrl: gscResourceId,
            gscAccessToken: bearerToken,
            forceReset,
          }),
        });
        const parsed = await parseJsonSafe<GscSitemapSubmitResult & { error?: string }>(res);
        if (!res.ok || !parsed.data) {
          throw new Error(parsed.data?.error || parsed.rawSnippet || 'GSC sitemap submission failed.');
        }
        return parsed.data;
      };

      let result = await executeSubmit(token);

      // If previous cached token only had read-only scope (401/403), automatically prompt consent for full write scope and retry once
      if (!result.submittedViaApi && result.needsReconnectForWrite && !forceReconnect) {
        onNotify(
          'info',
          'Upgrading Google Search Console permission to write scope...',
          'Approve the Google prompt to submit sitemap.xml directly into sc-domain:dreamclerk.com.'
        );
        const reAuth = await connectGoogleWorkspace();
        if (reAuth.accessToken) {
          result = await executeSubmit(reAuth.accessToken);
        }
      }

      setGscSitemapResult(result);
      onNotify(
        result.submittedViaApi ? 'success' : 'error',
        result.submittedViaApi
          ? `Sitemap submitted to ${result.targetProperty} (Date Updated!)`
          : `GSC API returned HTTP ${result.apiStatus || 'ERR'}`,
        result.message
      );
    } catch (err) {
      onNotify('error', 'GSC Sitemap submit failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingGscSitemap(false);
    }
  };

  const handleFixGscRenderOnGitHub = async () => {
    setFixingRender(true);
    setRenderFixNote(null);
    try {
      const res = await apiFetch('/api/github/fix-gsc-render-issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        alreadyFixed?: boolean;
        message?: string;
        deployNote?: string;
        commitUrl?: string;
        changesSummary?: string[];
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data || parsed.data.success === false) {
        const msg = parsed.data?.error || parsed.rawSnippet || 'GitHub render fix failed.';
        setRenderFixNote({ ok: false, message: msg });
        onNotify('error', 'GSC Render Fix failed', msg);
        return;
      }
      setRenderFixNote({
        ok: true,
        message: parsed.data.deployNote || parsed.data.message || 'Committed GSC render fixes to GitHub.',
        commitUrl: parsed.data.commitUrl,
        changesSummary: parsed.data.changesSummary,
      });
      onNotify(
        'success',
        parsed.data.alreadyFixed ? 'Already fixed on GitHub' : 'Committed GSC Mobile Popup, Font & RSS Fixes',
        parsed.data.message
      );
      void loadAllStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setRenderFixNote({ ok: false, message: msg });
      onNotify('error', 'GSC Render Fix failed', msg);
    } finally {
      setFixingRender(false);
    }
  };

  const handleCopySitemapUrl = async () => {
    try {
      await navigator.clipboard.writeText(canonicalSitemapUrl);
      setCopiedSitemap(true);
      onNotify('success', 'Copied canonical sitemap URL', canonicalSitemapUrl);
      setTimeout(() => setCopiedSitemap(false), 2000);
    } catch {
      onNotify('info', canonicalSitemapUrl);
    }
  };

  const isBusy =
    loadingSync ||
    loadingBlogs ||
    fixingUrls ||
    syncingSitemap ||
    pingingDiscovery ||
    fixingRender ||
    submittingGscSitemap;
  const missingFromSitemapUrls = notIndexedList.filter((r) => !r.inSitemap).map((r) => r.url);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Dedicated Indexing Control Center · {canonicalOrigin}</span>
            {githubStatus?.configured && (
              <span
                className={`px-2 py-0.5 rounded border text-[10px] ${
                  githubStatus.canPush
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <GitBranch className="w-3 h-3 inline mr-1" />
                {githubStatus.repo || 'GitHub'} · {githubStatus.canPush ? 'Write Ready' : 'Check Token'}
              </span>
            )}
          </div>
          <h1 className="text-xl font-bold text-[#0a0a0a]">
            Indexed vs Not Indexed Pages &amp; Recent Blog Google Visibility
          </h1>
          <p className="text-xs text-neutral-600 max-w-2xl">
            Inspect every indexed URL, resolve non-crawled blockers, commit missing URLs to GitHub{' '}
            <code className="font-mono text-[#0a0a0a]">sitemap.xml</code>, and push recent blogs to Google &amp; Bing discovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isBusy && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAllStatus()}
            disabled={loadingSync || loadingBlogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#e7e2d7] border border-[#0a0a0a]/15 rounded-lg disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSync || loadingBlogs ? 'animate-spin' : ''}`} />
            Refresh Live Check
          </button>
          <button
            type="button"
            onClick={() => void handleSubmitSitemapToExistingGsc(false, true)}
            disabled={submittingGscSitemap}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-60"
          >
            {submittingGscSitemap ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {submittingGscSitemap
              ? 'Force Submitting to GSC...'
              : `Force Submit Sitemap to GSC (${gscResourceId})`}
          </button>
          <button
            type="button"
            onClick={() => void handleFixNonCrawledAndPing()}
            disabled={fixingUrls}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors disabled:opacity-60"
          >
            {fixingUrls ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
            {fixingUrls ? 'Fixing & Pinging...' : 'Fix Non-Crawled & Ping IndexNow'}
          </button>
        </div>
      </section>

      {/* Live Crawling Feedback Banner */}
      {(fixingUrls || fixingSingleUrl) && (
        <div className="px-4 py-3 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#fc5d15] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15] shrink-0" />
            <span className="truncate font-medium">
              {fixingSingleUrl
                ? `Live-crawling ${fixingSingleUrl} — checking HTTP status, canonical, robots, GSC sitemap & IndexNow...`
                : 'Live-crawling URLs across dreamclerk.com — probing HTTP 200, canonicals, robots, submitting GSC sitemap & pinging IndexNow...'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#fc5d15] shrink-0">CRAWLING LIVE</span>
        </div>
      )}

      {/* 4 KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('indexed')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            activeTab === 'indexed'
              ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
              : 'bg-white text-[#0a0a0a] border-[#0a0a0a]/15 hover:border-[#0a0a0a]/35'
          }`}
        >
          <div className="text-[11px] font-mono uppercase opacity-70">Indexed &amp; Crawl-Ready</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-1 text-emerald-500">
            {indexedList.length}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            {gscData?.pages?.length ? `${gscData.pages.length} GSC verified · ` : ''}
            {sitemapTotal} total in sitemap.xml
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('not-indexed')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            activeTab === 'not-indexed'
              ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
              : 'bg-white text-[#0a0a0a] border-[#0a0a0a]/15 hover:border-[#0a0a0a]/35'
          }`}
        >
          <div className="text-[11px] font-mono uppercase opacity-70">Crawl Blockers / Missing</div>
          <div className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${realBlockersList.length > 0 ? 'text-[#fc5d15]' : 'text-emerald-500'}`}>
            {realBlockersList.length}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            {missingFromSitemapUrls.length} missing from sitemap · {awaitingGoogleList.length} awaiting GSC
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('recent-blogs')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            activeTab === 'recent-blogs'
              ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
              : 'bg-white text-[#0a0a0a] border-[#0a0a0a]/15 hover:border-[#0a0a0a]/35'
          }`}
        >
          <div className="text-[11px] font-mono uppercase opacity-70">Recent Blogs Discoverable</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">
            {blogReport ? `${blogReport.discoverableCount}/${blogReport.totalAudited}` : '—'}
          </div>
          <div className="text-[11px] opacity-70 mt-0.5">
            {blogReport ? `${blogReport.sitemapBlogCount} blogs in sitemap · RSS ${blogReport.feedXmlReachable ? 'OK' : 'Check'}` : 'Auditing recent posts...'}
          </div>
        </button>

        <div className="p-4 rounded-xl border border-[#0a0a0a]/15 bg-white">
          <div className="text-[11px] font-mono uppercase text-neutral-500">IndexNow &amp; Discovery</div>
          <div className="text-sm font-bold mt-1.5 flex items-center gap-1.5">
            {blogReport?.indexNowKeyVerified ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-emerald-700">Key File Verified (Live)</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-amber-700">{blogReport ? 'Key Check Pending' : 'Checking...'}</span>
              </>
            )}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 flex items-center justify-between gap-2">
            <span>GSC: {gscConnected ? 'Connected' : 'Connect in Landing & GSC'}</span>
            {!gscConnected && (
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-[#b8430d] font-semibold hover:underline"
              >
                Connect
              </button>
            )}
          </div>
        </div>
      </section>

      {/* GSC Existing Property Sitemap Resubmit + Mobile Render/Popup/Font/RSS Fixer */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Resubmit Sitemap into Existing Highest-Traffic GSC Property */}
        <div className="border border-[#0a0a0a]/15 rounded-xl bg-white p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#b8430d]">
                Existing GSC Property Sitemap Resubmit
              </span>
              <span className="text-[11px] font-mono font-semibold text-neutral-700 bg-[#f4f1ea] px-2 py-0.5 rounded border border-[#0a0a0a]/10">
                {gscResourceId}
              </span>
            </div>
            <h2 className="text-sm font-bold text-[#0a0a0a]">
              Resubmit {blogReport?.sitemapTotalUrls || sitemapTotal || 659}-URL Sitemap to Existing Property
            </h2>
            <p className="text-xs text-neutral-600 leading-relaxed">
              Targets your existing Domain Property (<code className="font-mono text-[#0a0a0a]">{gscResourceId}</code>) with all historical clicks &amp; impressions — never opens a new empty URL-prefix property. Live <code className="font-mono text-[#0a0a0a]">sitemap.xml</code> currently has{' '}
              <span className="font-bold text-[#0a0a0a]">{blogReport?.sitemapTotalUrls || sitemapTotal || '—'}</span> URLs (
              <span className="font-bold text-[#0a0a0a]">{blogReport?.sitemapBlogCount ?? '—'}</span> blogs).
            </p>
            {gscSitemapResult && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-2 ${
                  gscSitemapResult.submittedViaApi
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5">
                  {gscSitemapResult.submittedViaApi ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  )}
                  <span>{gscSitemapResult.propertySelectionNote}</span>
                </div>
                <p className="text-[11px] leading-relaxed">{gscSitemapResult.message}</p>
                {gscSitemapResult.gscSitemaps && gscSitemapResult.gscSitemaps.length > 0 && (
                  <div className="bg-white/80 rounded border border-black/10 overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-black/10 font-mono text-[10px] uppercase text-neutral-600">
                          <th className="py-1.5 px-2.5">GSC Sitemap</th>
                          <th className="py-1.5 px-2">Submitted Date</th>
                          <th className="py-1.5 px-2">Last Read</th>
                          <th className="py-1.5 px-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/10">
                        {gscSitemapResult.gscSitemaps.map((sm) => (
                          <tr key={sm.path || Math.random()}>
                            <td className="py-1.5 px-2.5 font-mono truncate max-w-[180px]" title={sm.path}>
                              {sm.path}
                            </td>
                            <td className="py-1.5 px-2 font-mono font-bold text-emerald-800 whitespace-nowrap">
                              {sm.lastSubmitted
                                ? new Date(sm.lastSubmitted).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })
                                : 'Just now'}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-neutral-600 whitespace-nowrap">
                              {sm.lastDownloaded
                                ? new Date(sm.lastDownloaded).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })
                                : 'Queued'}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono whitespace-nowrap">
                              {sm.isPending ? 'Pending crawl' : Number(sm.errors || 0) > 0 ? `${sm.errors} err` : 'Success'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {gscSitemapResult.needsReconnectForWrite && (
                  <button
                    type="button"
                    onClick={() => void handleSubmitSitemapToExistingGsc(true, true)}
                    disabled={submittingGscSitemap}
                    className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0a0a0a] text-white text-[11px] font-bold hover:bg-neutral-800"
                  >
                    Grant GSC Write Scope &amp; Force Submit Now
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#0a0a0a]/10">
            <button
              type="button"
              onClick={() => void handleSubmitSitemapToExistingGsc(false, true)}
              disabled={submittingGscSitemap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              {submittingGscSitemap ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {submittingGscSitemap
                ? 'Resetting & Submitting to GSC...'
                : `Force Submit & Update Date (${gscResourceId})`}
            </button>
            {!gscConnected && onConnectGsc && (
              <button
                type="button"
                onClick={() => void onConnectGsc()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg"
              >
                <Globe className="w-3.5 h-3.5 text-[#fc5d15]" />
                Connect GSC
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopySitemapUrl()}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-neutral-700 bg-[#f4f1ea] hover:bg-[#e8e3d8] border border-[#0a0a0a]/15 rounded-lg"
            >
              {copiedSitemap ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSitemap ? 'Copied' : 'Copy Sitemap URL'}
            </button>
            <a
              href={existingGscSitemapsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#b8430d] hover:underline"
            >
              Open {gscResourceId} <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Card 2: Fix GSC Mobile Notify Me Popup, Instrument Serif Font Error & Stale RSS Feed */}
        <div className="border border-[#0a0a0a]/15 rounded-xl bg-white p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#0a0a0a] inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[#fc5d15]" />
                GSC Smartphone Screenshot, Font &amp; Freshness Fixer
              </span>
              {renderAudit && (
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                    renderAudit.allClear
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-amber-50 text-amber-900 border-amber-200'
                  }`}
                >
                  {renderAudit.allClear ? 'ALL CLEAR' : 'ACTION NEEDED'}
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-start gap-2">
                {renderAudit && !renderAudit.popupIssueDetected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#fc5d15] shrink-0 mt-0.5" />
                )}
                <div className="text-neutral-700">
                  <span className="font-bold text-[#0a0a0a]">Mobile Notify Me Auto-Popup:</span>{' '}
                  {renderAudit?.popupDetail || 'Checking popup controller in GitHub repo...'}
                </div>
              </div>

              <div className="flex items-start gap-2">
                {renderAudit && !renderAudit.fontsIssueDetected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="text-neutral-700">
                  <span className="font-bold text-[#0a0a0a]">Font Error (instrumentserif .woff2):</span>{' '}
                  {renderAudit?.fontsDetail || 'Checking Google Fonts stylesheet in src/routes/__root.tsx...'}
                </div>
              </div>

              <div className="flex items-start gap-2">
                {renderAudit && !renderAudit.feedIssueDetected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="text-neutral-700">
                  <span className="font-bold text-[#0a0a0a]">RSS Discovery Feed (feed.xml):</span>{' '}
                  {renderAudit?.feedDetail || 'Checking feed.xml for newest-first Supabase posts...'}
                </div>
              </div>
            </div>

            {renderFixNote && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  renderFixNote.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>{renderFixNote.message}</span>
                  {renderFixNote.commitUrl && (
                    <a
                      href={renderFixNote.commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline whitespace-nowrap inline-flex items-center gap-0.5"
                    >
                      Commit <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {renderFixNote.changesSummary && renderFixNote.changesSummary.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                    {renderFixNote.changesSummary.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#0a0a0a]/10">
            <button
              type="button"
              onClick={() => void handleFixGscRenderOnGitHub()}
              disabled={fixingRender}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg disabled:opacity-60"
            >
              {fixingRender ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
              ) : (
                <GitBranch className="w-3.5 h-3.5 text-[#fc5d15]" />
              )}
              {fixingRender
                ? 'Committing Fixes to GitHub...'
                : 'Fix Popup, Fonts & RSS Feed on GitHub (1 Commit)'}
            </button>
            <span className="text-[11px] text-neutral-500">
              Manual &ldquo;notify me&rdquo; button clicks stay 100% active.
            </span>
          </div>
        </div>
      </section>

      {/* Inline GitHub Sitemap Commit Result */}
      {sitemapCommitNote && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
            sitemapCommitNote.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <div className="flex items-start gap-2 max-w-3xl">
            {sitemapCommitNote.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <span>{sitemapCommitNote.message}</span>
          </div>
          {sitemapCommitNote.commitUrl && (
            <a
              href={sitemapCommitNote.commitUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-bold underline whitespace-nowrap"
            >
              View GitHub Commit <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Inline Fix Non-Crawled & IndexNow Diagnostic Report */}
      {fixReport && (
        <section
          ref={fixReportRef}
          className="border border-[#0a0a0a] rounded-xl bg-[#0a0a0a] text-[#f4f1ea] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono uppercase text-[#fc5d15] font-bold">
                Fix Non-Crawled &amp; IndexNow Live Execution Report
              </div>
              <div className="text-sm font-bold mt-0.5">
                {fixReport.indexNowAccepted
                  ? `IndexNow Accepted (${formatHttpStatus(fixReport.indexNowStatus || 200)})`
                  : `IndexNow ${formatHttpStatus(fixReport.indexNowStatus)}`}{' '}
                · {fixReport.submittedCount} URLs Pinged · {fixReport.checkedCount} Probed Live · Google WebSub{' '}
                {fixReport.webSubPinged ? `Delivered (${formatHttpStatus(fixReport.webSubStatus || 204)})` : 'Checked'}
                {fixReport.gscSitemapSubmitted ? ' · GSC Sitemap Submitted' : ''}
              </div>
              <p className="text-xs text-[#c7c3ba] mt-0.5">{fixReport.indexNowDiagnostic}</p>
              {fixReport.removedDeadUrls && fixReport.removedDeadUrls.length > 0 && (
                <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Auto-removed {fixReport.removedDeadUrls.length} dead 404 (Page Missing) link(s) from GitHub sitemap.xml! Cloudflare Pages updates live in ~60s.
                  </span>
                  {fixReport.deadSitemapCommitUrl && (
                    <a
                      href={fixReport.deadSitemapCommitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-bold text-white"
                    >
                      View Commit
                    </a>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFixReport(null)}
              className="text-xs text-[#a8a49c] hover:text-white underline"
            >
              Dismiss
            </button>
          </div>
          {fixReport.diagnostics.length > 0 && (
            <div className="max-h-72 overflow-y-auto divide-y divide-white/10 text-xs">
              {fixReport.diagnostics.map((d) => (
                <div key={d.url} className="px-5 py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="font-mono text-[#f4f1ea] break-all">{d.url}</div>
                    <div className="text-[11px] text-[#b9b5ac]">
                      Status: {formatHttpStatus(d.httpStatus)} · {d.ssrWords} SSR words ·{' '}
                      {d.hasCanonical ? 'Canonical OK' : 'No Canonical'} ·{' '}
                      {d.hasNoindex ? 'NOINDEX BLOCK' : 'Indexable'}
                    </div>
                    {d.issues.length > 0 ? (
                      <div className="text-[11px] text-[#fc5d15] font-medium">
                        Blocker: {d.issues.join(' · ')} — Action: {d.fixes[0]}
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-400">{d.fixes[0]}</div>
                    )}
                  </div>
                  {d.gscInspectUrl && (
                    <a
                      href={d.gscInspectUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-semibold whitespace-nowrap"
                    >
                      Request Indexing in GSC <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Segmented Tabs + Search Bar */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3 bg-[#f4f1ea]/50">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#e8e4da] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('not-indexed')}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${
                activeTab === 'not-indexed'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              Crawl Blockers ({realBlockersList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('indexed')}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${
                activeTab === 'indexed'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              Indexed Pages ({indexedList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('recent-blogs')}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${
                activeTab === 'recent-blogs'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              Recent Blogs Google Visibility ({blogReport?.totalAudited ?? 0})
            </button>
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by URL, slug, or status..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
            />
          </div>
        </div>

        {/* TAB 1: NOT INDEXED YET & CRAWL BLOCKERS */}
        {activeTab === 'not-indexed' && (
          <div>
            <div className="px-5 py-3 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-0.5 bg-[#f4f1ea] border border-[#0a0a0a]/10 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setNotIndexedFilter('blockers')}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded ${
                      notIndexedFilter === 'blockers'
                        ? 'bg-[#0a0a0a] text-white'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    Real Crawl Blockers ({realBlockersList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotIndexedFilter('awaiting')}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded ${
                      notIndexedFilter === 'awaiting'
                        ? 'bg-[#0a0a0a] text-white'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    Healthy · Awaiting GSC ({awaitingGoogleList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotIndexedFilter('all')}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded ${
                      notIndexedFilter === 'all'
                        ? 'bg-[#0a0a0a] text-white'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    All ({notIndexedList.length})
                  </button>
                </div>
                <span className="text-xs text-neutral-600">
                  {notIndexedFilter === 'blockers'
                    ? `${realBlockersList.length} real crawl blocker(s) or sitemap omissions.`
                    : `${awaitingGoogleList.length} healthy sitemap URL(s) with local tracker status Pending/Submitted (not broken — use Force Submit Sitemap to GSC above).`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {missingFromSitemapUrls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleSyncMissingUrlsToSitemap(missingFromSitemapUrls)}
                    disabled={syncingSitemap}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg disabled:opacity-60"
                  >
                    {syncingSitemap ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
                    ) : (
                      <GitBranch className="w-3.5 h-3.5 text-[#fc5d15]" />
                    )}
                    {syncingSitemap
                      ? 'Committing to GitHub...'
                      : `Add ${missingFromSitemapUrls.length} Missing to Sitemap (GitHub)`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleFixNonCrawledAndPing()}
                  disabled={fixingUrls}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg disabled:opacity-60"
                >
                  {fixingUrls ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Fix All &amp; Ping IndexNow
                </button>
              </div>
            </div>

            {loadingSync ? (
              <div className="p-10 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                Scanning live sitemap &amp; crawl blockers...
              </div>
            ) : filteredNotIndexed.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <div className="text-sm font-bold text-[#0a0a0a]">
                  {notIndexedFilter === 'blockers'
                    ? 'Zero real crawl blockers detected!'
                    : 'No matching URLs in this filter.'}
                </div>
                <p className="text-xs text-neutral-600 max-w-lg mx-auto">
                  {notIndexedFilter === 'blockers' && awaitingGoogleList.length > 0 ? (
                    <>
                      All <span className="font-bold text-[#0a0a0a]">{sitemapTotal || awaitingGoogleList.length}</span> live{' '}
                      <code className="font-mono">sitemap.xml</code> URLs are crawl-healthy (HTTP 200, indexable). The{' '}
                      <button
                        type="button"
                        onClick={() => setNotIndexedFilter('awaiting')}
                        className="font-bold text-[#0a0a0a] underline"
                      >
                        {awaitingGoogleList.length} tracked URLs
                      </button>{' '}
                      are simply awaiting Googlebot indexation — click{' '}
                      <span className="font-bold text-emerald-700">Force Submit Sitemap to GSC ({gscResourceId})</span> above to update your Submitted date in Search Console.
                    </>
                  ) : (
                    <>
                      Every probed sitemap page and tracked URL is crawl-healthy. Check the{' '}
                      <button
                        type="button"
                        onClick={() => setActiveTab('recent-blogs')}
                        className="font-bold text-[#b8430d] underline"
                      >
                        Recent Blogs Google Visibility
                      </button>{' '}
                      tab to push your newest blog articles directly to Google Search Console.
                    </>
                  )}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#0a0a0a]/10 bg-[#f4f1ea]/40 text-[11px] font-mono uppercase text-neutral-600">
                      <th className="py-2.5 px-5">URL</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Blocker / Reason</th>
                      <th className="py-2.5 px-5 text-right">Fix &amp; Indexing Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0a0a0a]/10">
                    {filteredNotIndexed.slice(0, 200).map((row) => {
                      const gscInspectHref = `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(gscResourceId)}&id=${encodeURIComponent(row.url)}`;
                      const gscLive = gscVerdicts[row.url];
                      return (
                        <tr key={row.url} className="hover:bg-[#f4f1ea]/40">
                          <td className="py-3 px-5 max-w-md">
                            <a
                              href={row.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[#0a0a0a] hover:text-[#b8430d] hover:underline break-all font-medium"
                            >
                              {row.url}
                            </a>
                            {gscLive && (
                              <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                                GSC Live: {gscLive.verdict} · {gscLive.coverageState}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-mono font-semibold ${
                                row.category === 'Crawl Blocker'
                                  ? 'text-red-700'
                                  : row.category === 'Missing from Sitemap'
                                    ? 'text-[#b8430d]'
                                    : 'text-neutral-700'
                              }`}
                            >
                              {row.category}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-neutral-600 max-w-sm">{row.reason}</td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleFixNonCrawledAndPing([row.url])}
                                disabled={fixingSingleUrl === row.url}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded disabled:opacity-60"
                              >
                                {fixingSingleUrl === row.url ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Wrench className="w-3 h-3" />
                                )}
                                Fix &amp; Ping
                              </button>
                              {gscConnected && onInspectGscUrl && (
                                <button
                                  type="button"
                                  onClick={() => void handleLiveGscInspectRow(row.url)}
                                  disabled={inspectingUrl === row.url}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded disabled:opacity-60"
                                >
                                  {inspectingUrl === row.url ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Globe className="w-3 h-3 text-[#fc5d15]" />
                                  )}
                                  GSC API
                                </button>
                              )}
                              <a
                                href={gscInspectHref}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 border border-[#0a0a0a]/20 hover:bg-neutral-100 rounded"
                              >
                                GSC Inspect
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: INDEXED PAGES */}
        {activeTab === 'indexed' && (
          <div>
            <div className="px-5 py-3 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(['all', 'gsc', 'blog', 'internships', 'core'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setIndexedFilter(f)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                      indexedFilter === f
                        ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                        : 'bg-white text-neutral-700 border-[#0a0a0a]/15 hover:border-[#0a0a0a]/40'
                    }`}
                  >
                    {f === 'all'
                      ? `All (${indexedList.length})`
                      : f === 'gsc'
                        ? 'GSC Verified'
                        : f === 'blog'
                          ? 'Blog Posts'
                          : f === 'internships'
                            ? 'Internship Pages'
                            : 'Core Pages'}
                  </button>
                ))}
              </div>
              <div className="text-[11px] font-mono text-neutral-500">
                Showing {Math.min(filteredIndexed.length, 200)} of {filteredIndexed.length} indexed URLs
              </div>
            </div>

            {loadingSync ? (
              <div className="p-10 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                Loading indexed pages...
              </div>
            ) : filteredIndexed.length === 0 ? (
              <div className="p-10 text-center text-xs text-neutral-500">
                No indexed URLs matched your filter.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#f4f1ea] z-10">
                    <tr className="border-b border-[#0a0a0a]/10 text-[11px] font-mono uppercase text-neutral-600">
                      <th className="py-2.5 px-5">Indexed URL</th>
                      <th className="py-2.5 px-4">Verification Source</th>
                      <th className="py-2.5 px-4 text-right">GSC Clicks / Impr</th>
                      <th className="py-2.5 px-5 text-right">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0a0a0a]/10">
                    {filteredIndexed.slice(0, 200).map((row) => {
                      const canonicalHostPath = row.url
                        .replace(/^https?:\/\//i, '')
                        .replace(/^dreamclerk\.com/i, 'www.dreamclerk.com');
                      const siteQueryUrl = `https://www.google.com/search?q=${encodeURIComponent(`site:${canonicalHostPath}`)}`;
                      const gscInspectHref = `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(gscResourceId)}&id=${encodeURIComponent(row.url)}`;
                      return (
                        <tr key={row.url} className="hover:bg-[#f4f1ea]/40">
                          <td className="py-2.5 px-5 max-w-lg">
                            <a
                              href={row.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[#0a0a0a] hover:text-[#b8430d] hover:underline break-all"
                            >
                              {row.url}
                            </a>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-mono font-semibold ${
                                row.source === 'GSC Verified'
                                  ? 'text-emerald-700'
                                  : row.source === 'Tracker Indexed'
                                    ? 'text-[#0a0a0a]'
                                    : 'text-neutral-600'
                              }`}
                            >
                              {row.source}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-neutral-600 whitespace-nowrap">
                            {row.impressions > 0
                              ? `${row.clicks} / ${row.impressions} (#${row.position.toFixed(1)})`
                              : row.lastmod || '—'}
                          </td>
                          <td className="py-2.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 text-[11px]">
                              <a
                                href={siteQueryUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-neutral-700 hover:text-[#0a0a0a] hover:underline"
                              >
                                Google site:
                              </a>
                              <a
                                href={gscInspectHref}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-[#b8430d] hover:underline inline-flex items-center gap-0.5"
                              >
                                GSC <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECENT BLOGS GOOGLE SEARCH VISIBILITY TOOLKIT */}
        {activeTab === 'recent-blogs' && (
          <div className="divide-y divide-[#0a0a0a]/10">
            <div className="px-5 py-4 bg-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0a0a0a]">
                  Recent Blog Google Search Discovery &amp; Indexing Toolkit
                </h2>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Checks your 20 newest published blogs for HTTP 200, <code className="font-mono">index, follow</code>,{' '}
                  <code className="font-mono">sitemap.xml</code>, <code className="font-mono">feed.xml</code>, and{' '}
                  <code className="font-mono">/blog</code> internal links — and gives 1-click IndexNow, Google WebSub RSS, and GSC Request Indexing tools.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {blogReport && blogReport.missingFromSitemapCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleSyncMissingUrlsToSitemap(
                        blogReport.blogs.filter((b) => !b.inSitemap).map((b) => b.url)
                      )
                    }
                    disabled={syncingSitemap}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg disabled:opacity-60"
                  >
                    {syncingSitemap ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
                    ) : (
                      <GitBranch className="w-3.5 h-3.5 text-[#fc5d15]" />
                    )}
                    Sync {blogReport.missingFromSitemapCount} Missing Blog(s) to Sitemap
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePingGoogleDiscovery()}
                  disabled={pingingDiscovery}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg disabled:opacity-60"
                >
                  {pingingDiscovery ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {pingingDiscovery ? 'Pinging...' : 'Ping IndexNow + Google WebSub RSS'}
                </button>
                <a
                  href={existingGscSitemapsHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] border border-[#0a0a0a]/15 hover:bg-[#e8e3d8] rounded-lg"
                >
                  Open {gscResourceId} Sitemaps <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="px-5 py-2.5 bg-[#f4f1ea]/50 text-[11px] text-neutral-700">
              If <span className="font-bold text-[#0a0a0a]">Check Google</span> shows &ldquo;did not match any documents&rdquo;, Google has not indexed that new blog yet (GSC&apos;s last sitemap read was before today&apos;s posts). Click{' '}
              <span className="font-bold text-[#0a0a0a]">Resubmit Sitemap to {gscResourceId}</span> above and click{' '}
              <span className="font-bold text-[#b8430d]">Request Indexing</span> on the post — it opens directly inside your existing{' '}
              <code className="font-mono">{gscResourceId}</code> property.
            </div>

            {discoveryReport && (
              <div className="px-5 py-3.5 bg-emerald-50 text-xs text-emerald-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Discovery Signals Sent · IndexNow:{' '}
                    {discoveryReport.indexNowAccepted ? 'Accepted (200/202)' : 'Check Key'} · Google WebSub RSS Hub:{' '}
                    {discoveryReport.webSubFeedPinged ? `Accepted (HTTP ${discoveryReport.webSubStatus})` : 'Sent'}
                  </span>
                </div>
                <div className="text-emerald-900">{discoveryReport.indexNowDiagnostic}</div>
                <div className="text-[11px] text-emerald-800">{discoveryReport.gscSitemapNote}</div>
              </div>
            )}

            {blogReport && blogReport.ghostSitemapBlogUrls.length > 0 && (
              <div className="px-5 py-3 bg-amber-50 text-xs text-amber-950 flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5 max-w-3xl">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {blogReport.ghostSitemapBlogUrls.length} old/deleted blog slug(s) still appear in sitemap.xml (404 / noindex)
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-900 font-mono break-all">
                    {blogReport.ghostSitemapBlogUrls.slice(0, 4).join(' · ')}
                  </div>
                </div>
              </div>
            )}

            {loadingBlogs ? (
              <div className="p-10 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                Auditing live HTTP status, sitemap.xml, feed.xml, and /blog links for recent posts...
              </div>
            ) : filteredRecentBlogs.length === 0 ? (
              <div className="p-10 text-center text-xs text-neutral-500">
                No recent published blog posts found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#0a0a0a]/10 bg-[#f4f1ea]/40 text-[11px] font-mono uppercase text-neutral-600">
                      <th className="py-2.5 px-5">Recent Blog Post</th>
                      <th className="py-2.5 px-3">Live</th>
                      <th className="py-2.5 px-3">Sitemap</th>
                      <th className="py-2.5 px-3">RSS</th>
                      <th className="py-2.5 px-3">/blog</th>
                      <th className="py-2.5 px-3">Schema</th>
                      <th className="py-2.5 px-5 text-right">Google Indexing Tools</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0a0a0a]/10">
                    {filteredRecentBlogs.map((b) => {
                      const gscLive = gscVerdicts[b.url];
                      return (
                        <tr key={b.slug} className="hover:bg-[#f4f1ea]/40">
                          <td className="py-3 px-5 max-w-sm">
                            <a
                              href={b.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-bold text-[#0a0a0a] hover:text-[#b8430d] hover:underline block truncate"
                              title={b.title}
                            >
                              {b.title}
                            </a>
                            <div className="font-mono text-[11px] text-neutral-500 truncate mt-0.5">
                              /blog/{b.slug}
                              {b.publishedAt ? ` · ${new Date(b.publishedAt).toLocaleDateString()}` : ''}
                              {` · ${b.ssrWords}w`}
                            </div>
                            {b.issues.length > 0 && (
                              <div className="text-[11px] text-[#b8430d] font-medium mt-0.5">
                                {b.issues.join(' · ')}
                              </div>
                            )}
                            {gscLive && (
                              <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                                GSC Verdict: {gscLive.verdict} — {gscLive.coverageState}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono whitespace-nowrap">
                            <span className={b.indexable ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                              {b.httpStatus || 'ERR'}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {b.inSitemap ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600" />
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {b.inFeedXml ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-amber-500" />
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {b.linkedOnBlogIndex ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600" />
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {b.hasArticleSchema ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-amber-500" />
                            )}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={b.gscInspectUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded"
                              >
                                Request Indexing
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <a
                                href={b.googleSiteQueryUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-neutral-700 border border-[#0a0a0a]/20 hover:bg-neutral-100 rounded"
                              >
                                Check Google
                              </a>
                              {gscConnected && onInspectGscUrl && (
                                <button
                                  type="button"
                                  onClick={() => void handleLiveGscInspectRow(b.url)}
                                  disabled={inspectingUrl === b.url}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded disabled:opacity-60"
                                >
                                  {inspectingUrl === b.url ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Globe className="w-3 h-3 text-[#fc5d15]" />
                                  )}
                                  GSC API
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleFixNonCrawledAndPing([b.url])}
                                disabled={fixingSingleUrl === b.url}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-neutral-800 bg-[#f4f1ea] border border-[#0a0a0a]/15 hover:bg-[#e8e3d8] rounded disabled:opacity-60"
                              >
                                {fixingSingleUrl === b.url ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                Ping
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
