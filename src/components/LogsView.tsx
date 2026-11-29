import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Power,
  RefreshCw,
  ScrollText,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

type LogCategory =
  | 'all'
  | 'clerk'
  | 'sitemap'
  | 'indexing'
  | 'blog'
  | 'faq'
  | 'crawl-fix'
  | 'automation';

interface LogEventRow {
  id: string;
  at: string;
  action: string;
  category: Exclude<LogCategory, 'all'>;
  actor: 'Clerk Agent' | '24/7 Autopilot' | 'Dashboard';
  summary: string;
  ok: boolean;
  detail?: string;
}

interface SavedChatRow {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  createdAt?: string;
  model?: string;
  actionCard?: {
    type: string;
    ok: boolean;
    summary: string;
  } | null;
}

interface ScheduledOneOffTimerRow {
  id: string;
  label: string;
  action: string;
  note?: string;
  runAt: string;
  createdAt: string;
  createdBy: 'Dashboard' | 'Clerk Agent';
  status: 'scheduled' | 'running' | 'completed' | 'failed' | 'cancelled';
  executedAt?: string;
  resultSummary?: string;
}

interface TimerActionOption {
  id: string;
  label: string;
}

interface PipelineConfigRow {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
  intervalHours: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: 'idle' | 'success' | 'error';
  lastSummary: string;
}

interface LogsApiPayload {
  ok: boolean;
  serverNow: string;
  masterEnabled: boolean;
  gscServiceAccountActive: boolean;
  runningPipelines: string[];
  pipelines: PipelineConfigRow[];
  events: LogEventRow[];
  chatHistory?: SavedChatRow[];
  timers?: ScheduledOneOffTimerRow[];
  availableTimerActions?: TimerActionOption[];
  storage?: {
    logsCount: number;
    chatCount: number;
    timersCount?: number;
    logsPersisted: boolean;
    chatPersisted: boolean;
  };
}

const DEFAULT_TIMER_ACTIONS: TimerActionOption[] = [
  { id: 'clerkAutopilotPatrol', label: 'Clerk Full Patrol (Sitemap + 404 Cleanup + Indexing)' },
  { id: 'submit_gsc_sitemap', label: 'Submit Sitemap to Google Search Console & IndexNow' },
  { id: 'fix_crawl_blockers', label: 'Check & Auto-Remove Dead 404 Blockers' },
  { id: 'dailyAutoBlog', label: 'Write & Publish Fresh SEO Blog Post (3/day · 5h)' },
  { id: 'dailyLinkedInPost', label: 'Publish Daily LinkedIn Post + High-Res Poster (1/day)' },
  { id: 'faqRedditEngine', label: 'Publish 10 FAQs + Internal Links to /faq & Hub' },
  { id: 'internalLinkBooster', label: 'Boost Internal Links on Live Blogs' },
  { id: 'jobNewsDigest', label: 'Publish India Hiring Job News Digest' },
  { id: 'sitemapAndUnpublishedSync', label: 'Publish Unpublished Drafts & Sync Sitemap' },
  { id: 'ping_indexnow', label: 'Ping IndexNow for Live Pages' },
];

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface LogsViewProps {
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const LOGS_CACHE_STORAGE_KEY = 'dreamclerk_activity_logs_cache_v1';

function readCachedLogsPayload(): LogsApiPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOGS_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LogsApiPayload;
    return parsed && Array.isArray(parsed.events) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedLogsPayload(payload: LogsApiPayload) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOGS_CACHE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

const CATEGORY_TABS: Array<{ id: LogCategory; label: string }> = [
  { id: 'all', label: 'All Activity' },
  { id: 'clerk', label: 'Clerk Agent' },
  { id: 'automation', label: '24/7 Autopilot' },
  { id: 'sitemap', label: 'Sitemap & GSC' },
  { id: 'indexing', label: 'Indexing' },
  { id: 'blog', label: 'Blogs' },
  { id: 'faq', label: 'FAQs' },
  { id: 'crawl-fix', label: 'Crawl Fixes' },
];

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Not yet';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const diff = ms - Date.now();
  const absMin = Math.round(Math.abs(diff) / 60_000);
  if (absMin < 1) return diff >= 0 ? 'In <1 min' : 'Just now';
  if (absMin < 60) return diff >= 0 ? `In ${absMin}m` : `${absMin}m ago`;
  const hrs = Math.round(absMin / 60);
  if (hrs < 48) return diff >= 0 ? `In ${hrs}h` : `${hrs}h ago`;
  return new Date(ms).toLocaleString();
}

