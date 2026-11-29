import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Flame,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Zap,
} from 'lucide-react';
import { SiteProfile, StudioSeedTopic } from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

interface ViralNewsStory {
  headline: string;
  source: string;
  url: string;
  publishedAt: string;
  ageLabel?: string;
  category: string;
  trafficVelocity: string;
  suggestedBlogTitle: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  trafficAngle: string;
  targetCtaRoute: string;
  estimatedSeoScore: number;
}

interface ViralNewsViewProps {
  site: SiteProfile | null;
  onSendToStudio: (seed: StudioSeedTopic) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const NEWS_CATEGORIES = [
  { id: 'all', label: 'All Viral Feeds' },
  { id: 'hiring', label: 'Tech Hiring & Campus' },
  { id: 'internships', label: 'Online Internships' },
  { id: 'ai-skills', label: 'AI & Coding Interviews' },
  { id: 'startups', label: 'Startups & Proof-of-Work' },
];

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export const ViralNewsView: React.FC<ViralNewsViewProps> = ({
  site,
  onSendToStudio,
  onNotify,
}) => {
  const [category, setCategory] = useState('all');
  const [customTopic, setCustomTopic] = useState('');
  const [stories, setStories] = useState<ViralNewsStory[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const effectiveDomain = site?.domain || 'https://www.dreamclerk.com';
  const effectiveBrand = site?.brandName || 'Dreamclerk';

  const loadNews = useCallback(
    async (cat: string, topicQuery: string, forceRefresh = false) => {
      const cacheKey = `rankpress_viral_news_v2_${cat}_${topicQuery.trim().toLowerCase()}`;
      if (!forceRefresh) {
        try {
          const cached = sessionStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            const cachedTs = parsed?.fetchedAt ? Date.parse(String(parsed.fetchedAt)) : 0;
            const isFreshCache = Number.isFinite(cachedTs) && Date.now() - cachedTs < 15 * 60 * 1000;
            if (isFreshCache && Array.isArray(parsed?.stories) && parsed.stories.length > 0) {
              setStories(parsed.stories);
              setFetchedAt(String(parsed.fetchedAt || ''));
              return;
            }
          }
        } catch {
          // ignore
        }
      }

      setLoading(true);
      try {
        const res = await apiFetch('/api/seo/viral-news', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: cat,
            topic: topicQuery.trim(),
            domain: effectiveDomain,
            brandName: effectiveBrand,
          }),
        });
        const parsed = await parseJsonSafe<{
          stories?: ViralNewsStory[];
          fetchedAt?: string;
          error?: string;
        }>(res);
        if (!res.ok || !parsed.data) {
          throw new Error(parsed.data?.error || parsed.rawSnippet || 'Failed to pull live breaking news.');
        }
        const data = parsed.data;
        const nextStories = Array.isArray(data.stories) ? (data.stories as ViralNewsStory[]) : [];
        setStories(nextStories);
        setFetchedAt(String(data.fetchedAt || new Date().toISOString()));
        try {
          sessionStorage.setItem(
            cacheKey,
            JSON.stringify({ stories: nextStories, fetchedAt: data.fetchedAt || new Date().toISOString() })
          );
        } catch {
          // ignore
        }
        if (forceRefresh) {
          onNotify(
            'success',
            `Pulled ${nextStories.length} live viral news blueprints`,
            `Matched to ${effectiveBrand} traffic-pulling keywords.`
          );
        }
      } catch (err) {
        onNotify(
          'error',
          'Viral News pull failed',
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setLoading(false);
      }
    },
    [effectiveBrand, effectiveDomain, onNotify]
  );

  useEffect(() => {
    void loadNews(category, '', false);
  }, [category, loadNews]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadNews(category, customTopic, true);
  };

  return (
    <div className="space-y-6">
      {/* Matte-Black Breaking News Traffic Engine Header */}
      <section className="rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#1c1c1c] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold flex items-center gap-2">
              <Flame className="w-3.5 h-3.5" />
              <span>Live Breaking News · Last 7–14 Days Only (Newest First)</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#f4f1ea] mt-1 tracking-tight">
              Turn Present Breaking News Into 100/100 Traffic-Pulling Posts
            </h1>
            <p className="text-sm text-[#a8a49c] mt-1.5 leading-relaxed">
              Continuously scans fresh Google News RSS from the last 7–14 days (filtering out old
              articles and past-year topics) across India tech hiring, placements, online
              internships, AI skills, and startups — converting current spikes into posts for{' '}
              <span className="font-mono text-[#f4f1ea]">dreamclerk.com</span>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadNews(category, customTopic, true)}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            {loading ? 'Scanning Live News...' : 'Refresh Live News'}
          </button>
        </div>

        {/* Category Filter + Custom Breaking Topic Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#1c1c1c]">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#141414] border border-[#242424] rounded-lg">
            {NEWS_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCustomTopic('');
                  setCategory(c.id);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  category === c.id && !customTopic
                    ? 'bg-[#fc5d15] text-[#0a0a0a]'
                    : 'text-[#a8a49c] hover:text-[#f4f1ea]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-80">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#73706a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Search any breaking topic (e.g. TCS hiring)..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#141414] text-[#f4f1ea] placeholder:text-[#73706a] border border-[#2a2a2a] rounded-lg focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !customTopic.trim()}
              className="px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Scan
            </button>
          </form>
        </div>
      </section>

      {/* Live Stories Grid */}
      {loading && stories.length === 0 ? (
        <section className="rounded-xl border border-[#0a0a0a]/12 bg-white p-14 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#fc5d15] mx-auto" />
          <div className="text-sm font-bold text-[#0a0a0a]">
            Pulling live breaking internet news for Dreamclerk...
          </div>
          <p className="text-xs text-neutral-500">
            Fetching Google News RSS &amp; synthesizing 100/100 traffic-pulling article blueprints.
          </p>
        </section>
      ) : stories.length === 0 ? (
        <section className="rounded-xl border border-[#0a0a0a]/12 bg-white p-12 text-center space-y-3">
          <Newspaper className="w-6 h-6 text-neutral-400 mx-auto" />
          <div className="text-sm font-bold text-[#0a0a0a]">No breaking news stories loaded</div>
          <p className="text-xs text-neutral-500">
            Click Refresh Live News or search a broader keyword like &quot;TCS hiring&quot; or
            &quot;AI internships India&quot;.
          </p>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
            <span className="font-mono tabular-nums">
              {stories.length} live breaking news traffic blueprints ready
            </span>
            {fetchedAt && (
              <span className="font-mono text-[11px] text-neutral-500">
                Updated {new Date(fetchedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {stories.map((story, idx) => (
              <article
                key={`${story.url}_${idx}`}
                className="border border-[#0a0a0a]/12 rounded-xl bg-white p-5 flex flex-col justify-between gap-4 hover:border-[#fc5d15] transition-colors"
              >
                <div className="space-y-3">
                  {/* Unboxed clean metadata strip — zero pill badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <div className="flex flex-wrap items-center gap-2 text-neutral-600">
                      <span className="font-bold text-[#b8430d] uppercase">
                        {story.trafficVelocity || 'Trending Now'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#0a0a0a]">{story.source}</span>
                      {story.publishedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-neutral-500">
                            {new Date(story.publishedAt).toLocaleDateString()}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-bold text-emerald-700 shrink-0">
                      {story.estimatedSeoScore || 100}/100 Ready
                    </span>
                  </div>

                  {/* Original Famous News Headline */}
                  <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                      Breaking Internet Story · {story.category}
                    </div>
                    <div className="mt-1 flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0a0a0a] leading-snug">
                        {story.headline}
                      </p>
                      {isSafeHttpUrl(story.url) && (
                        <a
                          href={story.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 text-neutral-500 hover:text-[#fc5d15] shrink-0"
                          title="Read original news source"
                          aria-label="Read original news source"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Ready-to-Publish 100/100 Dreamclerk Blog Title */}
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                      100/100 Dreamclerk Traffic-Pulling Headline
                    </div>
                    <h2 className="text-base font-bold text-[#0a0a0a] mt-1 leading-snug">
                      {story.suggestedBlogTitle}
                    </h2>
                    <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                      {story.trafficAngle}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-neutral-600">
                    <span>
                      KW: <strong className="text-[#0a0a0a]">{story.primaryKeyword}</strong>
                    </span>
                    <span>
                      CTA Route:{' '}
                      <strong className="text-[#b8430d]">
                        {story.targetCtaRoute || '/internship-tracks'}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-neutral-500 truncate">
                    {Array.isArray(story.secondaryKeywords) && story.secondaryKeywords.length > 0
                      ? story.secondaryKeywords.slice(0, 3).join(' · ')
                      : 'Google Discover & Search ready'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSendToStudio({
                        topic: story.suggestedBlogTitle,
                        primaryKeyword: story.primaryKeyword,
                        secondaryKeywords: story.secondaryKeywords,
                        trendingAngle: `Breaking news angle (${story.source}): ${story.headline}. ${story.trafficAngle}`,
                        autoRun: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Auto-Write 100/100 News Post
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
