import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { SiteProfile, StudioSeedTopic } from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

interface JobNewsPlanViewProps {
  site: SiteProfile | null;
  onSendToEngine: (seed: StudioSeedTopic) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

interface JobPlanNewsStory {
  id: string;
  title: string;
  referenceUrl: string;
  sourceName: string;
  publishedAt: string;
  category: string;
  jobPlanRole: string;
  jobPlanPath: string;
  jobPlanSummary: string;
  jobPlanSteps: string[];
  internalLinks: Array<{ anchor: string; href: string }>;
}

interface JobNewsFeedResponse {
  query: string;
  fetchedAt: string;
  stories: JobPlanNewsStory[];
  error?: string;
}

interface PublishJobPlanResult {
  success?: boolean;
  liveUrl?: string;
  slug?: string;
  title?: string;
  storyCount?: number;
  indexNowDiagnostic?: string;
  message?: string;
  error?: string;
}

const CURRENT_YEAR = new Date().getFullYear();

const PRESET_TOPICS = [
  {
    label: 'Fresher & Off-Campus Hiring',
    query: `India fresher hiring off campus internships tech jobs ${CURRENT_YEAR}`,
  },
  {
    label: 'IT & Software Recruitment',
    query: `India IT software developer fresher hiring TCS Infosys startups ${CURRENT_YEAR}`,
  },
  {
    label: 'AI, ML & Data Internships',
    query: `India AI machine learning data science internships fresher jobs ${CURRENT_YEAR}`,
  },
  {
    label: `Campus Placements ${CURRENT_YEAR}`,
    query: `India engineering college campus placements hiring trends ${CURRENT_YEAR}`,
  },
];

export const JobNewsPlanView: React.FC<JobNewsPlanViewProps> = ({
  onSendToEngine,
  onNotify,
}) => {
  const [query, setQuery] = useState(PRESET_TOPICS[0].query);
  const [loading, setLoading] = useState(false);
  const [stories, setStories] = useState<JobPlanNewsStory[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<PublishJobPlanResult | null>(null);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const startAbortable = (label: string): AbortSignal => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunningLabel(label);
    return ctrl.signal;
  };

  const clearRunning = () => {
    abortRef.current = null;
    setRunningLabel(null);
  };

  const handleStopNow = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLoading(false);
    setPublishingId(null);
    setRunningLabel(null);
    onNotify('info', 'Stopped running news task');
  };

