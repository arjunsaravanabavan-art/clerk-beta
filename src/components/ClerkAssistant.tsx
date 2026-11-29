import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Maximize2,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { GscDashboardData, WorkspaceView } from '../types';
import { ClerkRichMessage } from './ClerkRichMessage';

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

interface ClerkMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  createdAt?: string;
  actionCard?: {
    type: string;
    ok: boolean;
    summary: string;
    needsGscConnect?: boolean;
    details?: string[];
  } | null;
}

interface ClerkAssistantProps {
  activeView: WorkspaceView;
  gscConnected: boolean;
  selectedGscSite: string;
  gscData: GscDashboardData | null;
  postsCount: number;
  indexingItemsCount: number;
  onConnectGsc: () => Promise<void>;
  onOpenLogs: () => void;
  onOpenClerkTab?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const CLERK_CHAT_STORAGE_KEY = 'dreamclerk_clerk_chat_history_v1';

function readCachedClerkMessages(): ClerkMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CLERK_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClerkMessage[]).slice(-250) : [];
  } catch {
    return [];
  }
}

function writeCachedClerkMessages(msgs: ClerkMessage[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLERK_CHAT_STORAGE_KEY, JSON.stringify(msgs.slice(-250)));
  } catch {
    // ignore storage quota errors
  }
}

const QUICK_PROMPTS = [
  { label: 'What Ran While Away?', prompt: 'Give me a simple status update on Dreamclerk and what ran in the background while I was away.' },
  { label: 'Run Full Autopilot', action: 'run_full_autopilot_cycle', prompt: 'Run a full Clerk autopilot patrol now: check sitemap, remove any 404s, boost internal links, and submit indexing.' },
  { label: 'Submit Sitemap', action: 'submit_gsc_sitemap', prompt: 'Submit my sitemap to Google Search Console and IndexNow right now.' },
  { label: 'Fix 404 Blockers', action: 'fix_crawl_blockers', prompt: 'Check for any broken 404 crawl blockers in my sitemap and remove them.' },
  { label: 'Boost Internal Links', action: 'boost_internal_links', prompt: 'Boost internal links across my under-linked live blog posts.' },
  { label: 'Publish Fresh Blog', action: 'publish_fresh_blog', prompt: 'Write and publish a fresh SEO blog post live to Dreamclerk and submit it to the sitemap.' },
];

