import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Clock,
  Loader2,
  RefreshCw,
  ScrollText,
  Send,
  Settings2,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { GscDashboardData, WorkspaceView } from '../types';
import { ClerkMessageData, ClerkRichMessage } from './ClerkRichMessage';
import { ToggleSwitch } from './ToggleSwitch';

interface ClerkSnapshot {
  checkedAt: string;
  sitemapStatus: number;
  sitemapStatusLabel: string;
  totalSitemapUrls: number;
  totalBlogUrlsInSitemap: number;
  deadUrlsFound: Array<{ url: string; status: number; label: string }>;
  indexNowKeyVerified: boolean;
  gscConnected: boolean;
  gscSitemapLastSubmitted: string | null;
  gscSitemapLastDownloaded: string | null;
  recentSupabaseBlogs: Array<{ slug: string; title: string; published_at?: string }>;
  recentEvents: Array<{
    id: string;
    at: string;
    action: string;
    summary: string;
    ok: boolean;
    detail?: string;
  }>;
}

interface AutomationPipelineSummary {
  id: string;
  humanName: string;
  label: string;
  description: string;
  enabled: boolean;
  intervalHours: number;
  dailyLimit: number | null;
  dailyCount: number;
  dailyDateIst: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: string;
  lastSummary: string;
}

interface ClerkAutomationSnapshot {
  masterEnabled: boolean;
  faqFocusTopic: string;
  linkedInAutoPost: boolean;
  linkedInConnected: boolean;
  runningPipelines: string[];
  pipelines: AutomationPipelineSummary[];
}

