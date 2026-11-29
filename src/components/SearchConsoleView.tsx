import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Link2,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  SearchCheck,
  Upload,
  Zap,
} from 'lucide-react';
import {
  GscDashboardData,
  GscMetricRow,
  GscSiteEntry,
  GscUrlInspection,
  IndexingRecord,
  IndexingStatus,
  StudioSeedTopic,
} from '../types';
import {
  downloadGscKeywordsAsCsv,
  exportGscKeywordsToGoogleSheets,
  extractDomainFromGscSite,
  formatGscCountry,
  GSC_ENABLE_API_URL,
  GSC_OAUTH_TEST_USERS_URL,
} from '../lib/searchConsole';
import { ConfirmModal } from './ConfirmModal';

interface SearchConsoleViewProps {
  connected: boolean;
  connecting: boolean;
  sites: GscSiteEntry[];
  selectedSite: string;
  data: GscDashboardData | null;
  days: number;
  loading: boolean;
  error: string | null;
  onConnect: () => Promise<void>;
  onRetrySites: () => Promise<void>;
  onImportCsv: (files: FileList) => Promise<void>;
  onSelectSite: (siteUrl: string) => void;
  onChangeDays: (days: number) => void;
  onRefresh: () => Promise<void>;
  onSyncSiteToProfile: (siteUrl: string) => Promise<void>;
  onInspectUrl: (url: string) => Promise<GscUrlInspection>;
  onSendKeywordToStudio: (seed: StudioSeedTopic) => void;
  onSendKeywordToRadar: (keyword: string) => void;
  onSendPageToAudit: (url: string) => void;
  onSaveInspectionToTracker: (
    item: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

function getKeywordOpportunity(row: GscMetricRow): {
  label: string;
  toneClass: string;
} {
  if (row.position <= 3.5 && row.ctr < 0.04 && row.impressions >= 30) {
    return { label: 'Boost Title CTR', toneClass: 'text-orange-600 font-semibold' };
  }
  if (row.position > 3.5 && row.position <= 15 && row.impressions >= 20) {
    return { label: 'Quick Win (Push to Top 3)', toneClass: 'text-orange-600 font-bold' };
  }
  if (row.position <= 3.5) {
    return { label: 'Top 3 Winner', toneClass: 'text-green-700 font-semibold' };
  }
  if (row.ctr < 0.02 && row.impressions >= 50) {
    return { label: 'Low CTR Snippet', toneClass: 'text-neutral-900 font-semibold' };
  }
  return { label: 'Growth Target', toneClass: 'text-neutral-500 font-medium' };
}

const PAGE_SIZE = 100;

export const SearchConsoleView: React.FC<SearchConsoleViewProps> = ({
  connected,
  connecting,
  sites,
  selectedSite,
  data,
  days,
  loading,
  error,
  onConnect,
  onRetrySites,
  onImportCsv,
  onSelectSite,
  onChangeDays,
  onRefresh,
  onSyncSiteToProfile,
  onInspectUrl,
  onSendKeywordToStudio,
  onSendKeywordToRadar,
  onSendPageToAudit,
  onSaveInspectionToTracker,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'keywords' | 'pages' | 'audience' | 'inspect'>('keywords');
  const [keywordFilter, setKeywordFilter] = useState<'all' | 'quickwins' | 'lowctr' | 'top3'>('all');
  const [keywordSearch, setKeywordSearch] = useState('');
  const [keywordSort, setKeywordSort] = useState<'clicks' | 'impressions' | 'position' | 'ctr'>('clicks');
  const [keywordPage, setKeywordPage] = useState(1);
  const [showAllKeywords, setShowAllKeywords] = useState(false);
  const [pageSearch, setPageSearch] = useState('');

  // Live URL Inspection state
  const [inspectInput, setInspectInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectionResult, setInspectionResult] = useState<GscUrlInspection | null>(null);
  const [savingTracker, setSavingTracker] = useState(false);

  // Google Sheets export modal
  const [confirmSheets, setConfirmSheets] = useState(false);
  const [exportingSheets, setExportingSheets] = useState(false);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const isApiDisabledError = Boolean(
    error &&
      (error.toLowerCase().includes('disabled') ||
        error.toLowerCase().includes('not enabled') ||
        error.toLowerCase().includes('searchconsole.googleapis.com'))
  );

  const keywordCounts = useMemo(() => {
    const list = data?.keywords || [];
    return {
      all: list.length,
      quickwins: list.filter((r) => r.position >= 4 && r.position <= 15).length,
      lowctr: list.filter((r) => r.ctr < 0.02 && r.impressions >= 20).length,
      top3: list.filter((r) => r.position <= 3.5).length,
    };
  }, [data?.keywords]);

  const filteredKeywords = useMemo(() => {
    const list = data?.keywords || [];
    const q = keywordSearch.trim().toLowerCase();
    const filtered = list.filter((row) => {
      if (q && !row.key.toLowerCase().includes(q)) return false;
      if (keywordFilter === 'quickwins') {
        return row.position >= 4 && row.position <= 15;
      }
      if (keywordFilter === 'lowctr') {
        return row.ctr < 0.02 && row.impressions >= 20;
      }
      if (keywordFilter === 'top3') {
        return row.position <= 3.5;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (keywordSort === 'position') return a.position - b.position;
      if (keywordSort === 'impressions') return b.impressions - a.impressions;
      if (keywordSort === 'ctr') return b.ctr - a.ctr;
      return b.clicks - a.clicks;
    });
  }, [data?.keywords, keywordFilter, keywordSearch, keywordSort]);

  const totalKeywordPages = Math.max(1, Math.ceil(filteredKeywords.length / PAGE_SIZE));
  const safePage = Math.min(keywordPage, totalKeywordPages);
  const visibleKeywords = showAllKeywords
    ? filteredKeywords
    : filteredKeywords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const filteredPages = useMemo(() => {
    const list = data?.pages || [];
    const q = pageSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.key.toLowerCase().includes(q));
  }, [data?.pages, pageSearch]);

  const handleCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await onImportCsv(files);
    }
    e.target.value = '';
  };

  const handleRunInspection = async (urlOverride?: string) => {
    const raw = (urlOverride ?? inspectInput).trim() || extractDomainFromGscSite(selectedSite);
    if (!raw) return;
    setInspectInput(raw);
    setSubTab('inspect');
    setInspecting(true);
    try {
      const result = await onInspectUrl(raw);
      setInspectionResult(result);
      onNotify('success', 'Live Google URL Inspection completed', result.coverageState);
    } catch (err) {
      onNotify(
        'error',
        'Google URL Inspection failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setInspecting(false);
    }
  };

  const handleAddInspectionToTracker = async () => {
    if (!inspectionResult) return;
    setSavingTracker(true);
    try {
      const isIndexed =
        inspectionResult.verdict === 'PASS' ||
        inspectionResult.coverageState.toLowerCase().includes('indexed');
      const status: IndexingStatus = isIndexed
        ? 'Indexed'
        : inspectionResult.coverageState.toLowerCase().includes('discovered') ||
            inspectionResult.coverageState.toLowerCase().includes('crawled')
          ? 'Submitted'
          : 'Ready to Submit';

      await onSaveInspectionToTracker({
        url: inspectionResult.inspectionUrl,
        title: inspectionResult.inspectionUrl.replace(/^https?:\/\//, ''),
        canonicalUrl:
          inspectionResult.googleCanonical ||
          inspectionResult.userCanonical ||
          inspectionResult.inspectionUrl,
        schemaTypes: ['Google Search Console Verified'],
        status,
        notes: `${inspectionResult.coverageState} · Fetch: ${inspectionResult.pageFetchState}${
          inspectionResult.lastCrawlTime
            ? ` · Last crawl: ${new Date(inspectionResult.lastCrawlTime).toLocaleDateString()}`
            : ''
        }`,
      });
      onNotify('success', 'Saved live GSC verdict to Indexing Tracker');
    } finally {
      setSavingTracker(false);
    }
  };

  const handleConfirmSheetsExport = async () => {
    if (!data) return;
    setExportingSheets(true);
    try {
      const res = await exportGscKeywordsToGoogleSheets(data);
      setConfirmSheets(false);
      onNotify('success', 'Search Console report exported to Google Sheets', res.url);
    } catch (err) {
      onNotify(
        'error',
        'Google Sheets export failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setExportingSheets(false);
    }
  };

  // Chart calculations (SVG dual series: Orange Clicks + Matte Black Impressions)
  const chartModel = useMemo(() => {
    const points = data?.daily || [];
    if (points.length < 2) return null;
    const width = 920;
    const height = 210;
    const padLeft = 12;
    const padRight = 12;
    const padTop = 16;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const maxClicks = Math.max(...points.map((p) => p.clicks), 1);
    const maxImpr = Math.max(...points.map((p) => p.impressions), 1);

    const xFor = (idx: number) =>
      padLeft + (idx / Math.max(points.length - 1, 1)) * innerW;
    const yClicks = (val: number) => padTop + innerH - (val / maxClicks) * innerH;
    const yImpr = (val: number) => padTop + innerH - (val / maxImpr) * innerH;

    const clicksLine = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yClicks(p.clicks).toFixed(1)}`)
      .join(' ');
    const clicksArea = `${clicksLine} L ${xFor(points.length - 1).toFixed(1)} ${(
      padTop + innerH
    ).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

    const imprLine = points
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yImpr(p.impressions).toFixed(1)}`
      )
      .join(' ');

    const labelIndices = [
      0,
      Math.floor(points.length / 3),
      Math.floor((points.length * 2) / 3),
      points.length - 1,
    ];
    const xLabels = Array.from(new Set(labelIndices)).map((idx) => ({
      x: xFor(idx),
      label: points[idx].date.slice(5),
    }));

    return {
      width,
      height,
      clicksLine,
      clicksArea,
      imprLine,
      xLabels,
      maxClicks,
      maxImpr,
    };
  }, [data?.daily]);

  const hiddenCsvInput = (
    <input
      ref={csvInputRef}
      type="file"
      accept=".csv,text/csv"
      multiple
      onChange={handleCsvChange}
      className="hidden"
    />
  );

  // Disconnected state (and no imported CSV data loaded)
  if (!connected && !data) {
    return (
      <div className="space-y-6">
        {hiddenCsvInput}
        <section className="rounded-xl bg-neutral-950 text-white border border-neutral-800 p-7 sm:p-9">
          <div className="max-w-3xl">
            <div className="text-xs font-mono uppercase tracking-wider text-orange-500 font-semibold">
              Live Google Search Console Integration
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mt-2">
              Connect Your Search Console Keywords, Traffic &amp; Index Data
            </h1>
            <p className="text-sm text-neutral-300 mt-3 leading-relaxed">
              Sign in with your Google Search Console owner account to pull up to 1,000 real search
              queries, clicks, impressions, CTR, average rankings, top landing pages, devices,
              countries, sitemaps, and live URL Inspection directly into RankPress.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onConnect}
                disabled={connecting}
                className="inline-flex items-center gap-3 px-5 py-2.5 text-sm font-semibold text-neutral-950 bg-white hover:bg-neutral-100 rounded-lg border border-neutral-300 shadow-sm transition-colors disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                ) : (
                  <GoogleGLogo className="w-4 h-4" />
                )}
                <span>{connecting ? 'Connecting Google Account...' : 'Sign in with Google'}</span>
              </button>

              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-lg transition-colors"
              >
                <Upload className="w-4 h-4 text-orange-500" />
                Import GSC CSV Export
              </button>
            </div>

            {error && (
              <div className="mt-6 p-4 rounded-xl bg-neutral-900 border border-orange-500/60 text-xs text-neutral-200 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <div className="font-bold text-white">
                      {isApiDisabledError
                        ? 'One-Time Google Cloud API Activation Required'
                        : 'Google Search Console Connection Notice'}
                    </div>
                    <p className="mt-1 text-neutral-300">{error}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pl-6">
                  {isApiDisabledError && (
                    <a
                      href={GSC_ENABLE_API_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-neutral-950 bg-orange-500 hover:bg-orange-400 rounded-lg transition-colors"
                    >
                      1. Enable Google Search Console API
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={onRetrySites}
                    disabled={connecting}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 rounded-lg transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${connecting ? 'animate-spin' : ''}`} />
                    {isApiDisabledError ? '2. Check & Load Live Properties' : 'Retry Connection'}
                  </button>
                  <a
                    href={GSC_OAUTH_TEST_USERS_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-400 hover:text-white underline"
                  >
                    OAuth Consent / Test Users
                  </a>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="border border-neutral-200 rounded-xl bg-white p-5">
            <div className="text-xs font-mono font-bold text-orange-600 uppercase">01 · Keywords</div>
            <h2 className="text-sm font-bold text-neutral-950 mt-1.5">
              All Ranking Queries &amp; Quick Wins
            </h2>
            <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
              Loads up to 1,000 real Search Console queries, flags positions 4–15 and low-CTR gaps,
              and sends any keyword to Autopilot Blog or Traffic Radar in one click.
            </p>
          </div>
          <div className="border border-neutral-200 rounded-xl bg-white p-5">
            <div className="text-xs font-mono font-bold text-orange-600 uppercase">02 · Traffic</div>
            <h2 className="text-sm font-bold text-neutral-950 mt-1.5">
              Clicks, Impressions &amp; Top Pages
            </h2>
            <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
              Inspect 7-day, 28-day, and 90-day organic trends across 250 landing pages, devices,
              and countries, then trigger a live SEO audit on any page.
            </p>
          </div>
          <div className="border border-neutral-200 rounded-xl bg-white p-5">
            <div className="text-xs font-mono font-bold text-orange-600 uppercase">03 · Indexing</div>
            <h2 className="text-sm font-bold text-neutral-950 mt-1.5">
              Real Sitemaps &amp; URL Inspection
            </h2>
            <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
              Query Google&apos;s live URL Inspection API for crawl dates, canonicals, and live
              indexing verdicts, and sync directly to your Indexing Tracker.
            </p>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {hiddenCsvInput}

      {/* Control Strip */}
      <section className="border border-neutral-200 rounded-xl bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
                {connected ? 'Verified Search Console Property' : 'Imported Search Console Dataset'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {connected ? (
                  <select
                    value={selectedSite}
                    onChange={(e) => onSelectSite(e.target.value)}
                    className="px-3 py-2 text-sm font-semibold text-neutral-950 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600 min-w-[240px]"
                  >
                    {sites.length === 0 ? (
                      <option value="">No verified properties found</option>
                    ) : (
                      sites.map((s) => (
                        <option key={s.siteUrl} value={s.siteUrl}>
                          {s.siteUrl} ({s.permissionLevel.replace('site', '')})
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <div className="px-3 py-2 text-sm font-semibold text-neutral-950 bg-neutral-50 border border-neutral-300 rounded-lg">
                    {data?.siteUrl || 'Imported GSC CSV'}
                  </div>
                )}
                {(selectedSite || data?.siteUrl) && (
                  <button
                    type="button"
                    onClick={() => onSyncSiteToProfile(selectedSite || data?.siteUrl || '')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-neutral-100 hover:bg-neutral-200 border border-neutral-300 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5 text-orange-600" />
                    Sync to Site Profile
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {connected && (
              <>
                <div className="inline-flex items-center p-1 bg-neutral-100 border border-neutral-200 rounded-lg">
                  {[7, 28, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onChangeDays(d)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                        days === d
                          ? 'bg-neutral-950 text-white'
                          : 'text-neutral-600 hover:text-neutral-950'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading || !selectedSite}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-orange-600' : ''}`} />
                  Refresh
                </button>
              </>
            )}

            {!connected && (
              <button
                type="button"
                onClick={onConnect}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap"
              >
                <GoogleGLogo className="w-3.5 h-3.5" />
                Connect Live API
              </button>
            )}

            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-orange-600" />
              Import CSV
            </button>

            {data && data.keywords.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    downloadGscKeywordsAsCsv(data.keywords, data.siteUrl);
                    onNotify('success', 'Downloaded GSC keywords CSV');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-orange-600" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSheets(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-orange-500" />
                  Export Sheets
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-4 p-4 rounded-lg bg-neutral-950 text-white border border-orange-500/60 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 max-w-2xl">
              <AlertCircle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <div className="flex items-center gap-2">
              {isApiDisabledError && (
                <a
                  href={GSC_ENABLE_API_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-neutral-950 bg-orange-500 hover:bg-orange-400 rounded-md whitespace-nowrap"
                >
                  Enable API
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={onRetrySites}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 rounded-md whitespace-nowrap"
              >
                Retry Live Fetch
              </button>
            </div>
          </div>
        )}
      </section>

      {/* No Verified Properties State */}
      {connected && !loading && sites.length === 0 && !data && (
        <section className="border border-neutral-200 rounded-xl bg-white p-10 text-center">
          <p className="text-base font-bold text-neutral-950">
            No verified Google Search Console properties found on this account
          </p>
          <p className="text-xs text-neutral-600 mt-1.5 max-w-lg mx-auto">
            Verify your domain in Google Search Console or reconnect using the Google account that
            owns your Search Console property.
          </p>
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onConnect}
              className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg"
            >
              Switch Google Account
            </button>
            <a
              href="https://search.google.com/search-console"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-900 hover:text-orange-600"
            >
              Open Search Console
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>
      )}

      {loading && (
        <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4 animate-pulse">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 bg-neutral-100 rounded-lg" />
            ))}
          </div>
          <div className="h-44 bg-neutral-100 rounded-lg" />
        </div>
      )}

      {!loading && data && (
        <>
          {/* 4-Column Tabular KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 border border-neutral-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-neutral-200">
            <div className="p-5">
              <div className="text-xs font-medium text-neutral-500">Total Search Clicks</div>
              <div className="mt-1.5 text-2xl font-bold text-orange-600 font-mono tabular-nums">
                {data.totals.clicks.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-neutral-500 font-mono">
                {data.startDate} → {data.endDate}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-neutral-500">Total Impressions</div>
              <div className="mt-1.5 text-2xl font-bold text-neutral-950 font-mono tabular-nums">
                {data.totals.impressions.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                {data.keywords.length.toLocaleString()} ranking keywords loaded
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-neutral-500">Average CTR</div>
              <div className="mt-1.5 text-2xl font-bold text-neutral-950 font-mono tabular-nums">
                {(data.totals.ctr * 100).toFixed(2)}%
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                Across {data.pages.length.toLocaleString()} landing pages
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs font-medium text-neutral-500">Average Position</div>
              <div className="mt-1.5 text-2xl font-bold text-neutral-950 font-mono tabular-nums">
                {data.totals.position > 0 ? data.totals.position.toFixed(1) : '—'}
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                Impression-weighted Google rank
              </div>
            </div>
          </section>

          {/* Daily Clicks & Impressions Trend Chart */}
          {chartModel && (
            <section className="border border-neutral-200 rounded-xl bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="text-sm font-bold text-neutral-950">
                    Organic Search Traffic Trend ({data.days} Days)
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Daily clicks (peak {chartModel.maxClicks.toLocaleString()}) vs impressions (peak{' '}
                    {chartModel.maxImpr.toLocaleString()})
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-orange-600">
                    <span className="w-3 h-0.5 bg-orange-600 inline-block" />
                    Clicks
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-neutral-900">
                    <span className="w-3 h-0.5 bg-neutral-900 inline-block" />
                    Impressions
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
                  className="w-full h-52 min-w-[540px]"
                  role="img"
                  aria-label="Google Search Console daily clicks and impressions trend"
                >
                  <defs>
                    <linearGradient id="gscClicksGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ea580c" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#ea580c" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75, 1].map((frac, idx) => (
                    <line
                      key={idx}
                      x1="12"
                      x2={chartModel.width - 12}
                      y1={16 + (chartModel.height - 44) * frac}
                      y2={16 + (chartModel.height - 44) * frac}
                      stroke="#e5e5e5"
                      strokeDasharray="3 3"
                    />
                  ))}
                  <path d={chartModel.clicksArea} fill="url(#gscClicksGrad)" />
                  <path
                    d={chartModel.imprLine}
                    fill="none"
                    stroke="#171717"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={chartModel.clicksLine}
                    fill="none"
                    stroke="#ea580c"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {chartModel.xLabels.map((lbl, idx) => (
                    <text
                      key={idx}
                      x={lbl.x}
                      y={chartModel.height - 6}
                      textAnchor={
                        idx === 0
                          ? 'start'
                          : idx === chartModel.xLabels.length - 1
                            ? 'end'
                            : 'middle'
                      }
                      className="fill-neutral-500 text-[11px] font-mono"
                    >
                      {lbl.label}
                    </text>
                  ))}
                </svg>
              </div>
            </section>
          )}

          {/* Sub-Navigation */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
            {[
              { id: 'keywords', label: `Keywords (${data.keywords.length.toLocaleString()})` },
              { id: 'pages', label: `Top Pages (${data.pages.length.toLocaleString()})` },
              { id: 'audience', label: 'Devices & Countries' },
              { id: 'inspect', label: `Sitemaps & URL Inspection (${data.sitemaps.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as typeof subTab)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  subTab === tab.id
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-700 hover:text-neutral-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: KEYWORDS & OPPORTUNITIES (ALL KEYWORDS PAGINATED + SHOW ALL) */}
          {subTab === 'keywords' && (
            <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
              <div className="p-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={keywordSearch}
                    onChange={(e) => {
                      setKeywordSearch(e.target.value);
                      setKeywordPage(1);
                    }}
                    placeholder="Filter all Search Console queries..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
                    {[
                      { id: 'all', label: `All (${keywordCounts.all})` },
                      { id: 'quickwins', label: `Quick Wins (${keywordCounts.quickwins})` },
                      { id: 'lowctr', label: `Low CTR (${keywordCounts.lowctr})` },
                      { id: 'top3', label: `Top 3 (${keywordCounts.top3})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setKeywordFilter(f.id as typeof keywordFilter);
                          setKeywordPage(1);
                        }}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap font-mono tabular-nums ${
                          keywordFilter === f.id
                            ? 'bg-orange-600 text-white'
                            : 'text-neutral-600 hover:text-neutral-950'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={keywordSort}
                    onChange={(e) => setKeywordSort(e.target.value as typeof keywordSort)}
                    aria-label="Sort keywords"
                    className="px-2.5 py-1.5 text-xs font-semibold border border-neutral-300 rounded-lg bg-white focus:outline-none focus:border-orange-600"
                  >
                    <option value="clicks">Sort: Clicks</option>
                    <option value="impressions">Sort: Impressions</option>
                    <option value="position">Sort: Best Position</option>
                    <option value="ctr">Sort: Highest CTR</option>
                  </select>
                </div>
              </div>

              {filteredKeywords.length === 0 ? (
                <div className="p-10 text-center text-xs text-neutral-500">
                  No Search Console keywords match this filter for the selected {data.days}-day range.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                          <th className="py-2.5 px-4 w-10 text-right">#</th>
                          <th className="py-2.5 px-4">Search Query</th>
                          <th className="py-2.5 px-3 text-right">Clicks</th>
                          <th className="py-2.5 px-3 text-right">Impressions</th>
                          <th className="py-2.5 px-3 text-right">CTR</th>
                          <th className="py-2.5 px-3 text-right">Position</th>
                          <th className="py-2.5 px-4">Opportunity</th>
                          <th className="py-2.5 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 text-xs">
                        {visibleKeywords.map((row, idx) => {
                          const opp = getKeywordOpportunity(row);
                          const rankIndex = showAllKeywords
                            ? idx + 1
                            : (safePage - 1) * PAGE_SIZE + idx + 1;
                          return (
                            <tr key={row.key} className="hover:bg-neutral-50 transition-colors">
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-400">
                                {rankIndex}
                              </td>
                              <td className="py-3 px-4 font-semibold text-neutral-950 max-w-xs truncate">
                                {row.key}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-orange-600">
                                {row.clicks.toLocaleString()}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-800">
                                {row.impressions.toLocaleString()}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-700">
                                {(row.ctr * 100).toFixed(1)}%
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-neutral-950">
                                {row.position.toFixed(1)}
                              </td>
                              <td className={`py-3 px-4 whitespace-nowrap ${opp.toneClass}`}>
                                {opp.label}
                              </td>
                              <td className="py-3 px-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3 font-semibold">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSendKeywordToStudio({
                                        topic: row.key,
                                        primaryKeyword: row.key,
                                        trendingAngle: `GSC live data: ${row.impressions.toLocaleString()} impressions, avg pos ${row.position.toFixed(1)}, ${(row.ctr * 100).toFixed(1)}% CTR`,
                                        autoRun: true,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-800"
                                  >
                                    <Zap className="w-3 h-3" />
                                    Autopilot Post
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSendKeywordToRadar(row.key)}
                                    className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950"
                                  >
                                    <Radar className="w-3 h-3" />
                                    Radar
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  {filteredKeywords.length > PAGE_SIZE && (
                    <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <span className="text-neutral-600 font-mono tabular-nums">
                        Showing{' '}
                        {showAllKeywords
                          ? `1–${filteredKeywords.length}`
                          : `${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(
                              safePage * PAGE_SIZE,
                              filteredKeywords.length
                            )}`}{' '}
                        of {filteredKeywords.length.toLocaleString()} keywords
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAllKeywords((prev) => !prev)}
                          className="px-2.5 py-1 font-semibold border border-neutral-300 bg-white hover:bg-neutral-100 rounded-md text-neutral-900"
                        >
                          {showAllKeywords
                            ? 'Paginate (100/page)'
                            : `Show All (${filteredKeywords.length})`}
                        </button>
                        {!showAllKeywords && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={safePage <= 1}
                              onClick={() => setKeywordPage((p) => Math.max(1, p - 1))}
                              className="p-1.5 border border-neutral-300 bg-white rounded-md disabled:opacity-40"
                              aria-label="Previous keyword page"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 font-mono tabular-nums text-neutral-700">
                              {safePage}/{totalKeywordPages}
                            </span>
                            <button
                              type="button"
                              disabled={safePage >= totalKeywordPages}
                              onClick={() =>
                                setKeywordPage((p) => Math.min(totalKeywordPages, p + 1))
                              }
                              className="p-1.5 border border-neutral-300 bg-white rounded-md disabled:opacity-40"
                              aria-label="Next keyword page"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* TAB 2: TOP PAGES */}
          {subTab === 'pages' && (
            <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
              <div className="p-4 border-b border-neutral-200 flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pageSearch}
                    onChange={(e) => setPageSearch(e.target.value)}
                    placeholder="Filter landing page URLs..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600"
                  />
                </div>
                <span className="text-xs text-neutral-500">
                  Send any ranking page directly to Site SEO Audit or live URL Inspection
                </span>
              </div>

              {filteredPages.length === 0 ? (
                <div className="p-10 text-center text-xs text-neutral-500">
                  No top pages returned for this period.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                        <th className="py-2.5 px-5">Landing Page URL</th>
                        <th className="py-2.5 px-3 text-right">Clicks</th>
                        <th className="py-2.5 px-3 text-right">Impressions</th>
                        <th className="py-2.5 px-3 text-right">CTR</th>
                        <th className="py-2.5 px-3 text-right">Avg Pos</th>
                        <th className="py-2.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs">
                      {filteredPages.map((page) => (
                        <tr key={page.key} className="hover:bg-neutral-50">
                          <td className="py-3 px-5 max-w-md">
                            <a
                              href={page.key}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-neutral-950 hover:text-orange-600 truncate block"
                              title={page.key}
                            >
                              {page.key}
                            </a>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-orange-600">
                            {page.clicks.toLocaleString()}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-800">
                            {page.impressions.toLocaleString()}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-neutral-700">
                            {(page.ctr * 100).toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-neutral-950">
                            {page.position.toFixed(1)}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3 font-semibold">
                              <button
                                type="button"
                                onClick={() => onSendPageToAudit(page.key)}
                                className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-800"
                              >
                                <SearchCheck className="w-3.5 h-3.5" />
                                Audit URL
                              </button>
                              {connected && (
                                <button
                                  type="button"
                                  onClick={() => handleRunInspection(page.key)}
                                  className="inline-flex items-center gap-1 text-neutral-700 hover:text-neutral-950"
                                >
                                  <Globe className="w-3.5 h-3.5" />
                                  Inspect Index
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: DEVICES & COUNTRIES */}
          {subTab === 'audience' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-200">
                  <h3 className="text-sm font-bold text-neutral-950">Traffic by Device</h3>
                </div>
                <div className="divide-y divide-neutral-100">
                  {data.devices.length === 0 ? (
                    <div className="p-8 text-center text-xs text-neutral-500">No device data.</div>
                  ) : (
                    data.devices.map((dev) => {
                      const share =
                        data.totals.clicks > 0
                          ? Math.round((dev.clicks / data.totals.clicks) * 100)
                          : 0;
                      return (
                        <div key={dev.key} className="p-4 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-neutral-950 uppercase">{dev.key}</span>
                            <span className="font-mono tabular-nums text-neutral-700">
                              <strong className="text-orange-600">{dev.clicks.toLocaleString()}</strong>{' '}
                              clicks ({share}%) · {dev.impressions.toLocaleString()} impr · pos{' '}
                              {dev.position.toFixed(1)}
                            </span>
                          </div>
                          <div className="h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-orange-600 rounded-full"
                              style={{ width: `${Math.max(share, 2)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-200">
                  <h3 className="text-sm font-bold text-neutral-950">
                    Top Countries ({data.countries.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50 font-semibold text-neutral-600">
                        <th className="py-2 px-4">Country</th>
                        <th className="py-2 px-3 text-right">Clicks</th>
                        <th className="py-2 px-3 text-right">Impressions</th>
                        <th className="py-2 px-4 text-right">Avg Pos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {data.countries.slice(0, 20).map((c) => (
                        <tr key={c.key} className="hover:bg-neutral-50">
                          <td className="py-2.5 px-4 font-semibold text-neutral-950">
                            {formatGscCountry(c.key)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-orange-600">
                            {c.clicks.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-700">
                            {c.impressions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-neutral-900">
                            {c.position.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: SITEMAPS & LIVE URL INSPECTION */}
          {subTab === 'inspect' && (
            <div className="space-y-6">
              <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-neutral-950">
                    Live Google Search Console URL Inspection
                  </h2>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    {connected
                      ? `Query Google's official URL Inspection API for any URL on ${selectedSite}.`
                      : 'Connect the live Google Search Console API above to run live URL Inspection.'}
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRunInspection();
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    value={inspectInput}
                    onChange={(e) => setInspectInput(e.target.value)}
                    placeholder={extractDomainFromGscSite(selectedSite || data.siteUrl)}
                    className="flex-1 px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600"
                  />
                  <button
                    type="submit"
                    disabled={inspecting || !connected}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {inspecting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    {inspecting ? 'Inspecting in Google...' : 'Inspect Live URL'}
                  </button>
                </form>

                {inspectionResult && (
                  <div className="border border-neutral-200 rounded-xl bg-neutral-50 p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <CheckCircle2
                            className={`w-4 h-4 ${
                              inspectionResult.verdict === 'PASS'
                                ? 'text-green-700'
                                : 'text-orange-600'
                            }`}
                          />
                          <span
                            className={
                              inspectionResult.verdict === 'PASS'
                                ? 'text-green-700'
                                : 'text-orange-600'
                            }
                          >
                            Verdict: {inspectionResult.verdict}
                          </span>
                          <span className="text-neutral-400">·</span>
                          <span className="text-neutral-900">{inspectionResult.coverageState}</span>
                        </div>
                        <div className="text-xs font-mono text-neutral-600 mt-1 break-all">
                          {inspectionResult.inspectionUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddInspectionToTracker}
                        disabled={savingTracker}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg whitespace-nowrap disabled:opacity-60"
                      >
                        {savingTracker ? 'Saving...' : 'Save to Indexing Tracker'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div className="bg-white border border-neutral-200 rounded-lg p-3">
                        <div className="text-neutral-500">Indexing State</div>
                        <div className="font-mono font-semibold text-neutral-950 mt-0.5 break-all">
                          {inspectionResult.indexingState}
                        </div>
                      </div>
                      <div className="bg-white border border-neutral-200 rounded-lg p-3">
                        <div className="text-neutral-500">Page Fetch</div>
                        <div className="font-mono font-semibold text-neutral-950 mt-0.5 break-all">
                          {inspectionResult.pageFetchState}
                        </div>
                      </div>
                      <div className="bg-white border border-neutral-200 rounded-lg p-3">
                        <div className="text-neutral-500">Last Crawl Time</div>
                        <div className="font-mono font-semibold text-neutral-950 mt-0.5">
                          {inspectionResult.lastCrawlTime
                            ? new Date(inspectionResult.lastCrawlTime).toLocaleString()
                            : 'Not crawled yet'}
                        </div>
                      </div>
                      <div className="bg-white border border-neutral-200 rounded-lg p-3">
                        <div className="text-neutral-500">Google Canonical</div>
                        <div className="font-mono font-semibold text-neutral-950 mt-0.5 truncate">
                          {inspectionResult.googleCanonical || 'None selected'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-neutral-200">
                  <h3 className="text-sm font-bold text-neutral-950">
                    Submitted Sitemaps in Google Search Console ({data.sitemaps.length})
                  </h3>
                </div>
                {data.sitemaps.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500">
                    No sitemaps submitted yet for {selectedSite || data.siteUrl}. Generate one in
                    Indexing &amp; Cal and submit it in Google Search Console.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-neutral-50 font-semibold text-neutral-600">
                          <th className="py-2.5 px-6">Sitemap URL</th>
                          <th className="py-2.5 px-4">Last Submitted</th>
                          <th className="py-2.5 px-4">Last Downloaded</th>
                          <th className="py-2.5 px-6 text-right">Warnings / Errors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {data.sitemaps.map((sm) => (
                          <tr key={sm.path} className="hover:bg-neutral-50">
                            <td className="py-3 px-6 font-mono text-neutral-950">{sm.path}</td>
                            <td className="py-3 px-4 font-mono text-neutral-600">
                              {sm.lastSubmitted
                                ? new Date(sm.lastSubmitted).toLocaleDateString()
                                : '—'}
                            </td>
                            <td className="py-3 px-4 font-mono text-neutral-600">
                              {sm.lastDownloaded
                                ? new Date(sm.lastDownloaded).toLocaleDateString()
                                : '—'}
                            </td>
                            <td className="py-3 px-6 text-right font-mono tabular-nums">
                              <span className="text-neutral-700">{sm.warnings || '0'} warn</span>
                              <span className="mx-1.5 text-neutral-300">/</span>
                              <span
                                className={
                                  Number(sm.errors || 0) > 0
                                    ? 'text-red-700 font-bold'
                                    : 'text-green-700 font-semibold'
                                }
                              >
                                {sm.errors || '0'} err
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        open={confirmSheets}
        title="Export Google Search Console Data to Google Sheets?"
        description="RankPress will create a new Google Spreadsheet with three tabs: Keywords, Top Pages, and Daily Traffic."
        details={[
          `Property: ${data?.siteUrl || ''}`,
          `Date range: ${data?.startDate || ''} to ${data?.endDate || ''}`,
          `Keywords included: ${data?.keywords.length ?? 0}`,
        ]}
        confirmLabel="Create Google Sheet"
        busy={exportingSheets}
        onConfirm={handleConfirmSheetsExport}
        onCancel={() => setConfirmSheets(false)}
      />
    </div>
  );
};
