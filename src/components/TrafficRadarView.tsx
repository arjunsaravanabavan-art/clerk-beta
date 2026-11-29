import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  GroundingSource,
  GscMetricRow,
  SiteProfile,
  StudioSeedTopic,
  TrafficCluster,
} from '../types';
import { downloadClustersAsCsv } from '../lib/workspace';
import { apiFetch } from '../lib/apiClient';
import { ConfirmModal } from './ConfirmModal';

interface TrafficRadarViewProps {
  site: SiteProfile | null;
  clusters: TrafficCluster[];
  prefillSeed?: string | null;
  gscKeywords?: GscMetricRow[];
  onClearPrefill?: () => void;
  onSaveClusters: (
    items: Array<Omit<TrafficCluster, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onDeleteCluster: (clusterId: string) => Promise<void>;
  onSendToStudio: (seed: StudioSeedTopic) => void;
  onExportSheets: (clusters: TrafficCluster[]) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export const TrafficRadarView: React.FC<TrafficRadarViewProps> = ({
  site,
  clusters,
  prefillSeed,
  gscKeywords = [],
  onClearPrefill,
  onSaveClusters,
  onDeleteCluster,
  onSendToStudio,
  onExportSheets,
  onNotify,
}) => {
  const [seedTopic, setSeedTopic] = useState('');
  const [competitorUrl, setCompetitorUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [intentFilter, setIntentFilter] = useState<string>('All');
  const [confirmSheets, setConfirmSheets] = useState(false);
  const [exportingSheets, setExportingSheets] = useState(false);
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);

  // Auto-discovered live trending niches & blog ideas for Dreamclerk
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoNiches, setAutoNiches] = useState<
    Array<{ id: string; label: string; seedQuery: string; liveQueries: string[] }>
  >([]);
  const [autoBlogIdeas, setAutoBlogIdeas] = useState<
    Array<{
      title: string;
      primaryKeyword: string;
      secondaryKeywords?: string[];
      nicheTag?: string;
      audience?: string;
      searchIntent?: string;
      trafficHook?: string;
    }>
  >([]);
  const [autoNewsSources, setAutoNewsSources] = useState<GroundingSource[]>([]);

  const effectiveDomain = site?.domain || 'https://www.dreamclerk.com';
  const effectiveBrand = site?.brandName || 'Dreamclerk';
  const effectiveNiche =
    site?.niche || 'Online Internship Simulation & Proof-of-Work Career Platform (India)';
  const effectiveAudience =
    site?.targetAudience ||
    'College students, engineering freshers, tech recruiters, and hiring managers across India';

  const loadAutoIdeas = async (forceRefresh = false) => {
    const cacheKey = `rankpress_auto_ideas_v1_${effectiveDomain}`;
    if (!forceRefresh) {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed?.niches) && parsed.niches.length > 0) {
            setAutoNiches(parsed.niches);
            setAutoBlogIdeas(Array.isArray(parsed.blogIdeas) ? parsed.blogIdeas : []);
            setLiveSuggestions(Array.isArray(parsed.liveSuggestions) ? parsed.liveSuggestions : []);
            setAutoNewsSources(Array.isArray(parsed.newsSources) ? parsed.newsSources : []);
            return;
          }
        }
      } catch {
        // ignore
      }
    }

    setAutoLoading(true);
    try {
      const res = await apiFetch('/api/seo/auto-ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: effectiveDomain,
          brandName: effectiveBrand,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load live trending niches.');

      setAutoNiches(Array.isArray(data.niches) ? data.niches : []);
      setAutoBlogIdeas(Array.isArray(data.blogIdeas) ? data.blogIdeas : []);
      setLiveSuggestions(Array.isArray(data.liveSuggestions) ? data.liveSuggestions : []);
      setAutoNewsSources(Array.isArray(data.newsSources) ? data.newsSources : []);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data));
      } catch {
        // ignore
      }
      if (forceRefresh) {
        onNotify(
          'success',
          `Refreshed live internet trends for ${effectiveBrand}`,
          `Found ${(data.liveSuggestions || []).length} live Google Autocomplete queries & ${(data.blogIdeas || []).length} blog ideas.`
        );
      }
    } catch (err) {
      if (forceRefresh) {
        onNotify('error', 'Live trend refresh failed', err instanceof Error ? err.message : String(err));
      }
    } finally {
      setAutoLoading(false);
    }
  };

  useEffect(() => {
    loadAutoIdeas(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDomain]);

  useEffect(() => {
    if (prefillSeed) {
      setSeedTopic(prefillSeed);
      onClearPrefill?.();
    }
  }, [prefillSeed, onClearPrefill]);

  const filteredClusters = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return clusters.filter((c) => {
      if (intentFilter !== 'All' && c.searchIntent !== intentFilter) return false;
      if (!q) return true;
      return (
        c.pillarTopic.toLowerCase().includes(q) ||
        c.trendingAngle.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.term.toLowerCase().includes(q))
      );
    });
  }, [clusters, searchFilter, intentFilter]);

  const runScanWithSeed = async (customSeed?: string) => {
    const querySeed = (customSeed ?? seedTopic).trim() || effectiveNiche;
    setScanning(true);
    try {
      const res = await apiFetch('/api/ai/traffic-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: effectiveDomain,
          niche: effectiveNiche,
          targetAudience: effectiveAudience,
          seedTopic: querySeed,
          competitorUrl: competitorUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Traffic radar scan failed.');
      }

      const rawClusters = Array.isArray(data.clusters) ? data.clusters : [];
      const sources: GroundingSource[] = Array.isArray(data.groundingSources)
        ? data.groundingSources
        : [];
      if (Array.isArray(data.liveSuggestions) && data.liveSuggestions.length > 0) {
        setLiveSuggestions(data.liveSuggestions);
      }

      if (rawClusters.length === 0) {
        throw new Error('No topic clusters were returned. Try a more specific seed topic.');
      }

      await onSaveClusters(
        rawClusters.map((c: Record<string, unknown>) => ({
          pillarTopic: String(c.pillarTopic || 'Organic Growth Topic'),
          trendingAngle: String(c.trendingAngle || ''),
          searchIntent:
            (['Informational', 'Commercial', 'Transactional', 'Navigational'].includes(
              String(c.searchIntent)
            )
              ? String(c.searchIntent)
              : 'Informational') as TrafficCluster['searchIntent'],
          crowdPotential:
            (['Breakout', 'High', 'Steady'].includes(String(c.crowdPotential))
              ? String(c.crowdPotential)
              : 'High') as TrafficCluster['crowdPotential'],
          keywords: Array.isArray(c.keywords) ? c.keywords : [],
          peopleAlsoAsk: Array.isArray(c.peopleAlsoAsk) ? c.peopleAlsoAsk : [],
          competitorGaps: Array.isArray(c.competitorGaps) ? c.competitorGaps : [],
          groundingSources: sources,
        }))
      );

      setSeedTopic('');
      onNotify(
        'success',
        `Discovered ${rawClusters.length} crowd-pulling topic clusters for ${effectiveBrand}`,
        `Grounded with ${(data.liveSuggestions || []).length} live Google Autocomplete queries & ${sources.length} web sources.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Traffic Radar scan failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setScanning(false);
    }
  };

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    await runScanWithSeed();
  };

  const handleConfirmSheetsExport = async () => {
    setExportingSheets(true);
    try {
      await onExportSheets(filteredClusters);
      setConfirmSheets(false);
    } finally {
      setExportingSheets(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Google Search Grounding Scanner */}
      <section className="border border-neutral-200 rounded-xl bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h1 className="text-xl font-bold text-neutral-950">
              Trending Topic Radar &amp; Traffic Engine
            </h1>
            <p className="text-sm text-neutral-600 mt-1">
              Discover breakout search queries, People Also Ask targets, and competitor content gaps
              powered by live Google Search Grounding.
            </p>
          </div>
          {clusters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadClustersAsCsv(filteredClusters);
                  onNotify('success', 'Downloaded keyword plan CSV');
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-orange-600" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => setConfirmSheets(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-orange-500" />
                Export to Google Sheets
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleScan} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
              Seed Topic or Crowd Angle
            </label>
            <input
              type="text"
              value={seedTopic}
              onChange={(e) => setSeedTopic(e.target.value)}
              placeholder={
                site
                  ? `e.g., ${site.niche} trends, comparisons, beginner guides`
                  : 'Enter a topic or industry to research'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
              Competitor URL (Optional)
            </label>
            <input
              type="text"
              value={competitorUrl}
              onChange={(e) => setCompetitorUrl(e.target.value)}
              placeholder="https://competitor.com/blog"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={scanning}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Radar className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Scanning...' : 'Scan SERPs'}
            </button>
          </div>
        </form>

        {gscKeywords.length > 0 && (
          <div className="mt-4 pt-4 border-t border-neutral-200 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-neutral-500">Top Search Console Queries:</span>
            {gscKeywords.slice(0, 8).map((kw) => (
              <button
                key={kw.key}
                type="button"
                onClick={() => setSeedTopic(kw.key)}
                className="px-2.5 py-1 border border-neutral-300 bg-neutral-50 hover:border-orange-500 hover:text-orange-600 rounded-md font-medium text-neutral-800 transition-colors"
              >
                {kw.key} <span className="font-mono text-neutral-500">({kw.clicks})</span>
              </button>
            ))}
          </div>
        )}

        {/* Quick 1-Click Dreamclerk Net Trend Presets */}
        <div className="mt-4 pt-4 border-t border-neutral-200 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-neutral-500">1-Click {effectiveBrand} Scans:</span>
          {[
            'online internships for freshers india',
            'how tech recruiters hire freshers proof of work',
            'virtual ai ml data science internship india',
            'fresher software portfolio without experience',
            'off campus tech internships bangalore pune chennai',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={scanning}
              onClick={() => {
                setSeedTopic(preset);
                runScanWithSeed(preset);
              }}
              className="px-2.5 py-1 border border-neutral-300 bg-white hover:border-orange-500 hover:text-orange-600 rounded-md font-medium text-neutral-800 transition-colors disabled:opacity-50"
            >
              {preset}
            </button>
          ))}
        </div>
      </section>

      {/* Auto-Discovered Live Trending Niches & Dreamclerk Blog Ideas */}
      <section className="border border-neutral-200 rounded-xl bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-neutral-950">
              Auto-Discovered Trending Niches &amp; Blog Ideas for {effectiveBrand}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Live Google Autocomplete &amp; Google News signals across online internships, tech recruiters, proof-of-work hiring, and India tech hubs ({effectiveDomain})
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAutoIdeas(true)}
            disabled={autoLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {autoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-orange-600" />
            )}
            {autoLoading ? 'Scanning Internet...' : 'Refresh Live Net Trends'}
          </button>
        </div>

        {autoLoading && autoNiches.length === 0 ? (
          <div className="p-6 space-y-3 animate-pulse">
            <div className="h-4 w-1/3 bg-neutral-200 rounded" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="h-24 bg-neutral-100 rounded-lg" />
              <div className="h-24 bg-neutral-100 rounded-lg" />
              <div className="h-24 bg-neutral-100 rounded-lg" />
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Live Trending Niches Grid */}
            {autoNiches.length > 0 && (
              <div>
                <div className="text-xs font-bold text-neutral-900 mb-3">
                  Live Trending Niches ({autoNiches.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {autoNiches.map((nicheItem) => (
                    <div
                      key={nicheItem.id}
                      className="border border-neutral-200 rounded-lg p-4 bg-neutral-50/60 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-neutral-950">{nicheItem.label}</h3>
                          <span className="text-[11px] font-mono text-orange-600 font-semibold shrink-0">
                            {nicheItem.liveQueries.length} live
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {nicheItem.liveQueries.slice(0, 5).map((q, qi) => (
                            <button
                              key={qi}
                              type="button"
                              onClick={() =>
                                onSendToStudio({
                                  topic: q,
                                  primaryKeyword: q,
                                  secondaryKeywords: nicheItem.liveQueries.filter((x) => x !== q).slice(0, 5),
                                  autoRun: true,
                                })
                              }
                              className="text-left text-[11px] px-2 py-0.5 bg-white border border-neutral-200 hover:border-orange-500 hover:text-orange-600 rounded text-neutral-700 transition-colors"
                              title="Click to write a 100/100 SEO Autopilot post for this live query"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={scanning}
                        onClick={() => {
                          setSeedTopic(nicheItem.seedQuery);
                          runScanWithSeed(nicheItem.seedQuery);
                        }}
                        className="text-left text-xs font-semibold text-orange-600 hover:text-orange-800"
                      >
                        Deep-Scan This Niche &rarr;
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Auto-Discovered Blog Ideas Table */}
            {autoBlogIdeas.length > 0 && (
              <div>
                <div className="text-xs font-bold text-neutral-900 mb-3">
                  Ready-to-Publish {effectiveBrand} Blog Ideas (Students, Internships &amp; Recruiters)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {autoBlogIdeas.map((idea, idx) => (
                    <div
                      key={idx}
                      className="border border-neutral-200 rounded-lg p-4 bg-white hover:border-neutral-400 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className="text-orange-600">{idea.nicheTag || 'Dreamclerk Topic'}</span>
                          <span className="text-neutral-500">
                            {idea.audience || 'Students & Recruiters'} · {idea.searchIntent || 'Informational'}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-neutral-950 mt-1">{idea.title}</h3>
                        <div className="text-xs font-mono text-neutral-600 mt-1">
                          Primary KW: <span className="text-neutral-950 font-semibold">{idea.primaryKeyword}</span>
                        </div>
                        {idea.trafficHook && (
                          <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                            {idea.trafficHook}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                        <button
                          type="button"
                          onClick={() =>
                            onSendToStudio({
                              topic: idea.title,
                              primaryKeyword: idea.primaryKeyword,
                              secondaryKeywords: idea.secondaryKeywords || [],
                              trendingAngle: idea.trafficHook,
                              autoRun: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          Launch 100/100 Autopilot Post
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSeedTopic(idea.primaryKeyword);
                            runScanWithSeed(idea.primaryKeyword);
                          }}
                          className="text-xs font-semibold text-neutral-700 hover:text-orange-600"
                        >
                          Expand Cluster
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Google Autocomplete Discovery Strip */}
            {liveSuggestions.length > 0 && (
              <div className="pt-4 border-t border-neutral-200">
                <div className="text-xs font-bold text-neutral-900 mb-2">
                  Live Google Autocomplete Queries Captured on the Web ({liveSuggestions.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {liveSuggestions.slice(0, 24).map((phrase, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSeedTopic(phrase)}
                      className="px-2.5 py-1 text-xs bg-neutral-50 border border-neutral-200 hover:border-orange-500 hover:text-orange-600 rounded-md text-neutral-800 transition-colors"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {autoNewsSources.length > 0 && (
              <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500">
                <span className="font-semibold text-neutral-800">Live India Hiring &amp; Internship News:</span>
                {autoNewsSources.slice(0, 5).map((src, idx) => (
                  <a
                    key={idx}
                    href={src.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-orange-600 hover:underline max-w-[260px] truncate"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Filter Bar */}
      {clusters.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter topics or keywords..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
            {['All', 'Informational', 'Commercial', 'Transactional'].map((intent) => (
              <button
                key={intent}
                type="button"
                onClick={() => setIntentFilter(intent)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  intentFilter === intent
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                {intent}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {scanning && (
        <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4 animate-pulse">
          <div className="h-5 w-1/3 bg-neutral-200 rounded" />
          <div className="h-4 w-2/3 bg-neutral-100 rounded" />
          <div className="space-y-2 pt-3">
            <div className="h-9 bg-neutral-100 rounded" />
            <div className="h-9 bg-neutral-100 rounded" />
            <div className="h-9 bg-neutral-100 rounded" />
          </div>
        </div>
      )}

      {/* Empty State */}
      {!scanning && clusters.length === 0 && (
        <div className="border border-neutral-200 rounded-xl bg-white p-12 text-center">
          <p className="text-base font-bold text-neutral-950">No topic clusters scanned yet</p>
          <p className="text-sm text-neutral-500 mt-1.5 max-w-lg mx-auto">
            Run your first live Google Search scan above to uncover breakout questions, long-tail
            keywords, and competitor content gaps tailored to {site?.brandName || 'your website'}.
          </p>
        </div>
      )}

      {/* Cluster Results */}
      <div className="space-y-6">
        {filteredClusters.map((cluster) => (
          <article
            key={cluster.id}
            className="border border-neutral-200 rounded-xl bg-white overflow-hidden"
          >
            <div className="p-6 border-b border-neutral-200 flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={
                      cluster.crowdPotential === 'Breakout'
                        ? 'font-bold text-orange-600'
                        : cluster.crowdPotential === 'High'
                          ? 'font-semibold text-neutral-950'
                          : 'font-medium text-neutral-700'
                    }
                  >
                    {cluster.crowdPotential} Crowd Potential
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{cluster.searchIntent} Intent</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{cluster.keywords.length} keywords</span>
                </div>
                <h2 className="text-lg font-bold text-neutral-950">{cluster.pillarTopic}</h2>
                {cluster.trendingAngle && (
                  <p className="text-sm text-neutral-600 mt-1.5 leading-relaxed">
                    {cluster.trendingAngle}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onSendToStudio({
                      topic: cluster.pillarTopic,
                      primaryKeyword: cluster.keywords[0]?.term || cluster.pillarTopic,
                      secondaryKeywords: cluster.keywords.slice(1, 7).map((k) => k.term),
                      trendingAngle: cluster.trendingAngle,
                      autoRun: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Autopilot Pillar Post
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendToStudio({
                      topic: cluster.pillarTopic,
                      primaryKeyword: cluster.keywords[0]?.term || cluster.pillarTopic,
                      secondaryKeywords: cluster.keywords.slice(1, 7).map((k) => k.term),
                      trendingAngle: cluster.trendingAngle,
                      autoRun: false,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                  Guided Studio
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCluster(cluster.id)}
                  className="p-2 text-neutral-400 hover:text-red-600 rounded-lg transition-colors"
                  aria-label="Delete cluster"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Keyword Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600">
                    <th className="py-2.5 px-6">Long-Tail Keyword</th>
                    <th className="py-2.5 px-4">Intent</th>
                    <th className="py-2.5 px-4">Difficulty</th>
                    <th className="py-2.5 px-4">Crowd Click Hook</th>
                    <th className="py-2.5 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {cluster.keywords.map((kw, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50 transition-colors">
                      <td className="py-3 px-6 font-semibold text-neutral-950">{kw.term}</td>
                      <td className="py-3 px-4 text-neutral-600 whitespace-nowrap">{kw.intent}</td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        <span
                          className={
                            kw.difficulty.toLowerCase().includes('low')
                              ? 'text-green-700'
                              : kw.difficulty.toLowerCase().includes('high')
                                ? 'text-red-700'
                                : 'text-orange-600'
                          }
                        >
                          {kw.difficulty}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-neutral-600 max-w-md">{kw.crowdHook}</td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onSendToStudio({
                              topic: kw.term,
                              primaryKeyword: kw.term,
                              secondaryKeywords: cluster.keywords
                                .filter((other) => other.term !== kw.term)
                                .slice(0, 6)
                                .map((o) => o.term),
                              trendingAngle: kw.crowdHook,
                              autoRun: true,
                            })
                          }
                          className="font-semibold text-orange-600 hover:text-orange-800 transition-colors"
                        >
                          Write Post
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* PAA & Competitor Gaps Split */}
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-neutral-200 border-t border-neutral-200 bg-neutral-50/60">
              <div className="p-5">
                <h3 className="text-xs font-bold text-neutral-950 mb-2.5">
                  People Also Ask (FAQ Snippet Targets)
                </h3>
                <ul className="space-y-1.5 text-xs text-neutral-700">
                  {cluster.peopleAlsoAsk.map((q, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-orange-500 font-bold">·</span>
                      <span>{q}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="p-5">
                <h3 className="text-xs font-bold text-neutral-950 mb-2.5">
                  Competitor Content Gaps to Exploit
                </h3>
                <ul className="space-y-1.5 text-xs text-neutral-700">
                  {cluster.competitorGaps.map((g, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-orange-500 font-bold">·</span>
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Grounding Sources */}
            {cluster.groundingSources.length > 0 && (
              <div className="px-6 py-3 border-t border-neutral-200 bg-white flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500">
                <span className="font-semibold text-neutral-800">Live Google Search Sources:</span>
                {cluster.groundingSources.slice(0, 6).map((src, i) => (
                  <a
                    key={i}
                    href={src.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-orange-600 hover:underline max-w-[220px] truncate"
                  >
                    <span className="truncate">{src.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      <ConfirmModal
        open={confirmSheets}
        title="Export Keyword Plan to Google Sheets?"
        description="RankPress will create a new Google Spreadsheet in your Google account containing your discovered keyword clusters and click hooks. (You can also use Download CSV for instant offline export.)"
        details={[
          `Clusters included: ${filteredClusters.length}`,
          `Total long-tail keywords: ${filteredClusters.reduce((a, c) => a + c.keywords.length, 0)}`,
          `Target brand: ${site?.brandName || 'RankPress Website'}`,
        ]}
        confirmLabel="Create Google Sheet"
        busy={exportingSheets}
        onConfirm={handleConfirmSheetsExport}
        onCancel={() => setConfirmSheets(false)}
      />
    </div>
  );
};
