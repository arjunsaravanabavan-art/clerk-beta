import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Flame,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { BlogPost, SiteProfile, StudioSeedTopic } from '../types';
import { StoredPostMedia } from '../lib/mediaStore';
import { apiFetch } from '../lib/apiClient';
import { BlogStudioView } from './BlogStudioView';

interface DailyPlanPick {
  slot?: number;
  publishTimeIst?: string;
  title: string;
  primaryKeyword: string;
  secondaryKeywords?: string[];
  sourceSignal?: string;
  trafficPotential?: string;
  estimatedDailyReach?: string;
  reason?: string;
  estimatedSeoScore?: number;
}

interface DailyTrafficEngineViewProps {
  site: SiteProfile | null;
  editingPost: BlogPost | null;
  seedTopic: StudioSeedTopic | null;
  mediaMap: Record<string, StoredPostMedia>;
  onClearSeed: () => void;
  onSavePost: (
    data: Omit<BlogPost, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<string>;
  onExportGoogleDoc: (post: BlogPost) => Promise<string>;
  onMediaUpdated: (postId: string, media: Partial<StoredPostMedia>) => void;
  onOpenInHub: (postId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const DEFAULT_IST_SLOTS = [
  '08:00 IST',
  '09:30 IST',
  '11:00 IST',
  '12:30 IST',
  '14:00 IST',
  '15:30 IST',
  '17:00 IST',
  '18:30 IST',
  '20:00 IST',
  '21:30 IST',
];

const PIPELINE_SEO_SKILLS: Array<{ id: string; label: string }> = [
  { id: 'unslop-seo', label: 'Unslop SEO' },
  { id: 'proof-kb', label: 'Proof KB' },
  { id: 'internal-linking', label: 'Internal Linking' },
  { id: 'seo-title-optimization', label: 'Title CTR' },
  { id: 'vs-and-alternatives', label: 'VS & Comparisons' },
];

export const DailyTrafficEngineView: React.FC<DailyTrafficEngineViewProps> = ({
  site,
  editingPost,
  seedTopic,
  mediaMap,
  onClearSeed,
  onSavePost,
  onExportGoogleDoc,
  onMediaUpdated,
  onOpenInHub,
  onNotify,
}) => {
  const [dailyPlan, setDailyPlan] = useState<DailyPlanPick[]>([]);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [existingBlogCount, setExistingBlogCount] = useState<number>(0);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [planCollapsed, setPlanCollapsed] = useState(Boolean(editingPost));
  const [activeStudioSeed, setActiveStudioSeed] = useState<StudioSeedTopic | null>(seedTopic);
  const [manualTopic, setManualTopic] = useState('');
  const [activeSeoSkills, setActiveSeoSkills] = useState<string[]>(
    PIPELINE_SEO_SKILLS.map((s) => s.id)
  );

  const togglePipelineSkill = (skillId: string) => {
    setActiveSeoSkills((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  };

  const effectiveDomain = site?.domain || 'https://www.dreamclerk.com';
  const effectiveBrand = site?.brandName || 'Dreamclerk';

  useEffect(() => {
    if (seedTopic) {
      setActiveStudioSeed(seedTopic);
      setPlanCollapsed(true);
    }
  }, [seedTopic]);

  useEffect(() => {
    if (editingPost) {
      setPlanCollapsed(true);
    }
  }, [editingPost]);

  const loadDaily10Plan = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = `dreamclerk_daily10_plan_v1_${effectiveDomain}`;
      if (!forceRefresh) {
        try {
          const cached = sessionStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed?.picks) && parsed.picks.length > 0) {
              setDailyPlan(parsed.picks);
              setExistingBlogCount(Number(parsed.existingBlogCount || 0));
              setGeneratedAt(String(parsed.generatedAt || ''));
              return;
            }
          }
        } catch {
          // ignore
        }
      }

      setLoadingPlan(true);
      try {
        const res = await apiFetch('/api/seo/smart-picks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            domain: effectiveDomain,
            brandName: effectiveBrand,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Failed to build 10-post daily traffic plan.');
        const picks: DailyPlanPick[] = Array.isArray(data?.picks) ? data.picks.slice(0, 10) : [];
        setDailyPlan(picks);
        setExistingBlogCount(Number(data?.existingBlogCount || 0));
        setGeneratedAt(String(data?.generatedAt || new Date().toISOString()));
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(data));
        } catch {
          // ignore
        }
        if (forceRefresh) {
          onNotify(
            'success',
            `Refreshed Automated 10-Post Daily Traffic Plan`,
            'Blended live Viral News, Google Trends & Claude-SEO GEO opportunities.'
          );
        }
      } catch (err) {
        onNotify(
          'error',
          'Daily Traffic Plan load failed',
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setLoadingPlan(false);
      }
    },
    [effectiveDomain, effectiveBrand, onNotify]
  );