export const ClerkAssistant: React.FC<ClerkAssistantProps> = ({
  activeView,
  gscConnected,
  selectedGscSite,
  gscData,
  postsCount,
  indexingItemsCount,
  onConnectGsc,
  onOpenLogs,
  onOpenClerkTab,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ClerkMessage[]>(() => readCachedClerkMessages());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [snapshot, setSnapshot] = useState<ClerkSnapshot | null>(null);
  const [hasUnreadUpdate, setHasUnreadUpdate] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    writeCachedClerkMessages(messages);
  }, [messages]);

  const loadBriefing = useCallback(async (silent = false) => {
    if (!silent) setLoadingBriefing(true);
    try {
      const res = await apiFetch('/api/clerk/briefing');
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        briefing?: string;
        snapshot?: ClerkSnapshot;
        history?: ClerkMessage[];
        error?: string;
      }>(res);
      if (res.ok && parsed.data?.snapshot) {
        setSnapshot(parsed.data.snapshot);
        const serverHistory = Array.isArray(parsed.data.history) ? parsed.data.history : [];
        if (serverHistory.length > 0) {
          setMessages(serverHistory);
        } else if (parsed.data.briefing) {
          setMessages((prev) => {
            if (prev.length > 0) return prev;
            return [
              {
                id: `clerk_init_${Date.now()}`,
                role: 'assistant',
                text: parsed.data!.briefing!,
                at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                createdAt: new Date().toISOString(),
              },
            ];
          });
        }
      }
    } catch {
      // ignore transient startup polling error
    } finally {
      if (!silent) setLoadingBriefing(false);
    }
  }, []);

  useEffect(() => {
    void loadBriefing(true);
  }, [loadBriefing]);

  useEffect(() => {
    if (open) {
      setHasUnreadUpdate(false);
      setConfirmClear(false);
      void loadBriefing(messages.length > 0);
    }
  }, [open, loadBriefing]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, open]);

  const handleClearHistory = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    try {
      await apiFetch('/api/clerk/history/clear', { method: 'POST' });
      setMessages([]);
      writeCachedClerkMessages([]);
      onNotify('info', 'Clerk conversation history cleared');
      void loadBriefing(false);
    } catch (err) {
      onNotify('error', 'Could not clear history', err instanceof Error ? err.message : String(err));
    }
  };

  const sendMessage = async (textOverride?: string, actionOverride?: string) => {
    const cleanText = (textOverride ?? input).trim();
    if (!cleanText && !actionOverride) return;
    if (sending) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const tempUserId = `user_${Date.now()}`;
    const userMsg: ClerkMessage = {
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
            activeView,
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
        executedAction?: ClerkMessage['actionCard'];
        snapshot?: ClerkSnapshot;
        userMessage?: ClerkMessage;
        assistantMessage?: ClerkMessage;
        error?: string;
      }>(res);

      if (!res.ok || !parsed.data?.reply) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Clerk could not respond right now.');
      }

      if (parsed.data.snapshot) {
        setSnapshot(parsed.data.snapshot);
      }

      const savedUser = parsed.data.userMessage;
      const savedAssistant: ClerkMessage = parsed.data.assistantMessage || {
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
          text: `Sorry, I ran into an issue while checking that: ${msg}`,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          createdAt: new Date().toISOString(),
        },
      ]);
      onNotify('error', 'Clerk Assistant Error', msg);
    } finally {
      setSending(false);
    }
  };

  if (activeView === 'clerk') {
    return null;
  }

  return (
    <>
      {/* Floating Clerk Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 pl-3.5 pr-4 py-2.5 rounded-full bg-[#0a0a0a] text-[#f4f1ea] border border-[#0a0a0a] shadow-xl hover:bg-neutral-900 transition-all group"
          aria-label="Chat with Clerk AI SEO Assistant"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#fc5d15] text-[#0a0a0a]">
            <Bot className="w-4 h-4" />
          </span>
          <div className="text-left leading-tight">
            <div className="text-xs font-bold tracking-tight flex items-center gap-1.5">
              <span>Ask Clerk</span>
              {hasUnreadUpdate && (
                <span className="text-[10px] font-mono text-[#fc5d15] font-semibold">
                  · Live
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#c7c3ba] font-mono tabular-nums">
              {snapshot
                ? `${snapshot.totalSitemapUrls} URLs · ${snapshot.deadUrlsFound.length} dead`
                : 'SEO Operations Director'}
            </div>
          </div>
          <MessageSquare className="w-3.5 h-3.5 text-[#c7c3ba] group-hover:text-white ml-0.5" />
        </button>
      )}

      {/* Clerk Slide-Over Chat Drawer */}
      {open && (
        <aside className="fixed bottom-4 right-4 z-50 w-[min(450px,calc(100vw-2rem))] h-[min(650px,calc(100vh-2rem))] flex flex-col rounded-xl border border-neutral-300 bg-white text-neutral-950 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-[#0a0a0a] text-[#f4f1ea] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#fc5d15] text-[#0a0a0a] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <span>Clerk</span>
                  <span className="text-[11px] font-normal text-[#b9b5ac]">
                    · Full Access
                  </span>
                </div>
                <p className="text-[11px] text-[#b9b5ac] truncate">
                  SEO director &amp; live automation control
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {onOpenClerkTab && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenClerkTab();
                    setOpen(false);
                  }}
                  title="Open full Clerk Agent workspace tab"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#f4f1ea] bg-white/10 hover:bg-[#fc5d15] hover:text-[#0a0a0a] transition-colors whitespace-nowrap"
                >
                  <Maximize2 className="w-3 h-3" />
                  Full Tab
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onOpenLogs();
                  setOpen(false);
                }}
                title="Open Activity Logs & Exact-Time Scheduler"
                className="px-2 py-1 rounded-md text-[11px] font-semibold text-[#c7c3ba] hover:text-white hover:bg-white/10 transition-colors"
              >
                Logs
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  title={confirmClear ? 'Click again to clear saved conversation history' : 'Clear saved conversation history'}
                  className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    confirmClear
                      ? 'bg-red-600 text-white'
                      : 'text-[#c7c3ba] hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmClear ? 'Confirm' : ''}
                </button>
              )}
              <button
                type="button"
                onClick={() => void sendMessage('Give me a concise live status briefing right now.')}
                disabled={sending || loadingBriefing}
                title="Refresh live status update"
                className="p-1.5 rounded-md text-[#c7c3ba] hover:text-white hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingBriefing ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close Clerk"
                className="p-1.5 rounded-md text-[#c7c3ba] hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Telemetry Strip */}
          {snapshot && (
            <div className="px-4 py-2 bg-white border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-neutral-700">
                Sitemap: <strong className="text-[#0a0a0a]">{snapshot.totalSitemapUrls}</strong> URLs
              </span>
              <span className={snapshot.deadUrlsFound.length > 0 ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
                {snapshot.deadUrlsFound.length > 0
                  ? `${snapshot.deadUrlsFound.length} Page Missing (404)`
                  : '0 Broken Links'}
              </span>
              <span className="text-neutral-600">
                {messages.length} saved
              </span>
            </div>
          )}

          {/* Quick Actions Bar */}
          <div className="px-3.5 py-2 bg-neutral-50 border-b border-neutral-200 flex items-center gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(q.prompt, q.action)}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-neutral-950 hover:text-white border border-neutral-300 text-[11px] font-medium text-neutral-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 divide-y divide-neutral-100 bg-white">
            {loadingBriefing && messages.length === 0 && (
              <div className="flex items-center gap-2 text-xs text-neutral-600 py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                Clerk is checking live dreamclerk.com status...
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="py-3.5 first:pt-1 last:pb-1">
                {msg.role === 'user' ? (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] rounded-xl px-3.5 py-2 text-xs leading-relaxed bg-neutral-950 text-neutral-50">
                      {msg.text}
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-neutral-400 mt-1">
                      You · {msg.at}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                      <span className="font-semibold text-neutral-950">Clerk</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{msg.at}</span>
                    </div>
                    <ClerkRichMessage
                      text={msg.text}
                      actionCard={msg.actionCard}
                      compact
                      onConnectGsc={onConnectGsc}
                    />
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="py-3.5 flex items-center gap-2 text-xs text-neutral-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                Clerk is updating live settings and site status...
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Recent Automatic Indexing Activity (collapsed mini-ticker) */}
          {snapshot && snapshot.recentEvents.length > 0 && (
            <div className="px-4 py-1.5 bg-[#ebe7dd]/70 border-t border-[#0a0a0a]/10 text-[10px] font-mono text-neutral-700 truncate">
              Latest auto-sync: {snapshot.recentEvents[0].summary}
            </div>
          )}

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-white border-t border-[#0a0a0a]/15 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Clerk or set a timer (e.g. 'Schedule blog in 30 min')"
              disabled={sending}
              className="flex-1 bg-[#f4f1ea] border border-[#0a0a0a]/15 rounded-xl px-3 py-2 text-xs text-[#0a0a0a] placeholder:text-neutral-500 focus:outline-none focus:border-[#0a0a0a]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#fc5d15] hover:bg-[#e9510f] text-[#0a0a0a] font-bold disabled:opacity-40 transition-colors shrink-0"
              aria-label="Send message to Clerk"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