interface ClerkWorkspaceViewProps {
  gscConnected: boolean;
  selectedGscSite: string;
  gscData: GscDashboardData | null;
  postsCount: number;
  indexingItemsCount: number;
  onConnectGsc: () => Promise<void>;
  onNavigate: (view: WorkspaceView) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const CLERK_CHAT_STORAGE_KEY = 'dreamclerk_clerk_chat_history_v1';

const QUICK_COMMANDS: Array<{ label: string; prompt: string; action?: string }> = [
  {
    label: 'Pause Blogs 3 Days',
    prompt: 'Pause the Auto SEO Blog Publisher for 3 days, and keep Internal Link Booster and Sitemap & 404 Patrol running.',
  },
  {
    label: 'Set 1 Blog / Day',
    prompt: 'Change Auto SEO Blog Publisher daily limit to 1 blog per day and run interval to 12 hours.',
  },
  {
    label: 'Run Full Patrol',
    action: 'run_full_autopilot_cycle',
    prompt: 'Run a full sitemap patrol, 404 check, internal link boost, and indexing sync right now.',
  },
  {
    label: 'Submit Sitemap',
    action: 'submit_gsc_sitemap',
    prompt: 'Submit my sitemap to Google Search Console and IndexNow right now.',
  },
  {
    label: 'Fix 404 Blockers',
    action: 'fix_crawl_blockers',
    prompt: 'Check for any broken 404 crawl blockers in my sitemap and remove them.',
  },
  {
    label: 'Status Briefing',
    prompt: 'Give me a concise status briefing on Dreamclerk SEO health and what ran recently.',
  },
];

function formatNextRun(iso: string | null): string {
  if (!iso) return 'Not scheduled';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Not scheduled';
  const d = new Date(ms);
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ClerkWorkspaceView: React.FC<ClerkWorkspaceViewProps> = ({
  gscConnected,
  selectedGscSite,
  gscData,
  postsCount,
  indexingItemsCount,
  onConnectGsc,
  onNavigate,
  onNotify,
}) => {
  const [messages, setMessages] = useState<ClerkMessageData[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(CLERK_CHAT_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<ClerkSnapshot | null>(null);
  const [automation, setAutomation] = useState<ClerkAutomationSnapshot | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [savingPipelineId, setSavingPipelineId] = useState<string | null>(null);
  const [editingPipelineId, setEditingPipelineId] = useState<string | null>(null);
  const [editInterval, setEditInterval] = useState<number>(5);
  const [editDailyLimit, setEditDailyLimit] = useState<number>(3);
  const [faqTopicDraft, setFaqTopicDraft] = useState('');
  const [savingFaqTopic, setSavingFaqTopic] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CLERK_CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-250)));
    } catch {
      // ignore storage errors
    }
  }, [messages]);

  const loadState = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch('/api/clerk/briefing');
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        briefing?: string;
        snapshot?: ClerkSnapshot;
        automation?: ClerkAutomationSnapshot;
        history?: ClerkMessageData[];
      }>(res);
      if (res.ok && parsed.data) {
        if (parsed.data.snapshot) setSnapshot(parsed.data.snapshot);
        if (parsed.data.automation) {
          setAutomation(parsed.data.automation);
          setFaqTopicDraft(parsed.data.automation.faqFocusTopic || '');
        }
        const serverHistory = Array.isArray(parsed.data.history) ? parsed.data.history : [];
        if (serverHistory.length > 0) {
          setMessages(serverHistory);
        } else if (parsed.data.briefing) {
          setMessages((prev) =>
            prev.length > 0
              ? prev
              : [
                  {
                    id: `clerk_init_${Date.now()}`,
                    role: 'assistant',
                    text: parsed.data!.briefing!,
                    at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    createdAt: new Date().toISOString(),
                  },
                ]
          );
        }
      }
    } catch {
      // ignore transient errors
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string, actionOverride?: string) => {
    const cleanText = (textOverride ?? input).trim();
    if (!cleanText && !actionOverride) return;
    if (sending) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const tempUserId = `user_${Date.now()}`;
    const userMsg: ClerkMessageData = {
      id: tempUserId,
      role: 'user',
      text: cleanText || 'Run status check',
      at: nowTime,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg].slice(-14).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const res = await apiFetch('/api/clerk/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleanText,
          action: actionOverride || '',
          history: nextHistory,
          dashboardContext: {
            activeView: 'clerk',
            gscConnected,
            selectedGscSite: selectedGscSite || 'sc-domain:dreamclerk.com',
            gscTotalClicks28d: gscData?.totals?.clicks ?? null,
            gscTotalImpressions28d: gscData?.totals?.impressions ?? null,
            postsInStudio: postsCount,
            trackedIndexingUrls: indexingItemsCount,
          },
        }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        reply?: string;
        executedAction?: ClerkMessageData['actionCard'];
        snapshot?: ClerkSnapshot;
        automation?: ClerkAutomationSnapshot;
        userMessage?: ClerkMessageData;
        assistantMessage?: ClerkMessageData;
        error?: string;
      }>(res);

      if (!res.ok || !parsed.data?.reply) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Clerk could not respond right now.');
      }

      if (parsed.data.snapshot) setSnapshot(parsed.data.snapshot);
      if (parsed.data.automation) {
        setAutomation(parsed.data.automation);
        setFaqTopicDraft(parsed.data.automation.faqFocusTopic || '');
      }

      const savedUser = parsed.data.userMessage;
      const savedAssistant: ClerkMessageData = parsed.data.assistantMessage || {
        id: `clerk_${Date.now()}`,
        role: 'assistant',
        text: parsed.data.reply,
        at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        createdAt: new Date().toISOString(),
        actionCard: parsed.data.executedAction || null,
      };

      setMessages((prev) => {
        const synced = savedUser
          ? prev.map((m) => (m.id === tempUserId ? savedUser : m))
          : prev;
        return [...synced, savedAssistant];
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `clerk_err_${Date.now()}`,
          role: 'assistant',
          text: `Unable to complete that request: ${msg}`,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          createdAt: new Date().toISOString(),
        },
      ]);
      onNotify('error', 'Clerk request failed', msg);
    } finally {
      setSending(false);
    }
  };

  const handleClearHistory = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    try {
      await apiFetch('/api/clerk/history/clear', { method: 'POST' });
      setMessages([]);
      onNotify('info', 'Clerk conversation history cleared');
      void loadState(false);
    } catch (err) {
      onNotify('error', 'Could not clear history', err instanceof Error ? err.message : String(err));
    }
  };

  const patchAutomation = async (
    payload: Record<string, unknown>,
    busyKey: string,
    successTitle: string
  ) => {
    setSavingPipelineId(busyKey);
    try {
      const res = await apiFetch('/api/automation/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update automation setting.');
      await loadState(true);
      onNotify('success', successTitle);
    } catch (err) {
      onNotify('error', 'Automation update failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPipelineId(null);
    }
  };

  const handleSaveFaqTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqTopicDraft.trim()) return;
    setSavingFaqTopic(true);
    try {
      const res = await apiFetch('/api/automation/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faqFocusTopic: faqTopicDraft.trim() }),
      });
      if (!res.ok) throw new Error('Could not save FAQ focus topic.');
      await loadState(true);
      onNotify('success', 'FAQ focus topic updated');
    } catch (err) {
      onNotify('error', 'Update failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingFaqTopic(false);
    }
  };

  const enabledCount = automation?.pipelines.filter((p) => p.enabled).length ?? 0;
  const totalPipelines = automation?.pipelines.length ?? 7;

  return (
    <div className="space-y-6">
      {/* Top Executive Header Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-neutral-950 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-neutral-950 text-orange-500 inline-flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </span>
            <span>Clerk — SEO Operations Director</span>
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-600 font-mono tabular-nums">
            <span>
              {snapshot ? `${snapshot.totalSitemapUrls} Sitemap URLs` : 'Loading live site status...'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={snapshot && snapshot.deadUrlsFound.length > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {snapshot
                ? snapshot.deadUrlsFound.length > 0
                  ? `${snapshot.deadUrlsFound.length} Broken Links`
                  : '0 Broken Links'
                : 'Checking links'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {automation
                ? automation.masterEnabled
                  ? `Autopilot Active (${enabledCount}/${totalPipelines})`
                  : 'Autopilot Paused'
                : 'Syncing schedules'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {automation && (
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-white border border-neutral-300">
              <span className="text-xs font-semibold text-neutral-800 whitespace-nowrap">
                Automation
              </span>
              <ToggleSwitch
                checked={automation.masterEnabled}
                busy={savingPipelineId === 'master'}
                label="Toggle Master 24/7 Automation"
                size="sm"
                tone="emerald"
                onChange={(next) =>
                  void patchAutomation(
                    { masterEnabled: next },
                    'master',
                    next ? 'Master 24/7 Autopilot enabled' : 'Master 24/7 Autopilot paused'
                  )
                }
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => void loadState(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <ScrollText className="w-3.5 h-3.5" />
            Activity Logs
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                confirmClear
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmClear ? 'Confirm Clear' : 'Clear Chat'}
            </button>
          )}
        </div>
      </div>

      {/* Main 12-Column Split: Left Command Desk + Right Live Automation Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Executive Command & Conversation Feed */}
        <section className="xl:col-span-8 flex flex-col border border-neutral-200 rounded-xl bg-white overflow-hidden min-h-[640px] max-h-[calc(100vh-11rem)]">
          {/* Quick Command Bar */}
          <div className="px-5 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center gap-2 overflow-x-auto">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd.label}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(cmd.prompt, cmd.action)}
                className="px-3 py-1.5 rounded-md bg-white hover:bg-neutral-950 hover:text-white border border-neutral-300 text-xs font-medium text-neutral-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {cmd.label}
              </button>
            ))}
          </div>

          {/* Editorial Conversation Stream */}
          <div className="flex-1 overflow-y-auto px-6 py-5 divide-y divide-neutral-100">
            {loading && messages.length === 0 ? (
              <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-neutral-500">
                <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                <span>Checking live Dreamclerk sitemap and automation schedules...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center max-w-md mx-auto space-y-2">
                <p className="text-sm font-semibold text-neutral-900">
                  Clerk has full access to your SEO automation and site settings.
                </p>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Tell Clerk to pause or resume any pipeline, change daily blog limits, adjust run intervals, clean up 404s, or schedule exact-time runs.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <article key={msg.id} className="py-5 first:pt-1 last:pb-2">
                  {msg.role === 'user' ? (
                    <div className="flex justify-end">
                      <div className="max-w-[82%] space-y-1.5">
                        <div className="bg-neutral-950 text-neutral-50 rounded-xl px-4 py-3 text-sm leading-relaxed">
                          {msg.text}
                        </div>
                        <div className="text-right text-[11px] font-mono tabular-nums text-neutral-400">
                          You · {msg.at}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-[92%] space-y-2">
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        <span className="font-semibold text-neutral-950">Clerk</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{msg.at}</span>
                      </div>
                      <ClerkRichMessage
                        text={msg.text}
                        actionCard={msg.actionCard}
                        onConnectGsc={onConnectGsc}
                      />
                    </div>
                  )}
                </article>
              ))
            )}

            {sending && (
              <div className="py-5 flex items-center gap-2.5 text-sm text-neutral-600">
                <Loader2 className="w-4 h-4 animate-spin text-orange-600 shrink-0" />
                <span>Clerk is reviewing your request and syncing live settings...</span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Spacious Command Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-4 bg-neutral-50 border-t border-neutral-200 flex items-end gap-3"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder='Tell Clerk what to change or run — e.g. "Pause blogs for 3 days, keep internal links on, and set daily blog cap to 1"'
              disabled={sending}
              className="flex-1 resize-none bg-white border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm text-neutral-950 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 leading-relaxed"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 h-[42px] rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </section>

        {/* Right 4 Cols: Live Full-Access Automation Settings Panel */}
        <aside className="xl:col-span-4 border border-neutral-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-neutral-950">Automation Switches</h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Toggle manually or ask Clerk in chat.
              </p>
            </div>
            {automation && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-600">
                  {automation.masterEnabled ? 'All On' : 'Paused'}
                </span>
                <ToggleSwitch
                  checked={automation.masterEnabled}
                  busy={savingPipelineId === 'master'}
                  label="Master 24/7 Autopilot"
                  tone="emerald"
                  onChange={(next) =>
                    void patchAutomation(
                      { masterEnabled: next },
                      'master',
                      next ? 'Master 24/7 Autopilot enabled' : 'Master 24/7 Autopilot paused'
                    )
                  }
                />
              </div>
            )}
          </div>

          {/* Pipeline Control List (Hairline-divided, zero nested cards) */}
          <div className="divide-y divide-neutral-200">
            {!automation ? (
              <div className="px-5 py-8 text-xs text-neutral-500 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                Loading automation schedules...
              </div>
            ) : (
              automation.pipelines.map((p) => {
                const isEditing = editingPipelineId === p.id;
                const isBusy = savingPipelineId === p.id;
                const isPausedAhead =
                  p.enabled &&
                  p.nextRunAt &&
                  Date.parse(p.nextRunAt) - Date.now() > Math.max(24, p.intervalHours) * 3600_000;

                return (
                  <div key={p.id} className="px-5 py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-950 truncate">
                          {p.humanName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-neutral-500">
                          <span
                            className={
                              !automation.masterEnabled || !p.enabled
                                ? 'text-neutral-500 font-semibold'
                                : isPausedAhead
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700 font-semibold'
                            }
                          >
                            {!automation.masterEnabled
                              ? 'Master Paused'
                              : !p.enabled
                                ? 'Disabled'
                                : isPausedAhead
                                  ? 'Quiet Pause'
                                  : 'Active'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Every {p.intervalHours}h</span>
                          {p.dailyLimit ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {p.dailyCount}/{p.dailyLimit} today
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (isEditing) {
                              setEditingPipelineId(null);
                            } else {
                              setEditingPipelineId(p.id);
                              setEditInterval(p.intervalHours);
                              setEditDailyLimit(p.dailyLimit || 3);
                            }
                          }}
                          title="Edit interval or daily cap"
                          className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 transition-colors"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                        </button>
                        <ToggleSwitch
                          checked={p.enabled}
                          busy={isBusy}
                          size="sm"
                          label={`Toggle ${p.humanName}`}
                          onChange={(next) =>
                            void patchAutomation(
                              { pipelines: { [p.id]: { enabled: next } } },
                              p.id,
                              `${p.humanName} ${next ? 'enabled' : 'paused'}`
                            )
                          }
                        />
                      </div>
                    </div>

                    {p.enabled && p.nextRunAt && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-neutral-400" />
                          Next: {formatNextRun(p.nextRunAt)}
                        </span>
                        {p.id === 'dailyAutoBlog' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void patchAutomation(
                                { pipelines: { dailyAutoBlog: { pauseForDays: 3 } } },
                                p.id,
                                'Auto SEO Blog Publisher paused for 3 days'
                              )
                            }
                            className="text-orange-700 hover:text-orange-900 font-sans font-semibold underline underline-offset-2"
                          >
                            Pause 3d
                          </button>
                        )}
                      </div>
                    )}

                    {isEditing && (
                      <div className="pt-2 border-t border-neutral-100 flex flex-wrap items-end gap-2">
                        <label className="text-[11px] text-neutral-600">
                          <span className="block mb-1">Hours</span>
                          <input
                            type="number"
                            min={1}
                            max={168}
                            value={editInterval}
                            onChange={(e) => setEditInterval(Number(e.target.value) || 1)}
                            className="w-16 px-2 py-1 text-xs font-mono border border-neutral-300 rounded-md"
                          />
                        </label>
                        {p.dailyLimit !== null && (
                          <label className="text-[11px] text-neutral-600">
                            <span className="block mb-1">Max / Day</span>
                            <input
                              type="number"
                              min={1}
                              max={24}
                              value={editDailyLimit}
                              onChange={(e) => setEditDailyLimit(Number(e.target.value) || 1)}
                              className="w-16 px-2 py-1 text-xs font-mono border border-neutral-300 rounded-md"
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            await patchAutomation(
                              {
                                pipelines: {
                                  [p.id]: {
                                    intervalHours: editInterval,
                                    ...(p.dailyLimit !== null ? { dailyLimit: editDailyLimit } : {}),
                                  },
                                },
                              },
                              p.id,
                              `Updated ${p.humanName} schedule`
                            );
                            setEditingPipelineId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                        >
                          <Check className="w-3 h-3" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPipelineId(null)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-neutral-300 text-neutral-600 text-xs hover:bg-neutral-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* LinkedIn Auto-Post Switch */}
          {automation && (
            <div className="px-5 py-3.5 border-t border-neutral-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-neutral-950">
                  LinkedIn Auto-Post on Blog Publish
                </div>
                <div className="text-[11px] font-mono text-neutral-500 mt-0.5">
                  {automation.linkedInConnected
                    ? automation.linkedInAutoPost
                      ? 'Active · Auto-shares new blogs'
                      : 'Paused · Manual LinkedIn only'
                    : 'Connect LinkedIn in LinkedIn Growth tab'}
                </div>
              </div>
              <ToggleSwitch
                checked={automation.linkedInAutoPost}
                busy={savingPipelineId === 'linkedInAutoPost'}
                size="sm"
                label="Toggle LinkedIn Auto-Post on Blog Publish"
                onChange={(next) =>
                  void patchAutomation(
                    { linkedInAutoPost: next },
                    'linkedInAutoPost',
                    `LinkedIn Auto-Post ${next ? 'enabled' : 'disabled'}`
                  )
                }
              />
            </div>
          )}

          {/* Editable FAQ Focus Topic */}
          {automation && (
            <form
              onSubmit={(e) => void handleSaveFaqTopic(e)}
              className="px-5 py-4 bg-neutral-50 border-t border-neutral-200 space-y-2"
            >
              <label className="block text-xs font-semibold text-neutral-800">
                FAQ &amp; Auto-Blog Focus Topic
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={faqTopicDraft}
                  onChange={(e) => setFaqTopicDraft(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded-md focus:outline-none focus:border-neutral-950"
                />
                <button
                  type="submit"
                  disabled={savingFaqTopic}
                  className="px-3 py-1.5 rounded-md bg-neutral-950 text-white text-xs font-semibold hover:bg-neutral-800 whitespace-nowrap disabled:opacity-50"
                >
                  {savingFaqTopic ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
};