  useEffect(() => {
    void loadDaily10Plan(false);
  }, [loadDaily10Plan]);

  const handleLaunchSlot = (pick: DailyPlanPick) => {
    setActiveStudioSeed({
      topic: pick.title,
      primaryKeyword: pick.primaryKeyword || pick.title,
      secondaryKeywords: pick.secondaryKeywords || [],
      autoRun: true,
    });
    setPlanCollapsed(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleManualLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTopic.trim()) return;
    setActiveStudioSeed({
      topic: manualTopic.trim(),
      primaryKeyword: manualTopic.trim(),
      autoRun: true,
    });
    setManualTopic('');
    setPlanCollapsed(true);
  };

  return (
    <div className="space-y-6">
      {/* Unified Automated 10-Post Daily Traffic Plan */}
      <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
        <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5" />
              <span>Unified High-Traffic Blog Engine · Viral News + Trends + Claude-SEO GEO</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#f4f1ea] mt-0.5">
              Automated 10-Post Daily Traffic Plan ({dailyPlan.length || 10} Slots / Day)
            </h1>
            <p className="text-xs text-[#a8a49c] mt-0.5">
              Zero manual entry required. Auto-deduplicated against{' '}
              <span className="font-mono text-[#f4f1ea]">{existingBlogCount}</span> live{' '}
              <span className="font-mono">dreamclerk.com</span> posts · every click writes, scores
              100/100 SEO, previews in Dreamclerk UI, and publishes live to Supabase + IndexNow.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dailyPlan[0] && (
              <button
                type="button"
                onClick={() => handleLaunchSlot(dailyPlan[0])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                Auto-Publish #1 Top Traffic Post
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadDaily10Plan(true)}
              disabled={loadingPlan}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#f4f1ea] bg-[#171717] hover:bg-[#242424] border border-neutral-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#fc5d15] ${loadingPlan ? 'animate-spin' : ''}`} />
              {loadingPlan ? 'Scanning Signals...' : 'Regenerate 10-Post Plan'}
            </button>
            <button
              type="button"
              onClick={() => setPlanCollapsed((prev) => !prev)}
              className="px-3 py-2 text-xs font-semibold text-[#a8a49c] hover:text-[#f4f1ea] border border-neutral-800 rounded-lg whitespace-nowrap"
            >
              {planCollapsed ? 'Show 10-Post Queue' : 'Collapse Queue'}
            </button>
          </div>
        </div>

        {/* Optional Custom Topic Override Bar */}
        <div className="px-6 py-3 bg-[#f4f1ea]/80 border-b border-[#0a0a0a]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-neutral-700 flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5 text-[#b8430d] shrink-0" />
            <span>
              <strong>Optional manual topic:</strong> Leave empty to run any ranked slot below, or
              enter a custom keyword to auto-write at 100/100 SEO.
            </span>
          </div>
          <form onSubmit={handleManualLaunch} className="flex items-center gap-2 sm:min-w-[360px]">
            <input
              type="text"
              value={manualTopic}
              onChange={(e) => setManualTopic(e.target.value)}
              placeholder="Optional custom keyword or headline..."
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
            />
            <button
              type="submit"
              disabled={!manualTopic.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Run Custom
            </button>
          </form>
        </div>

        {/* Active Illyism/seo-skills Pipeline Feature Strip */}
        <div className="px-6 py-2.5 bg-white border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-neutral-700 font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#fc5d15] shrink-0" />
            <span>Illyism/seo-skills Active in Pipeline:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {PIPELINE_SEO_SKILLS.map((skill) => {
              const enabled = activeSeoSkills.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => togglePipelineSkill(skill.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border transition-colors ${
                    enabled
                      ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
                      : 'bg-[#f4f1ea] text-neutral-500 border-[#0a0a0a]/15 hover:text-[#0a0a0a]'
                  }`}
                >
                  {enabled ? '✓ ' : '+ '}
                  {skill.label}
                </button>
              );
            })}
          </div>
        </div>

        {!planCollapsed && (
          <div>
            {loadingPlan && dailyPlan.length === 0 ? (
              <div className="p-10 flex items-center justify-center gap-2.5 text-xs text-neutral-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                <span>
                  Running live Viral News, Google Autocomplete &amp; Claude-SEO gap analysis for
                  today&apos;s 10 highest-reach Dreamclerk posts...
                </span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#0a0a0a]/10 bg-[#ece8de]/70 text-neutral-700 font-semibold">
                      <th className="py-2.5 px-4 w-16">Slot</th>
                      <th className="py-2.5 px-3 w-24">IST Time</th>
                      <th className="py-2.5 px-3">High-Traffic Post &amp; Target Keyword</th>
                      <th className="py-2.5 px-3 w-36">Traffic Signal</th>
                      <th className="py-2.5 px-3 w-36">Est. Reach</th>
                      <th className="py-2.5 px-4 text-right w-40">1-Click Publish</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0a0a0a]/10">
                    {dailyPlan.map((pick, idx) => (
                      <tr key={idx} className="hover:bg-[#f4f1ea]/50 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#0a0a0a]">
                          #{String(pick.slot || idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-neutral-600 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#b8430d]" />
                            {pick.publishTimeIst || DEFAULT_IST_SLOTS[idx] || 'Today'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[#0a0a0a] leading-snug">{pick.title}</div>
                          <div className="text-[11px] font-mono text-[#b8430d] mt-0.5">
                            KW: {pick.primaryKeyword}
                          </div>
                          {pick.reason && (
                            <div className="text-[11px] text-neutral-600 mt-0.5 line-clamp-1">
                              {pick.reason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-semibold text-[#0a0a0a]">
                            {pick.sourceSignal || 'Trending Search'}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {pick.trafficPotential || 'High Volume'} · 100/100 SEO
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                          {pick.estimatedDailyReach || 'High Discover + SERP'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleLaunchSlot(pick)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            Write 100/100
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {generatedAt && (
              <div className="px-6 py-2.5 bg-[#f4f1ea]/50 border-t border-[#0a0a0a]/10 text-[11px] font-mono text-neutral-500 flex items-center justify-between">
                <span>
                  Behind-the-scenes engines active: Viral News RSS · Google Autocomplete ·
                  Claude-SEO GEO/E-E-A-T · Live Supabase Deduplicator
                </span>
                <span>Updated {new Date(generatedAt).toLocaleTimeString()}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Embedded 100/100 AI Blog Studio + Live Dreamclerk Preview */}
      <BlogStudioView
        site={site}
        editingPost={editingPost}
        seedTopic={activeStudioSeed}
        mediaMap={mediaMap}
        activeSeoSkills={activeSeoSkills}
        onClearSeed={() => {
          setActiveStudioSeed(null);
          onClearSeed();
        }}
        onSavePost={onSavePost}
        onExportGoogleDoc={onExportGoogleDoc}
        onMediaUpdated={onMediaUpdated}
        onOpenInHub={onOpenInHub}
        onNotify={onNotify}
      />
    </div>
  );
};