  const loadJobNews = useCallback(
    async (customQuery?: string) => {
      const q = (customQuery ?? query).trim() || PRESET_TOPICS[0].query;
      if (customQuery !== undefined) setQuery(q);
      setLoading(true);
      const signal = startAbortable('Fetching live India job & hiring news...');
      try {
        const res = await apiFetch(`/api/news/job-plan?q=${encodeURIComponent(q)}`, {
          signal,
        });
        const parsed = await parseJsonSafe<JobNewsFeedResponse>(res);
        if (!res.ok || !parsed.data) {
          throw new Error(parsed.data?.error || parsed.rawSnippet || 'Failed to load job news.');
        }
        const items = Array.isArray(parsed.data.stories) ? parsed.data.stories : [];
        setStories(items);
        setFetchedAt(parsed.data.fetchedAt || new Date().toISOString());
        setSelectedIds(new Set(items.slice(0, 6).map((s) => s.id)));
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        onNotify(
          'error',
          'Could not fetch live job news',
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setLoading(false);
        clearRunning();
      }
    },
    [onNotify, query]
  );

  useEffect(() => {
    void loadJobNews(PRESET_TOPICS[0].query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePublishStories = async (mode: 'single' | 'digest', singleStory?: JobPlanNewsStory) => {
    const targetStories =
      mode === 'single' && singleStory
        ? [singleStory]
        : stories.filter((s) => selectedIds.has(s.id));

    if (targetStories.length === 0) {
      onNotify('info', 'Select at least one news story first');
      return;
    }

    const busyKey = mode === 'single' && singleStory ? singleStory.id : 'digest';
    setPublishingId(busyKey);
    setPublishResult(null);
    const signal = startAbortable(
      mode === 'single'
        ? 'Publishing news story + Dreamclerk Job Plan...'
        : `Publishing ${targetStories.length}-story Job News & Plan Digest...`
    );

    try {
      const res = await apiFetch('/api/news/publish-job-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          stories: targetStories,
        }),
        signal,
      });
      const parsed = await parseJsonSafe<PublishJobPlanResult>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Publishing failed.');
      }
      setPublishResult(parsed.data);
      onNotify(
        'success',
        mode === 'single' ? 'Published Job Plan Article Live!' : 'Published Job News Digest Live!',
        parsed.data.liveUrl || parsed.data.message
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setPublishResult({ error: msg });
      onNotify('error', 'Job News publish failed', msg);
    } finally {
      setPublishingId(null);
      clearRunning();
    }
  };

  return (
    <div className="space-y-6">
      {/* Global Running Task Bar with Instant Stop Button */}
      {runningLabel && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#fc5d15]">
          <div className="flex items-center gap-2.5 text-xs font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15] shrink-0" />
            <span>{runningLabel}</span>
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

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0a0a0a]/12 pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold flex items-center gap-1.5">
            <Newspaper className="w-3.5 h-3.5" />
            <span>Live India Hiring News · Reference Links + Dreamclerk Job Plans</span>
          </div>
          <h1 className="text-xl font-bold text-[#0a0a0a] mt-0.5">
            Job News &amp; Actionable Career Plan Publisher
          </h1>
          <p className="text-xs text-neutral-600 mt-1 max-w-2xl leading-relaxed">
            Pull real-time Indian fresher hiring, off-campus placement, and internship news with
            verified external reference links—paired automatically with an 8-week{' '}
            <strong className="text-[#0a0a0a]">Dreamclerk Job Plan</strong> and internal links to{' '}
            <code className="font-mono">/internship-tracks</code>, <code className="font-mono">/how</code>,{' '}
            <code className="font-mono">/verify</code>, and <code className="font-mono">/faq</code> to capture
            trending search traffic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePublishStories('digest')}
            disabled={publishingId !== null || selectedIds.size === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {publishingId === 'digest' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            Publish Digest ({selectedIds.size} Selected)
          </button>
          {publishingId !== null && (
            <button
              type="button"
              onClick={handleStopNow}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}
        </div>
      </div>

      {/* Topic Filter & Search Bar */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_TOPICS.map((preset) => {
            const active = query.trim().toLowerCase() === preset.query.toLowerCase();
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => void loadJobNews(preset.query)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
                    : 'bg-[#f4f1ea]/70 text-[#0a0a0a] border-[#0a0a0a]/15 hover:border-[#fc5d15]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadJobNews(query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search live India job/hiring/internship news..."
              className="w-full pl-9 pr-3.5 py-2 text-xs bg-[#f4f1ea]/60 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-[#f4f1ea] bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Fetching...' : 'Fetch Live News'}
          </button>
          {loading && (
            <button
              type="button"
              onClick={handleStopNow}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}
        </form>

        {fetchedAt && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500">
            <span>
              Loaded {stories.length} live hiring stories · Updated{' '}
              {new Date(fetchedAt).toLocaleTimeString()}
            </span>
            <span>All published posts include clickable external references + Dreamclerk internal links</span>
          </div>
        )}
      </section>

      {/* Publish Confirmation Banner */}
      {publishResult && (
        <div
          className={`p-4 rounded-xl border text-xs space-y-1.5 ${
            publishResult.error
              ? 'bg-red-50 border-red-300 text-red-950'
              : 'bg-emerald-50 border-emerald-300 text-emerald-950'
          }`}
        >
          <div className="font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{publishResult.error || publishResult.message}</span>
          </div>
          {publishResult.liveUrl && (
            <div className="flex flex-wrap items-center gap-4 pt-0.5">
              <a
                href={publishResult.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono font-bold underline"
              >
                Open Live on dreamclerk.com
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {publishResult.indexNowDiagnostic && (
                <span className="font-mono text-[11px] opacity-80">
                  IndexNow: {publishResult.indexNowDiagnostic}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stories Grid */}
      {loading && stories.length === 0 ? (
        <div className="border border-[#0a0a0a]/12 rounded-xl bg-white p-12 text-center text-xs text-neutral-600 flex flex-col items-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#fc5d15]" />
          <span>Pulling live Indian fresher &amp; internship hiring news...</span>
        </div>
      ) : stories.length === 0 ? (
        <div className="border border-[#0a0a0a]/12 rounded-xl bg-white p-10 text-center text-xs text-neutral-600">
          No news stories matched this query. Try another preset topic above.
        </div>
      ) : (
        <div className="space-y-4">
          {stories.map((story) => {
            const selected = selectedIds.has(story.id);
            const busyThis = publishingId === story.id;
            return (
              <article
                key={story.id}
                className={`border rounded-xl bg-white overflow-hidden transition-colors ${
                  selected ? 'border-[#0a0a0a]' : 'border-[#0a0a0a]/15'
                }`}
              >
                <div className="p-5 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleSelect(story.id)}
                        aria-label="Select story for daily digest"
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-[#fc5d15] border-[#fc5d15] text-[#0a0a0a]'
                            : 'bg-white border-[#0a0a0a]/25 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="font-bold text-[#b8430d] uppercase">{story.category}</span>
                          <span className="text-neutral-400">·</span>
                          <span className="text-neutral-700 font-semibold">{story.sourceName}</span>
                          <span className="text-neutral-400">·</span>
                          <span className="text-neutral-500">{story.publishedAt}</span>
                        </div>
                        <h2 className="text-base font-bold text-[#0a0a0a] mt-1 leading-snug">
                          {story.title}
                        </h2>
                        <a
                          href={story.referenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 mt-1.5 text-xs font-mono font-semibold text-[#b8430d] hover:underline break-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          Reference Source Link ({story.sourceName})
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePublishStories('single', story)}
                        disabled={publishingId !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors disabled:opacity-50"
                      >
                        {busyThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        {busyThis ? 'Publishing...' : 'Publish Story + Job Plan'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendToEngine({
                            topic: `${story.title} — 8-Week Dreamclerk Job Plan`,
                            primaryKeyword: `${story.jobPlanRole.toLowerCase()} india freshers 2026`,
                            autoRun: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#fc5d15]" />
                        Full AI Article
                      </button>
                    </div>
                  </div>

                  {/* Dreamclerk Job Plan Breakdown */}
                  <div className="p-4 rounded-lg bg-[#f4f1ea]/75 border border-[#0a0a0a]/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[#0a0a0a] flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5 text-[#fc5d15]" />
                        <span>Dreamclerk Job Plan: {story.jobPlanRole}</span>
                      </div>
                      <a
                        href={`https://www.dreamclerk.com${story.jobPlanPath}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-mono font-semibold text-[#b8430d] hover:underline inline-flex items-center gap-1"
                      >
                        dreamclerk.com{story.jobPlanPath}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="text-xs text-neutral-700 leading-relaxed">{story.jobPlanSummary}</p>
                    <ol className="list-decimal list-inside space-y-1 text-xs text-neutral-800">
                      {story.jobPlanSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-neutral-600">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0a0a0a]">
                        <Link2 className="w-3 h-3 text-[#fc5d15]" />
                        Internal Links Included:
                      </span>
                      {story.internalLinks.map((l) => (
                        <span key={l.href} className="text-[#b8430d]">
                          {l.href}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