export const LogsView: React.FC<LogsViewProps> = ({ onNotify }) => {
  const [data, setData] = useState<LogsApiPayload | null>(() => readCachedLogsPayload());
  const [loading, setLoading] = useState(() => readCachedLogsPayload() === null);
  const [activeFeed, setActiveFeed] = useState<'activity' | 'chats'>('activity');
  const [category, setCategory] = useState<LogCategory>('all');
  const [search, setSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [savingMaster, setSavingMaster] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  // Custom Exact-Time One-Off Timer Scheduler state
  const [timerAction, setTimerAction] = useState<string>('clerkAutopilotPatrol');
  const [timerDateTime, setTimerDateTime] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 30 * 60_000))
  );
  const [timerLabel, setTimerLabel] = useState<string>('');
  const [timerNote, setTimerNote] = useState<string>('');
  const [creatingTimer, setCreatingTimer] = useState(false);
  const [runningTimerId, setRunningTimerId] = useState<string | null>(null);

  const loadLogs = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch('/api/logs');
      const parsed = await parseJsonSafe<LogsApiPayload & { error?: string }>(res);
      if (res.ok && parsed.data) {
        setData(parsed.data);
        writeCachedLogsPayload(parsed.data);
      }
    } catch {
      // ignore transient network error during poll
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs(false);
  }, [loadLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = window.setInterval(() => {
      void loadLogs(true);
    }, 15_000);
    return () => window.clearInterval(t);
  }, [autoRefresh, loadLogs]);

  const toggleMasterAutopilot = async () => {
    if (!data) return;
    setSavingMaster(true);
    try {
      const next = !data.masterEnabled;
      const res = await apiFetch('/api/automation/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ masterEnabled: next }),
      });
      if (!res.ok) throw new Error('Could not update 24/7 Autopilot switch.');
      onNotify(
        'success',
        next ? '24/7 Background Autopilot Enabled' : '24/7 Background Autopilot Paused',
        next
          ? 'Clerk and your scheduled pipelines will run automatically even when you close the dashboard.'
          : 'Background scheduled runs are paused until you turn them back on.'
      );
      await loadLogs(true);
    } catch (err) {
      onNotify('error', 'Autopilot Update Failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingMaster(false);
    }
  };

  const togglePipeline = async (pipeline: PipelineConfigRow) => {
    try {
      const res = await apiFetch('/api/automation/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pipelines: {
            [pipeline.id]: {
              enabled: !pipeline.enabled,
              intervalHours: pipeline.intervalHours,
            },
          },
        }),
      });
      if (!res.ok) throw new Error('Could not update pipeline setting.');
      onNotify(
        'info',
        `${pipeline.label} ${!pipeline.enabled ? 'Enabled' : 'Paused'}`
      );
      await loadLogs(true);
    } catch (err) {
      onNotify('error', 'Pipeline Update Failed', err instanceof Error ? err.message : String(err));
    }
  };

  const runPipelineNow = async (pipelineId: string, label: string) => {
    setRunningId(pipelineId);
    try {
      const res = await apiFetch('/api/automation/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipelineId }),
      });
      const parsed = await parseJsonSafe<{
        runs?: Array<{ status: string; summary: string }>;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Run failed.');
      }
      const first = parsed.data?.runs?.[0];
      onNotify(
        first?.status === 'error' ? 'error' : 'success',
        `${label} finished`,
        first?.summary || 'Action completed and recorded in Activity Logs.'
      );
      await loadLogs(true);
    } catch (err) {
      onNotify('error', `${label} failed`, err instanceof Error ? err.message : String(err));
    } finally {
      setRunningId(null);
    }
  };

  const handleClearLogs = async () => {
    if (!confirmClearLogs) {
      setConfirmClearLogs(true);
      return;
    }
    setConfirmClearLogs(false);
    try {
      const res = await apiFetch('/api/logs/clear', { method: 'POST' });
      if (res.ok) {
        onNotify('info', 'Activity logs cleared');
        await loadLogs(true);
      }
    } catch {
      // ignore
    }
  };

  const handleCreateTimer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timerDateTime) {
      onNotify('error', 'Missing Date & Time', 'Pick an exact date and time for your one-off timer.');
      return;
    }
    const parsedMs = new Date(timerDateTime).getTime();
    if (!Number.isFinite(parsedMs) || parsedMs < Date.now() - 30_000) {
      onNotify('error', 'Choose a Future Time', 'Please pick an exact date and time in the future.');
      return;
    }
    setCreatingTimer(true);
    try {
      const res = await apiFetch('/api/timers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: timerAction,
          runAt: new Date(parsedMs).toISOString(),
          label: timerLabel.trim(),
          note: timerNote.trim(),
        }),
      });
      const parsed = await parseJsonSafe<{ ok?: boolean; timer?: ScheduledOneOffTimerRow; error?: string }>(res);
      if (!res.ok || !parsed.data?.ok) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Could not schedule timer.');
      }
      onNotify(
        'success',
        'Exact-Time One-Off Timer Set',
        `"${parsed.data.timer?.label}" will run automatically at ${new Date(parsedMs).toLocaleString()} even if you close the dashboard.`
      );
      setTimerLabel('');
      setTimerNote('');
      await loadLogs(true);
    } catch (err) {
      onNotify('error', 'Timer Schedule Failed', err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingTimer(false);
    }
  };

  const applyQuickOffset = (minutesFromNow: number) => {
    setTimerDateTime(toLocalDateTimeInputValue(new Date(Date.now() + minutesFromNow * 60_000)));
  };

  const applyTomorrowNineAm = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    setTimerDateTime(toLocalDateTimeInputValue(d));
  };

  const handleRunTimerNow = async (timer: ScheduledOneOffTimerRow) => {
    setRunningTimerId(timer.id);
    try {
      const res = await apiFetch(`/api/timers/${encodeURIComponent(timer.id)}/run`, {
        method: 'POST',
      });
      const parsed = await parseJsonSafe<{ ok?: boolean; timer?: ScheduledOneOffTimerRow; error?: string }>(res);
      if (!res.ok) throw new Error(parsed.data?.error || 'Could not execute timer.');
      onNotify(
        parsed.data?.timer?.status === 'failed' ? 'error' : 'success',
        `Timer "${timer.label}" ran`,
        parsed.data?.timer?.resultSummary || 'Saved to Activity Logs and Clerk chat history.'
      );
      await loadLogs(true);
    } catch (err) {
      onNotify('error', 'Timer Run Failed', err instanceof Error ? err.message : String(err));
    } finally {
      setRunningTimerId(null);
    }
  };

  const handleDeleteTimer = async (timer: ScheduledOneOffTimerRow) => {
    try {
      const res = await apiFetch(`/api/timers/${encodeURIComponent(timer.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        onNotify('info', `Removed timer "${timer.label}"`);
        await loadLogs(true);
      }
    } catch {
      // ignore
    }
  };

  const handleExportBackup = () => {
    if (!data) return;
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      activityLogs: data.events || [],
      clerkChatHistory: data.chatHistory || [],
      oneOffTimers: data.timers || [],
      pipelines: data.pipelines || [],
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dreamclerk-logs-and-clerk-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Backup exported', 'Downloaded Activity Logs, Timers & Clerk conversation history.');
  };

  const events = data?.events || [];
  const chatHistory = data?.chatHistory || [];
  const timers = data?.timers || [];
  const timerActions = data?.availableTimerActions?.length
    ? data.availableTimerActions
    : DEFAULT_TIMER_ACTIONS;
  const pipelines = data?.pipelines || [];
  const activePipelinesCount = pipelines.filter((p) => p.enabled).length;
  const activeTimersCount = timers.filter((t) => t.status === 'scheduled' || t.status === 'running').length;
  const succeededCount = events.filter((e) => e.ok).length;
  const issueCount = events.filter((e) => !e.ok).length;

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      if (category !== 'all' && e.category !== category) return false;
      if (
        q &&
        !e.summary.toLowerCase().includes(q) &&
        !(e.detail || '').toLowerCase().includes(q) &&
        !e.actor.toLowerCase().includes(q) &&
        !e.action.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [events, category, search]);

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const reversed = [...chatHistory].reverse();
    if (!q) return reversed;
    return reversed.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.actionCard?.summary || '').toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [chatHistory, search]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#b8430d] font-bold">
            <ScrollText className="w-3.5 h-3.5" />
            <span>Live Activity &amp; 24/7 Clerk Autopilot Logs</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0a0a0a] mt-1">
            Activity Logs &amp; Autonomous Operations
          </h1>
          <p className="text-sm text-neutral-600 mt-1 max-w-2xl">
            Every blog publish, FAQ edit, sitemap submission, 404 cleanup, and background Clerk patrol is recorded here in plain English — even when you are away from the dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runPipelineNow('clerkAutopilotPatrol', 'Clerk Full Patrol')}
            disabled={runningId !== null}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-[#fc5d15] hover:bg-[#e9510f] text-[#0a0a0a] transition-colors disabled:opacity-60"
          >
            {runningId === 'clerkAutopilotPatrol' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bot className="w-3.5 h-3.5" />
            )}
            Run Clerk Patrol Now
          </button>
          <button
            type="button"
            onClick={() => void toggleMasterAutopilot()}
            disabled={savingMaster || !data}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border transition-colors ${
              data?.masterEnabled
                ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a] hover:bg-neutral-800'
                : 'bg-white text-neutral-700 border-[#0a0a0a]/20 hover:border-[#0a0a0a]'
            }`}
          >
            <Power className={`w-3.5 h-3.5 ${data?.masterEnabled ? 'text-emerald-400' : 'text-neutral-400'}`} />
            {data?.masterEnabled ? '24/7 Autopilot: ON' : '24/7 Autopilot: PAUSED'}
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a] text-[#0a0a0a] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => void loadLogs(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a] text-[#0a0a0a]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#0a0a0a]/15 rounded-xl p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-500">Stored Logs &amp; Chats</div>
          <div className="text-2xl font-extrabold text-[#0a0a0a] mt-1">
            {events.length} <span className="text-sm font-semibold text-neutral-500">/ {chatHistory.length} msgs</span>
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">Saved to server disk &amp; browser</div>
        </div>
        <div className="bg-white border border-[#0a0a0a]/15 rounded-xl p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-500">Completed OK</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{succeededCount}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {issueCount > 0 ? `${issueCount} need attention` : '200 (Working / Accepted)'}
          </div>
        </div>
        <div className="bg-white border border-[#0a0a0a]/15 rounded-xl p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-500">One-Off Timers</div>
          <div className="text-2xl font-extrabold text-[#b8430d] mt-1">{activeTimersCount}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {timers.length} total scheduled / executed
          </div>
        </div>
        <div className="bg-white border border-[#0a0a0a]/15 rounded-xl p-4">
          <div className="text-[11px] font-mono uppercase text-neutral-500">24/7 Background Jobs</div>
          <div className="text-2xl font-extrabold text-[#0a0a0a] mt-1">
            {data?.masterEnabled ? `${activePipelinesCount}/${pipelines.length}` : 'Paused'}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {data?.gscServiceAccountActive
              ? 'Permanent GSC Service Account Active'
              : 'Runs even when browser is closed'}
          </div>
        </div>
      </div>

      {/* Custom Exact-Time One-Off Timer Scheduler */}
      <section className="bg-white border border-[#0a0a0a]/15 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#0a0a0a]/10 bg-[#f4f1ea]/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-[#0a0a0a] flex items-center gap-2">
              <AlarmClock className="w-4 h-4 text-[#fc5d15]" />
              <span>Custom Exact-Time One-Off Timer Scheduler</span>
            </h2>
            <p className="text-xs text-neutral-600 mt-0.5">
              Pick an exact date &amp; time for a one-off task. Saved on the server — fires automatically even if you close the dashboard, and posts results to Activity Logs &amp; Clerk Chat.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyQuickOffset(5)}
              className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-md bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a]"
            >
              +5m
            </button>
            <button
              type="button"
              onClick={() => applyQuickOffset(15)}
              className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-md bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a]"
            >
              +15m
            </button>
            <button
              type="button"
              onClick={() => applyQuickOffset(60)}
              className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-md bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a]"
            >
              +1h
            </button>
            <button
              type="button"
              onClick={applyTomorrowNineAm}
              className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-md bg-white border border-[#0a0a0a]/15 hover:border-[#0a0a0a]"
            >
              Tomorrow 9 AM
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreateTimer(e)} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-3 border-b border-[#0a0a0a]/10">
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-mono uppercase font-bold text-neutral-600">
              Task to Execute
            </label>
            <select
              value={timerAction}
              onChange={(e) => setTimerAction(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#f4f1ea]/50 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#0a0a0a]"
            >
              {timerActions.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="block text-[11px] font-mono uppercase font-bold text-neutral-600">
              Exact Date &amp; Time
            </label>
            <input
              type="datetime-local"
              value={timerDateTime}
              onChange={(e) => setTimerDateTime(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs bg-[#f4f1ea]/50 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#0a0a0a] font-mono"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="block text-[11px] font-mono uppercase font-bold text-neutral-600">
              Custom Label / Note (Optional)
            </label>
            <input
              type="text"
              value={timerLabel}
              onChange={(e) => setTimerLabel(e.target.value)}
              placeholder="e.g. Evening launch sitemap push"
              className="w-full px-3 py-2 text-xs bg-[#f4f1ea]/50 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#0a0a0a]"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={creatingTimer}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-[#fc5d15] hover:bg-[#e9510f] text-[#0a0a0a] transition-colors disabled:opacity-50"
            >
              {creatingTimer ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Set Timer
            </button>
          </div>
        </form>

        {timers.length === 0 ? (
          <div className="px-5 py-4 text-xs text-neutral-500 flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-neutral-400" />
            No one-off timers set yet. Pick an exact date &amp; time above — or tell Clerk in chat (e.g., &quot;Schedule a blog post in 30 minutes&quot;).
          </div>
        ) : (
          <div className="divide-y divide-[#0a0a0a]/10 max-h-72 overflow-y-auto">
            {timers.map((t) => (
              <div
                key={t.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#f4f1ea]/35"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded ${
                        t.status === 'scheduled'
                          ? 'bg-amber-100 text-amber-900'
                          : t.status === 'running'
                            ? 'bg-blue-100 text-blue-900'
                            : t.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-red-100 text-red-900'
                      }`}
                    >
                      {t.status}
                    </span>
                    <span className="text-xs font-bold text-[#0a0a0a]">{t.label}</span>
                    <span className="text-[11px] font-mono text-neutral-500">
                      {new Date(t.runAt).toLocaleString()} ({formatRelativeTime(t.runAt)})
                    </span>
                    <span className="text-[10px] font-mono text-neutral-400 uppercase">
                      via {t.createdBy}
                    </span>
                  </div>
                  {t.resultSummary && (
                    <p className="text-[11px] text-neutral-700">{t.resultSummary}</p>
                  )}
                  {t.note && !t.resultSummary && (
                    <p className="text-[11px] text-neutral-500">{t.note}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {t.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={() => void handleRunTimerNow(t)}
                      disabled={runningTimerId !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-md bg-[#0a0a0a] text-[#f4f1ea] hover:bg-neutral-800 disabled:opacity-50"
                    >
                      {runningTimerId === t.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3 text-[#fc5d15]" />
                      )}
                      Run Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteTimer(t)}
                    title="Delete timer"
                    className="p-1.5 rounded-md text-neutral-500 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 24/7 Autonomous Agent Schedule Grid */}
      <section className="bg-white border border-[#0a0a0a]/15 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#0a0a0a]/10 bg-[#f4f1ea]/50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-[#0a0a0a] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#fc5d15]" />
              <span>24/7 Background Automation &amp; Clerk Full-Access Schedule</span>
            </h2>
            <p className="text-xs text-neutral-600 mt-0.5">
              These server-side jobs run automatically on schedule even when you close your browser. You can also ask Clerk in chat to run any of them anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runPipelineNow('all', 'All Enabled Pipelines')}
            disabled={runningId !== null}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-[#0a0a0a] text-[#f4f1ea] hover:bg-neutral-800 disabled:opacity-50"
          >
            {runningId === 'all' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-[#fc5d15]" />}
            Run All Enabled Now
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[#0a0a0a]/10">
          {pipelines.map((p) => {
            const isRunning = runningId === p.id || (data?.runningPipelines || []).includes(p.id);
            return (
              <div key={p.id} className="bg-white p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-[#0a0a0a] leading-snug">{p.label}</div>
                    <button
                      type="button"
                      onClick={() => void togglePipeline(p)}
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded border shrink-0 ${
                        p.enabled
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-neutral-100 border-neutral-300 text-neutral-500'
                      }`}
                    >
                      {p.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <p className="text-[11px] text-neutral-600 leading-relaxed">{p.description}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#0a0a0a]/10">
                  <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Every {p.intervalHours}h
                    </span>
                    <span>Next: {p.enabled ? formatRelativeTime(p.nextRunAt) : 'Paused'}</span>
                  </div>
                  <div className="text-[11px] text-neutral-700 line-clamp-2">{p.lastSummary}</div>
                  <button
                    type="button"
                    onClick={() => void runPipelineNow(p.id, p.label)}
                    disabled={isRunning || runningId !== null}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-[#f4f1ea] hover:bg-[#0a0a0a] hover:text-[#f4f1ea] border border-[#0a0a0a]/15 transition-colors disabled:opacity-50"
                  >
                    {isRunning ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[#fc5d15]" />
                    ) : (
                      <Play className="w-3 h-3 text-[#fc5d15]" />
                    )}
                    {isRunning ? 'Running...' : 'Run Now'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Activity Log & Saved Clerk Conversation History Feed */}
      <section className="bg-white border border-[#0a0a0a]/15 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[#0a0a0a]/10 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveFeed('activity')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                activeFeed === 'activity'
                  ? 'bg-[#fc5d15] text-[#0a0a0a]'
                  : 'bg-white/10 text-[#f4f1ea] hover:bg-white/20'
              }`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              Activity Logs ({events.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFeed('chats')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                activeFeed === 'chats'
                  ? 'bg-[#fc5d15] text-[#0a0a0a]'
                  : 'bg-white/10 text-[#f4f1ea] hover:bg-white/20'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Clerk Conversation History ({chatHistory.length})
            </button>
          </div>
          <span className="text-[11px] font-mono text-emerald-400">
            Stored on server disk · Survives reloads
          </span>
        </div>

        <div className="px-5 py-3.5 border-b border-[#0a0a0a]/10 bg-[#f4f1ea]/50 flex flex-wrap items-center justify-between gap-3">
          {activeFeed === 'activity' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors ${
                    category === tab.id
                      ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                      : 'bg-white border border-[#0a0a0a]/15 text-neutral-700 hover:border-[#0a0a0a]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs font-semibold text-neutral-700">
              Complete saved conversation history between you and Clerk (newest first)
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={activeFeed === 'activity' ? 'Search logs...' : 'Search conversations...'}
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#0a0a0a]/15 rounded-lg focus:outline-none focus:border-[#0a0a0a] w-48"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="accent-[#fc5d15]"
              />
              Auto-refresh (15s)
            </label>
            {activeFeed === 'activity' && events.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearLogs()}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border ${
                  confirmClearLogs
                    ? 'bg-red-600 text-white border-red-600'
                    : 'text-neutral-600 hover:text-red-700 border-[#0a0a0a]/15 bg-white'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                {confirmClearLogs ? 'Confirm Clear?' : 'Clear'}
              </button>
            )}
          </div>
        </div>

        {activeFeed === 'activity' ? (
          loading && events.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
              Loading activity logs...
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#0a0a0a]">No matching activity logs yet</p>
              <p className="text-xs text-neutral-600">
                Click <strong>Run Clerk Patrol Now</strong> above or chat with Clerk — every automated and manual action will be saved here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#0a0a0a]/10 max-h-[600px] overflow-y-auto">
              {filteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-5 py-3.5 hover:bg-[#f4f1ea]/40 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="mt-0.5 shrink-0">
                      {ev.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-600" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded ${
                            ev.actor === 'Clerk Agent'
                              ? 'bg-[#fc5d15]/15 text-[#b8430d]'
                              : ev.actor === '24/7 Autopilot'
                                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                                : 'bg-neutral-200 text-neutral-800'
                          }`}
                        >
                          {ev.actor}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-neutral-500">
                          {ev.category}
                        </span>
                        <span className="text-[11px] font-mono text-neutral-500">
                          {new Date(ev.at).toLocaleString()} ({formatRelativeTime(ev.at)})
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#0a0a0a] leading-relaxed">
                        {ev.summary}
                      </p>
                      {ev.detail && (
                        <p className="text-[11px] font-mono text-neutral-600 break-all">
                          {ev.detail}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold shrink-0 ${
                      ev.ok ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {ev.ok ? 'OK' : 'Attention'}
                  </span>
                </div>
              ))}
            </div>
          )
        ) : filteredChats.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-bold text-[#0a0a0a]">No saved Clerk conversations yet</p>
            <p className="text-xs text-neutral-600">
              Open <strong>Ask Clerk</strong> in the bottom-right corner and send a message — every question, answer, and scheduled timer update is saved here permanently.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#0a0a0a]/10 max-h-[600px] overflow-y-auto">
            {filteredChats.map((msg) => (
              <div key={msg.id} className="px-5 py-3.5 hover:bg-[#f4f1ea]/40 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded ${
                      msg.role === 'user'
                        ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                        : 'bg-[#fc5d15]/15 text-[#b8430d]'
                    }`}
                  >
                    {msg.role === 'user' ? 'You' : 'Clerk'}
                  </span>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {msg.createdAt ? `${new Date(msg.createdAt).toLocaleString()} (${formatRelativeTime(msg.createdAt)})` : msg.at}
                  </span>
                </div>
                <p className="text-xs text-[#0a0a0a] leading-relaxed whitespace-pre-wrap">
                  {msg.text}
                </p>
                {msg.actionCard && (
                  <div className="text-[11px] font-mono px-2.5 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-950">
                    Action ({msg.actionCard.type}): {msg.actionCard.summary}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
