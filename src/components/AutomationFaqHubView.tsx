import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Repeat,
  Rocket,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { SiteProfile } from '../types';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { ConfirmModal } from './ConfirmModal';
import { ToggleSwitch } from './ToggleSwitch';

interface AutomationFaqHubViewProps {
  site: SiteProfile | null;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

type PipelineId =
  | 'clerkAutopilotPatrol'
  | 'faqRedditEngine'
  | 'internalLinkBooster'
  | 'jobNewsDigest'
  | 'dailyAutoBlog'
  | 'dailyLinkedInPost'
  | 'sitemapAndUnpublishedSync';

interface PipelineConfig {
  id: PipelineId;
  label: string;
  description: string;
  enabled: boolean;
  intervalHours: number;
  dailyLimit?: number;
  dailyCount?: number;
  dailyDateIst?: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: 'idle' | 'success' | 'error';
  lastSummary: string;
}

interface AutomationLog {
  id: string;
  pipelineId: PipelineId;
  pipelineLabel: string;
  triggeredBy: 'manual' | 'schedule';
  status: 'success' | 'error';
  summary: string;
  startedAt: string;
  finishedAt: string;
}

interface AutomationStatusData {
  masterEnabled: boolean;
  faqFocusTopic: string;
  lastCronTickAt?: string | null;
  lastCronSummary?: string;
  cronTickCount?: number;
  pipelines: Record<PipelineId, PipelineConfig>;
  logs: AutomationLog[];
  runningPipelines: PipelineId[];
}

interface CronConfigData {
  tickUrl: string;
  cronSecret: string;
  secretSource: 'env' | 'generated';
  lastCronTickAt: string | null;
  lastCronSummary: string;
  cronTickCount: number;
  workflowPath: string;
  workflowYaml: string;
}

interface GeneratedFaq {
  id: string;
  question: string;
  answer: string;
  category: string;
  sourceType: 'Reddit SERP Hijack' | 'Trending Question' | 'Dreamclerk Platform';
  sourceReference: string;
  sourceUrl: string;
  trafficHook: string;
  internalLinks: Array<{ anchor: string; href: string }>;
}

interface LiveSignal {
  sourceType: string;
  question: string;
  reference: string;
  url: string;
}

interface InternalLinkPostRow {
  slug: string;
  title: string;
  url: string;
  internalLinkCount: number;
  hasMoneyPageLink: boolean;
  alreadyBoosted: boolean;
  needsBoost: boolean;
}

interface InternalLinkAuditData {
  configured: boolean;
  totalPublished: number;
  underLinkedCount: number;
  moneyPages: Array<{ path: string; label: string }>;
  posts: InternalLinkPostRow[];
}

export const AutomationFaqHubView: React.FC<AutomationFaqHubViewProps> = ({
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'automation' | 'faq' | 'links'>('automation');

  // AbortController ref so ANY running job can be stopped immediately
  const activeAbortRef = useRef<AbortController | null>(null);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);

  // Automation OS state
  const [autoState, setAutoState] = useState<AutomationStatusData | null>(null);
  const [loadingAuto, setLoadingAuto] = useState(true);
  const [savingAuto, setSavingAuto] = useState(false);
  const [runningPipelineId, setRunningPipelineId] = useState<string | null>(null);
  const [cronConfig, setCronConfig] = useState<CronConfigData | null>(null);
  const [testingCron, setTestingCron] = useState(false);
  const [installingCronGh, setInstallingCronGh] = useState(false);
  const [showCronYaml, setShowCronYaml] = useState(false);
  const [copiedCronField, setCopiedCronField] = useState<string | null>(null);

  // Reddit SERP Hijack & Trending FAQ Engine state
  const [faqTopic, setFaqTopic] = useState(
    'online internships india fresher proof of work certificates'
  );
  const [faqCount, setFaqCount] = useState(10);
  const [generatingFaqs, setGeneratingFaqs] = useState(false);
  const [generatedFaqs, setGeneratedFaqs] = useState<GeneratedFaq[]>([]);
  const [selectedFaqIds, setSelectedFaqIds] = useState<string[]>([]);
  const [signalsUsed, setSignalsUsed] = useState<LiveSignal[]>([]);
  const [faqSchemaJsonLd, setFaqSchemaJsonLd] = useState('');
  const [existingFaqCount, setExistingFaqCount] = useState<number>(12);
  const [pushToFaqPage, setPushToFaqPage] = useState(true);
  const [publishBlogHub, setPublishBlogHub] = useState(true);
  const [publishingFaqs, setPublishingFaqs] = useState(false);
  const [faqPublishResult, setFaqPublishResult] = useState<{
    message: string;
    blogPublishedUrl?: string;
    githubCommitted?: Array<{ path: string; commitUrl: string }>;
    githubSkippedReason?: string;
  } | null>(null);
  const [copiedSchema, setCopiedSchema] = useState(false);

  // Live Two-Section /faq Architecture status & Section 2 Web FAQ management
  const [liveFaqStatus, setLiveFaqStatus] = useState<{
    githubConfigured: boolean;
    coreFaqCount: number;
    webFaqs: Array<{
      id: string;
      question: string;
      answer: string;
      category: string;
      sourceType: string;
      sourceReference: string;
      internalLinks: Array<{ anchor: string; href: string }>;
      addedAt: string;
    }>;
    webFaqCap: number;
    twoSectionInstalled: boolean;
    faqRoutePath: string | null;
    liveUrl: string;
  } | null>(null);
  const [loadingLiveFaq, setLoadingLiveFaq] = useState(false);
  const [deletingWebFaq, setDeletingWebFaq] = useState<{ id: string; question: string } | null>(null);
  const [deleteWebFaqBusy, setDeleteWebFaqBusy] = useState(false);

  // Internal Link Booster state
  const [linkAudit, setLinkAudit] = useState<InternalLinkAuditData | null>(null);
  const [loadingLinkAudit, setLoadingLinkAudit] = useState(true);
  const [boostingLinks, setBoostingLinks] = useState(false);
  const [boostResult, setBoostResult] = useState<{
    message: string;
    updatedPosts?: Array<{ slug: string; url: string; linksAdded: number }>;
  } | null>(null);

  const startAbortable = (label: string): AbortSignal => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const ctrl = new AbortController();
    activeAbortRef.current = ctrl;
    setRunningLabel(label);
    return ctrl.signal;
  };

  const clearAbortable = () => {
    activeAbortRef.current = null;
    setRunningLabel(null);
  };

  const handleStopRunning = async () => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setRunningLabel(null);
    setRunningPipelineId(null);
    setGeneratingFaqs(false);
    setPublishingFaqs(false);
    setBoostingLinks(false);
    try {
      await apiFetch('/api/automation/stop', { method: 'POST' });
    } catch {
      // ignore
    }
    onNotify('info', 'Stopped running task', 'Active request was aborted immediately.');
  };

  const loadAutomationStatus = useCallback(async () => {
    setLoadingAuto(true);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const [res, cronRes] = await Promise.all([
        apiFetch('/api/automation/status'),
        apiFetch(`/api/cron/config?origin=${encodeURIComponent(origin)}`),
      ]);
      const parsed = await parseJsonSafe<AutomationStatusData>(res);
      if (parsed.ok && parsed.data) {
        setAutoState(parsed.data);
        if (parsed.data.faqFocusTopic) setFaqTopic(parsed.data.faqFocusTopic);
      }
      const parsedCron = await parseJsonSafe<CronConfigData & { ok?: boolean }>(cronRes);
      if (parsedCron.ok && parsedCron.data && parsedCron.data.tickUrl) {
        setCronConfig(parsedCron.data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingAuto(false);
    }
  }, []);

  const handleCopyCronValue = async (field: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCronField(field);
      onNotify('success', `Copied ${label}`, 'Ready to paste into GitHub Secrets or cron-job.org.');
      window.setTimeout(() => {
        setCopiedCronField((curr) => (curr === field ? null : curr));
      }, 2200);
    } catch {
      onNotify('error', 'Clipboard copy failed', 'Please select and copy the value manually.');
    }
  };

  const handleTestCronTick = async () => {
    setTestingCron(true);
    try {
      const res = await apiFetch('/api/cron/tick', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cronConfig?.cronSecret ? { 'x-cron-secret': cronConfig.cronSecret } : {}),
        },
        body: JSON.stringify({ source: 'dashboard-manual-test' }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        cronTickCount?: number;
        executedPipelines?: Array<{ id: string; status: string; summary: string }>;
        executedTimers?: Array<{ id: string; label: string; status: string }>;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.ok) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Cloud cron tick failed.');
      }
      const ranCount = (parsed.data.executedPipelines?.length || 0) + (parsed.data.executedTimers?.length || 0);
      onNotify(
        'success',
        '24/7 Cloud Cron Tick Verified',
        ranCount > 0
          ? `Tick #${parsed.data.cronTickCount || 1} executed ${ranCount} due task(s).`
          : `Tick #${parsed.data.cronTickCount || 1} succeeded — all 7 pipelines checked and awake.`
      );
      await loadAutomationStatus();
    } catch (err) {
      onNotify('error', 'Cloud Cron Test Failed', err instanceof Error ? err.message : String(err));
    } finally {
      setTestingCron(false);
    }
  };

  const handleInstallGitHubCron = async () => {
    setInstallingCronGh(true);
    try {
      const res = await apiFetch('/api/cron/install-github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        repo?: string;
        workflowPath?: string;
        nextStep?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.ok) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'GitHub cron install failed.');
      }
      onNotify(
        'success',
        `Installed ${parsed.data.workflowPath || 'GitHub Actions Cron'}`,
        parsed.data.nextStep || 'Add DREAMCLERK_CRON_URL and DREAMCLERK_CRON_SECRET in GitHub Actions Secrets.'
      );
      setShowCronYaml(false);
    } catch (err) {
      onNotify('error', 'GitHub Cron Install Failed', err instanceof Error ? err.message : String(err));
      setShowCronYaml(true);
    } finally {
      setInstallingCronGh(false);
    }
  };

  const loadLinkAudit = useCallback(async () => {
    setLoadingLinkAudit(true);
    try {
      const res = await apiFetch('/api/internal-links/audit');
      const parsed = await parseJsonSafe<InternalLinkAuditData>(res);
      if (parsed.ok && parsed.data) setLinkAudit(parsed.data);
    } catch {
      // ignore
    } finally {
      setLoadingLinkAudit(false);
    }
  }, []);

  const loadLiveFaqStatus = useCallback(async () => {
    setLoadingLiveFaq(true);
    try {
      const res = await apiFetch('/api/faq/live-status');
      const parsed = await parseJsonSafe<{
        githubConfigured: boolean;
        coreFaqCount: number;
        webFaqs: Array<{
          id: string;
          question: string;
          answer: string;
          category: string;
          sourceType: string;
          sourceReference: string;
          internalLinks: Array<{ anchor: string; href: string }>;
          addedAt: string;
        }>;
        webFaqCap: number;
        twoSectionInstalled: boolean;
        faqRoutePath: string | null;
        liveUrl: string;
      }>(res);
      if (parsed.ok && parsed.data) {
        setLiveFaqStatus(parsed.data);
        setExistingFaqCount(parsed.data.coreFaqCount + parsed.data.webFaqs.length);
      }
    } catch {
      // ignore
    } finally {
      setLoadingLiveFaq(false);
    }
  }, []);

  const handleConfirmDeleteWebFaq = async () => {
    if (!deletingWebFaq) return;
    setDeleteWebFaqBusy(true);
    try {
      const res = await apiFetch('/api/faq/delete-web', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deletingWebFaq.id }),
      });
      const parsed = await parseJsonSafe<{ success?: boolean; error?: string; remainingCount?: number }>(res);
      if (!res.ok || !parsed.data?.success) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Could not remove FAQ from GitHub.');
      }
      onNotify(
        'success',
        'Removed web FAQ from dreamclerk.com/faq',
        `${parsed.data.remainingCount ?? 0} Section 2 web FAQ(s) remaining (Cloudflare deploys in ~60s).`
      );
      setDeletingWebFaq(null);
      await loadLiveFaqStatus();
    } catch (err) {
      onNotify('error', 'FAQ delete failed', err instanceof Error ? err.message : String(err));
    } finally {
      setDeleteWebFaqBusy(false);
    }
  };

  useEffect(() => {
    void loadAutomationStatus();
    void loadLinkAudit();
    void loadLiveFaqStatus();
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [loadAutomationStatus, loadLinkAudit, loadLiveFaqStatus]);

  const saveAutomationConfig = async (next: {
    masterEnabled?: boolean;
    faqFocusTopic?: string;
    pipelines?: Partial<Record<PipelineId, { enabled?: boolean; intervalHours?: number }>>;
  }) => {
    setSavingAuto(true);
    try {
      const res = await apiFetch('/api/automation/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const parsed = await parseJsonSafe<AutomationStatusData & { error?: string }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || 'Could not save automation settings.');
      }
      setAutoState(parsed.data);
      onNotify('success', 'Automation schedule updated');
    } catch (err) {
      onNotify('error', 'Save failed', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingAuto(false);
    }
  };

  const handleRunPipeline = async (pipelineId: PipelineId | 'all') => {
    const signal = startAbortable(
      pipelineId === 'all' ? 'Running all enabled automation pipelines' : `Running ${pipelineId}`
    );
    setRunningPipelineId(pipelineId);
    try {
      const res = await apiFetch('/api/automation/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipelineId }),
        signal,
      });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        runs?: AutomationLog[];
        state?: AutomationStatusData;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Automation run failed.');
      }
      if (parsed.data.state) setAutoState(parsed.data.state);
      const summary = parsed.data.runs?.map((r) => r.summary).join(' · ');
      onNotify(
        parsed.data.success ? 'success' : 'info',
        pipelineId === 'all' ? 'Automation cycle completed' : 'Pipeline completed',
        summary
      );
      await loadLinkAudit();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onNotify('error', 'Automation run failed', err instanceof Error ? err.message : String(err));
    } finally {
      setRunningPipelineId(null);
      clearAbortable();
    }
  };

  const handleGenerateFaqs = async () => {
    const signal = startAbortable('Mining Reddit & Google trending questions for FAQs');
    setGeneratingFaqs(true);
    setFaqPublishResult(null);
    try {
      const res = await apiFetch('/api/faq/discover-and-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focusTopic: faqTopic, count: faqCount }),
        signal,
      });
      const parsed = await parseJsonSafe<{
        faqs?: GeneratedFaq[];
        signalsUsed?: LiveSignal[];
        existingFaqCount?: number;
        faqPageJsonLd?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'FAQ generation failed.');
      }
      const list = Array.isArray(parsed.data.faqs) ? parsed.data.faqs : [];
      setGeneratedFaqs(list);
      setSelectedFaqIds(list.map((f) => f.id));
      setSignalsUsed(Array.isArray(parsed.data.signalsUsed) ? parsed.data.signalsUsed : []);
      setFaqSchemaJsonLd(String(parsed.data.faqPageJsonLd || ''));
      if (typeof parsed.data.existingFaqCount === 'number') {
        setExistingFaqCount(parsed.data.existingFaqCount);
      }
      onNotify(
        'success',
        `Generated ${list.length} Traffic-Pulling FAQs`,
        `Mined ${parsed.data.signalsUsed?.length || 0} live Reddit & Google questions with Dreamclerk internal links.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onNotify('error', 'FAQ generation failed', err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingFaqs(false);
      clearAbortable();
    }
  };

  const handlePublishFaqs = async () => {
    const selected = generatedFaqs.filter((f) => selectedFaqIds.includes(f.id));
    if (selected.length === 0) {
      onNotify('info', 'Select at least 1 FAQ to publish');
      return;
    }
    const signal = startAbortable(`Publishing ${selected.length} FAQs live to dreamclerk.com`);
    setPublishingFaqs(true);
    setFaqPublishResult(null);
    try {
      const res = await apiFetch('/api/faq/publish-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          faqs: selected,
          pushToFaqPage,
          publishBlogHub,
        }),
        signal,
      });
      const parsed = await parseJsonSafe<{
        message?: string;
        blogPublishedUrl?: string;
        githubCommitted?: Array<{ path: string; commitUrl: string }>;
        githubSkippedReason?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'FAQ publish failed.');
      }
      setFaqPublishResult({
        message: parsed.data.message || 'Published FAQs live!',
        blogPublishedUrl: parsed.data.blogPublishedUrl,
        githubCommitted: parsed.data.githubCommitted,
        githubSkippedReason: parsed.data.githubSkippedReason,
      });
      onNotify('success', 'FAQs Published Live to dreamclerk.com!', parsed.data.message);
      await loadLiveFaqStatus();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onNotify('error', 'FAQ publish failed', err instanceof Error ? err.message : String(err));
    } finally {
      setPublishingFaqs(false);
      clearAbortable();
    }
  };

  const handleBoostInternalLinks = async (slugs?: string[]) => {
    const signal = startAbortable('Injecting contextual Dreamclerk internal links into blog posts');
    setBoostingLinks(true);
    setBoostResult(null);
    try {
      const res = await apiFetch('/api/internal-links/boost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxPosts: 15, slugs }),
        signal,
      });
      const parsed = await parseJsonSafe<{
        message?: string;
        updatedPosts?: Array<{ slug: string; url: string; linksAdded: number }>;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Internal link boost failed.');
      }
      setBoostResult({
        message: parsed.data.message || 'Internal links boosted!',
        updatedPosts: parsed.data.updatedPosts,
      });
      onNotify('success', 'Internal Links Boosted!', parsed.data.message);
      await loadLinkAudit();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onNotify('error', 'Internal link boost failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBoostingLinks(false);
      clearAbortable();
    }
  };

  const isAnythingRunning = Boolean(
    runningLabel || runningPipelineId || generatingFaqs || publishingFaqs || boostingLinks
  );

  return (
    <div className="space-y-6">
      {/* Header + Sub-Tab Navigation */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0a0a0a]/12 pb-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold flex items-center gap-1.5">
            <Repeat className="w-3.5 h-3.5" />
            <span>Automation OS · Reddit SERP FAQ Engine · Internal Link Booster</span>
          </div>
          <h1 className="text-xl font-bold text-[#0a0a0a] mt-0.5">
            Growth Automation, Traffic FAQs &amp; Internal Linking
          </h1>
          <p className="text-xs text-neutral-600 mt-1 max-w-2xl">
            Automate Reddit SERP hijack + trending question FAQs connecting directly to{' '}
            <code className="font-mono text-[#0a0a0a]">dreamclerk.com</code>, boost internal links across
            published articles, and run hands-free growth cycles.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#0a0a0a]/15 bg-[#ece8de] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('automation')}
            className={`px-3.5 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'automation'
                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5 text-[#fc5d15]" />
            Automation
          </button>
          <button
            type="button"
            onClick={() => setSubTab('faq')}
            className={`px-3.5 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'faq'
                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#fc5d15]" />
            Reddit &amp; Trending FAQ
          </button>
          <button
            type="button"
            onClick={() => setSubTab('links')}
            className={`px-3.5 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5 ${
              subTab === 'links'
                ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                : 'text-neutral-700 hover:text-[#0a0a0a]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#fc5d15]" />
            Internal Link Booster
          </button>
        </div>
      </div>

      {/* Global Active Runner Bar with Instant STOP Button */}
      {isAnythingRunning && (
        <div className="px-5 py-3.5 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#fc5d15] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15] shrink-0" />
            <span className="font-semibold">
              {runningLabel || 'Running automated growth task...'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleStopRunning()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Now
          </button>
        </div>
      )}

      {/* TAB 1: AUTOMATION PIPELINES */}
      {subTab === 'automation' && (
        <div className="space-y-6">
          {/* 24/7 Cloud Wake-Up Cron Panel (Prevents Serverless Sleep While Offline) */}
          {cronConfig && (
            <section className="border border-[#fc5d15]/35 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-[#faf9f7] border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-bold">
                    24/7 Offline Wake-Up Trigger · Anti-Sleep Cron
                  </div>
                  <div className="text-sm font-bold text-neutral-950 mt-0.5">
                    Keep Autopilot Running Even When Your Browser &amp; Laptop Are Off
                  </div>
                  <div className="text-[11px] text-neutral-600 mt-0.5">
                    {cronConfig.lastCronTickAt
                      ? `Last Cloud Ping: ${new Date(cronConfig.lastCronTickAt).toLocaleString()} (${cronConfig.cronTickCount} ticks · ${cronConfig.lastCronSummary})`
                      : 'Serverless containers sleep when idle. Connect GitHub Actions (free) or cron-job.org (free) to ping this endpoint hourly.'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTestCronTick()}
                    disabled={testingCron}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-900 bg-white border border-neutral-300 hover:border-[#fc5d15] rounded-lg disabled:opacity-50"
                  >
                    {testingCron ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-[#fc5d15]" />
                    )}
                    Test Cloud Tick Now
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInstallGitHubCron()}
                    disabled={installingCronGh}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors disabled:opacity-50"
                  >
                    {installingCronGh ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Rocket className="w-3.5 h-3.5" />
                    )}
                    Install GitHub Actions Cron
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-lg bg-[#faf9f7] border border-neutral-200 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-700">
                      <span>DREAMCLERK_CRON_URL (POST hourly)</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCronValue('url', cronConfig.tickUrl, 'Cron URL')}
                        className="inline-flex items-center gap-1 text-[#fc5d15] hover:underline font-mono"
                      >
                        {copiedCronField === 'url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCronField === 'url' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="text-[11px] font-mono text-neutral-900 truncate" title={cronConfig.tickUrl}>
                      {cronConfig.tickUrl}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#faf9f7] border border-neutral-200 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-700">
                      <span>DREAMCLERK_CRON_SECRET (Bearer Header)</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCronValue('secret', cronConfig.cronSecret, 'Cron Secret')}
                        className="inline-flex items-center gap-1 text-[#fc5d15] hover:underline font-mono"
                      >
                        {copiedCronField === 'secret' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCronField === 'secret' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="text-[11px] font-mono text-neutral-900 truncate">
                      {cronConfig.cronSecret.slice(0, 12)}••••••••••••••••{cronConfig.cronSecret.slice(-6)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600">
                  <span>
                    Quickest setup: create a free hourly job on <strong>cron-job.org</strong> hitting the URL above with header{' '}
                    <code className="px-1 py-0.5 bg-neutral-100 rounded font-mono">Authorization: Bearer &lt;secret&gt;</code>, or install the GitHub Actions workflow.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyCronValue(
                          'header',
                          `Bearer ${cronConfig.cronSecret}`,
                          'Authorization Header Value'
                        )
                      }
                      className="px-2 py-1 text-[11px] font-semibold border border-neutral-200 rounded hover:bg-neutral-100"
                    >
                      {copiedCronField === 'header' ? 'Copied Header' : 'Copy Bearer Header'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCronYaml((v) => !v)}
                      className="px-2 py-1 text-[11px] font-semibold border border-neutral-200 rounded hover:bg-neutral-100"
                    >
                      {showCronYaml ? 'Hide GitHub YAML' : 'View GitHub YAML'}
                    </button>
                  </div>
                </div>

                {showCronYaml && (
                  <div className="rounded-lg bg-[#0a0a0a] text-[#f4f1ea] p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#a8a49c]">
                      <span>{cronConfig.workflowPath}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyCronValue('yaml', cronConfig.workflowYaml, 'GitHub Actions YAML')
                        }
                        className="inline-flex items-center gap-1 text-[#fc5d15] hover:underline"
                      >
                        {copiedCronField === 'yaml' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCronField === 'yaml' ? 'Copied YAML' : 'Copy YAML'}
                      </button>
                    </div>
                    <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed text-neutral-200">
                      {cronConfig.workflowYaml}
                    </pre>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                  Hands-Free SEO &amp; Traffic Scheduler
                </div>
                <h2 className="text-base font-bold mt-0.5">
                  Dreamclerk Autonomous Growth Pipelines
                </h2>
                <p className="text-xs text-[#a8a49c] mt-0.5">
                  Toggle individual automations on/off, set their run intervals, or execute immediately.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {autoState && (
                  <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#171717] border border-neutral-700">
                    <span className="text-xs font-semibold text-[#f4f1ea] whitespace-nowrap">
                      {autoState.masterEnabled ? 'Autopilot On' : 'Autopilot Off'}
                    </span>
                    <ToggleSwitch
                      checked={autoState.masterEnabled}
                      busy={savingAuto}
                      label="Toggle Master Automation Scheduler"
                      tone="emerald"
                      surface="dark"
                      onChange={(next) => void saveAutomationConfig({ masterEnabled: next })}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleRunPipeline('all')}
                  disabled={isAnythingRunning || loadingAuto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Run All Enabled Now
                </button>
                {isAnythingRunning && (
                  <button
                    type="button"
                    onClick={() => void handleStopRunning()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            {loadingAuto || !autoState ? (
              <div className="p-8 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                Loading automation pipelines...
              </div>
            ) : (
              <div className="divide-y divide-[#0a0a0a]/10">
                {(Object.values(autoState.pipelines) as PipelineConfig[]).map((pipe) => {
                  const isThisRunning = runningPipelineId === pipe.id;
                  return (
                    <div
                      key={pipe.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#f4f1ea]/40 transition-colors"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <ToggleSwitch
                            checked={pipe.enabled}
                            busy={savingAuto}
                            size="sm"
                            label={`Toggle ${pipe.label}`}
                            onChange={(next) =>
                              void saveAutomationConfig({
                                pipelines: { [pipe.id]: { enabled: next } },
                              })
                            }
                          />
                          <span className="text-sm font-bold text-[#0a0a0a]">{pipe.label}</span>
                          <span
                            className={`text-[10px] font-mono uppercase font-semibold ${
                              pipe.lastStatus === 'success'
                                ? 'text-emerald-700'
                                : pipe.lastStatus === 'error'
                                  ? 'text-red-700'
                                  : 'text-neutral-500'
                            }`}
                          >
                            [{pipe.lastStatus}]
                          </span>
                        </div>
                        <p className="text-xs text-neutral-600 leading-relaxed">
                          {pipe.description}
                        </p>
                        <div className="text-[11px] font-mono text-neutral-500 flex flex-wrap items-center gap-3 pt-0.5">
                          <span>Last: {pipe.lastSummary}</span>
                          {pipe.dailyLimit && pipe.dailyLimit > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#fc5d15]/10 text-[#b8430d] font-semibold">
                              Cap: {pipe.dailyCount || 0}/{pipe.dailyLimit} today
                            </span>
                          )}
                          {pipe.nextRunAt && pipe.enabled && (
                            <span className="inline-flex items-center gap-1 text-[#b8430d]">
                              <Clock className="w-3 h-3" />
                              Next: {new Date(pipe.nextRunAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Schedule interval for ${pipe.label}`}
                          value={pipe.intervalHours}
                          onChange={(e) =>
                            void saveAutomationConfig({
                              pipelines: {
                                [pipe.id]: { intervalHours: Number(e.target.value) },
                              },
                            })
                          }
                          className="px-2.5 py-1.5 text-xs font-mono bg-[#f4f1ea] border border-[#0a0a0a]/15 rounded-lg"
                        >
                          <option value={3}>Every 3 hours</option>
                          <option value={5}>Every 5 hours</option>
                          <option value={6}>Every 6 hours</option>
                          <option value={12}>Every 12 hours</option>
                          <option value={24}>Every 24 hours</option>
                          <option value={72}>Every 3 days</option>
                          <option value={168}>Weekly</option>
                        </select>

                        {isThisRunning ? (
                          <button
                            type="button"
                            onClick={() => void handleStopRunning()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            Stop
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleRunPipeline(pipe.id)}
                            disabled={isAnythingRunning}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors disabled:opacity-40"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Run Now
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Automation Execution History */}
          {autoState && autoState.logs.length > 0 && (
            <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
              <div className="px-6 py-3.5 bg-[#ece8de]/70 border-b border-[#0a0a0a]/10 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0a0a0a]">
                  Recent Automation Runs ({autoState.logs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void loadAutomationStatus()}
                  className="text-xs font-semibold text-neutral-600 hover:text-[#0a0a0a] inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>
              <div className="divide-y divide-[#0a0a0a]/10 max-h-72 overflow-y-auto text-xs">
                {autoState.logs.map((log) => (
                  <div key={log.id} className="px-6 py-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 max-w-3xl">
                      <div className="font-bold text-[#0a0a0a] flex items-center gap-2">
                        <span
                          className={`font-mono text-[10px] uppercase ${
                            log.status === 'success' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          [{log.status}]
                        </span>
                        <span>{log.pipelineLabel}</span>
                        <span className="font-mono text-[10px] text-neutral-500">
                          ({log.triggeredBy})
                        </span>
                      </div>
                      <p className="text-neutral-600">{log.summary}</p>
                    </div>
                    <div className="font-mono text-[11px] text-neutral-500 whitespace-nowrap">
                      {new Date(log.finishedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: REDDIT SERP HIJACK & TRENDING FAQ ENGINE */}
      {subTab === 'faq' && (
        <div className="space-y-6">
          {/* Live Two-Section /faq Architecture Status Card */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                  Curated Two-Section /faq Architecture · dreamclerk.com/faq
                </div>
                <h2 className="text-sm font-bold mt-0.5">
                  Section 1: Core Platform FAQs ({liveFaqStatus?.coreFaqCount ?? 12} untouched) + Section 2: Internet Questions ({liveFaqStatus?.webFaqs.length ?? 0} / {liveFaqStatus?.webFaqCap ?? 35})
                </h2>
                <p className="text-xs text-[#a8a49c] mt-0.5">
                  Internet questions live in <code className="font-mono text-[#f4f1ea]">src/data/webQuestionsFaq.ts</code>{' '}
                  below your 12 official platform FAQs, capped at 35 with clickable internal links &amp;{' '}
                  <code className="font-mono text-[#f4f1ea]">FAQPage</code> schema — committed atomically in 1 GitHub push.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-bold ${
                    liveFaqStatus?.twoSectionInstalled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {liveFaqStatus?.twoSectionInstalled
                    ? 'Two-Section Layout Active'
                    : 'Auto-Installs on First Publish'}
                </span>
                <button
                  type="button"
                  onClick={() => void loadLiveFaqStatus()}
                  disabled={loadingLiveFaq}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#f4f1ea] bg-[#1a1a1a] hover:bg-[#262626] border border-neutral-700 rounded-lg"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingLiveFaq ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <a
                  href="https://www.dreamclerk.com/faq"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#fc5d15] hover:underline"
                >
                  View /faq <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="px-6 py-3 bg-[#f4f1ea]/60 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                <span className="font-mono font-bold text-[#0a0a0a] whitespace-nowrap">
                  Section 2 Capacity: {liveFaqStatus?.webFaqs.length ?? 0} / {liveFaqStatus?.webFaqCap ?? 35}
                </span>
                <div className="flex-1 max-w-xs h-2 bg-[#0a0a0a]/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#fc5d15] transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((liveFaqStatus?.webFaqs.length ?? 0) / (liveFaqStatus?.webFaqCap ?? 35)) * 100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
              <span className="text-[11px] text-neutral-600">
                Extras beyond 35 automatically publish as standalone <code className="font-mono">/blog</code> Q&amp;A guides.
              </span>
            </div>

            {liveFaqStatus && liveFaqStatus.webFaqs.length > 0 && (
              <div className="divide-y divide-[#0a0a0a]/10 max-h-64 overflow-y-auto">
                {liveFaqStatus.webFaqs.map((wf) => (
                  <div key={wf.id} className="px-6 py-3 flex items-start justify-between gap-4 text-xs hover:bg-[#f4f1ea]/40">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="font-bold text-[#0a0a0a]">{wf.question}</div>
                      <div className="text-neutral-600 line-clamp-2">{wf.answer}</div>
                      <div className="text-[11px] font-mono text-neutral-500">
                        {wf.sourceType} · {wf.sourceReference} · {wf.internalLinks.length} link(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeletingWebFaq({ id: wf.id, question: wf.question })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 border border-red-200 rounded-md shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                  Reddit SERP Hijack + Google Trending Questions · Live on dreamclerk.com/faq ({existingFaqCount} total FAQs)
                </div>
                <h2 className="text-base font-bold text-[#0a0a0a] mt-0.5">
                  Auto-Generate Traffic-Pulling FAQs Connected to Dreamclerk
                </h2>
                <p className="text-xs text-neutral-600 mt-1 max-w-2xl">
                  Mines real present-day questions from <code className="font-mono">r/developersIndia</code>,{' '}
                  <code className="font-mono">r/Btechtards</code>,{' '}
                  <code className="font-mono">r/Indian_Academia</code>, and Google Autocomplete, writes
                  direct honest answers referencing Dreamclerk + internal links, and publishes cleanly into Section 2 of{' '}
                  <code className="font-mono">/faq</code> (1 atomic GitHub commit) and Supabase Blog Hub.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-7">
                <label className="block text-xs font-bold text-[#0a0a0a] mb-1">
                  Topic / Question Cluster to Mine (Reddit + Google + Platform)
                </label>
                <input
                  type="text"
                  value={faqTopic}
                  onChange={(e) => setFaqTopic(e.target.value)}
                  placeholder="e.g. online internships india, fresher portfolio, certificate verification"
                  className="w-full px-3.5 py-2 text-xs bg-[#f4f1ea]/60 border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-[#0a0a0a] mb-1">FAQs to Generate</label>
                <select
                  value={faqCount}
                  onChange={(e) => setFaqCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono bg-[#f4f1ea]/60 border border-[#0a0a0a]/20 rounded-lg"
                >
                  <option value={4}>4 FAQs</option>
                  <option value={6}>6 FAQs</option>
                  <option value={8}>8 FAQs</option>
                  <option value={10}>10 FAQs</option>
                </select>
              </div>
              <div className="md:col-span-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleGenerateFaqs()}
                  disabled={generatingFaqs}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {generatingFaqs ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {generatingFaqs ? 'Mining...' : 'Mine & Generate FAQs'}
                </button>
                {generatingFaqs && (
                  <button
                    type="button"
                    onClick={() => void handleStopRunning()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            {signalsUsed.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10 space-y-1.5">
                <div className="text-[11px] font-mono uppercase font-bold text-neutral-600">
                  Live Reddit &amp; Google Signals Mined ({signalsUsed.length})
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-700">
                  {signalsUsed.slice(0, 6).map((sig, i) => (
                    <a
                      key={i}
                      href={sig.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline inline-flex items-center gap-1"
                    >
                      <span className="font-mono text-[#b8430d]">[{sig.reference}]</span>
                      <span className="truncate max-w-[260px]">{sig.question}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>

          {generatedFaqs.length > 0 && (
            <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
              <div className="px-6 py-4 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold">
                    Generated FAQs Ready to Push Live ({selectedFaqIds.length} / {generatedFaqs.length} selected)
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 mt-1.5 text-xs text-[#d6d2c9]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pushToFaqPage}
                        onChange={(e) => setPushToFaqPage(e.target.checked)}
                        className="accent-[#fc5d15]"
                      />
                      <span>Add to Section 2 of dreamclerk.com/faq (1 atomic GitHub commit, 35-FAQ cap)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={publishBlogHub}
                        onChange={(e) => setPublishBlogHub(e.target.checked)}
                        className="accent-[#fc5d15]"
                      />
                      <span>Also publish internally-linked Q&amp;A Blog Guide (Supabase)</span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePublishFaqs()}
                    disabled={publishingFaqs || selectedFaqIds.length === 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {publishingFaqs ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {publishingFaqs ? 'Publishing FAQs...' : 'Push Selected FAQs Live'}
                  </button>
                  {publishingFaqs && (
                    <button
                      type="button"
                      onClick={() => void handleStopRunning()}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </button>
                  )}
                  {faqSchemaJsonLd && (
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(faqSchemaJsonLd);
                        setCopiedSchema(true);
                        setTimeout(() => setCopiedSchema(false), 2000);
                        onNotify('success', 'Copied FAQPage JSON-LD schema');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#f4f1ea] bg-[#171717] border border-neutral-700 rounded-lg"
                    >
                      {copiedSchema ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedSchema ? 'Copied JSON-LD' : 'Copy FAQ Schema'}
                    </button>
                  )}
                </div>
              </div>

              {faqPublishResult && (
                <div className="px-6 py-3.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-950 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{faqPublishResult.message}</span>
                  </div>
                  <div className="flex flex-wrap gap-4 pt-0.5">
                    {faqPublishResult.blogPublishedUrl && (
                      <a
                        href={faqPublishResult.blogPublishedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold underline"
                      >
                        Open Live Q&amp;A Blog Post <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {faqPublishResult.githubCommitted?.map((c) => (
                      <a
                        key={c.path}
                        href={c.commitUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold underline"
                      >
                        Committed {c.path} <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                  {faqPublishResult.githubSkippedReason && (
                    <div className="text-[11px] text-amber-800">{faqPublishResult.githubSkippedReason}</div>
                  )}
                </div>
              )}

              <div className="divide-y divide-[#0a0a0a]/10">
                {generatedFaqs.map((item) => {
                  const checked = selectedFaqIds.includes(item.id);
                  return (
                    <div key={item.id} className="p-5 space-y-2">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedFaqIds((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((id) => id !== item.id)
                            )
                          }
                          className="mt-1 accent-[#fc5d15]"
                        />
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span className="font-bold text-[#b8430d]">{item.sourceType}</span>
                            <span className="text-neutral-500">· {item.sourceReference}</span>
                            <span className="text-neutral-400">· {item.category}</span>
                          </div>
                          <div className="text-sm font-bold text-[#0a0a0a]">{item.question}</div>
                          <p className="text-xs text-neutral-700 leading-relaxed">{item.answer}</p>
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                            <span className="font-semibold text-neutral-500">Internal Links:</span>
                            {item.internalLinks.map((lnk, idx) => (
                              <a
                                key={idx}
                                href={`https://www.dreamclerk.com${lnk.href}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-[#0a0a0a] bg-[#f4f1ea] px-2 py-0.5 rounded border border-[#0a0a0a]/12 hover:border-[#fc5d15]"
                              >
                                {lnk.anchor} &rarr; {lnk.href}
                              </a>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: INTERNAL LINK BOOSTER */}
      {subTab === 'links' && (
        <div className="space-y-6">
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 bg-[#f4f1ea] border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                  Internal Link Graph &amp; Money-Page Traffic Booster
                </div>
                <h2 className="text-base font-bold text-[#0a0a0a] mt-0.5">
                  Auto-Inject Dreamclerk Internal Links Across Published Posts
                </h2>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Finds live blog posts with fewer than 4 internal links or missing links to{' '}
                  <code className="font-mono">/internship-tracks</code>, <code className="font-mono">/how</code>,{' '}
                  <code className="font-mono">/verify</code>, <code className="font-mono">/faq</code>, and city tracks — and adds contextual links automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleBoostInternalLinks()}
                  disabled={boostingLinks || loadingLinkAudit || (linkAudit?.underLinkedCount || 0) === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {boostingLinks ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Zap className="w-3.5 h-3.5" />
                  )}
                  {boostingLinks
                    ? 'Injecting Links...'
                    : `Auto-Boost Under-Linked Posts (${linkAudit?.underLinkedCount ?? 0})`}
                </button>
                {boostingLinks && (
                  <button
                    type="button"
                    onClick={() => void handleStopRunning()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadLinkAudit()}
                  disabled={loadingLinkAudit}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingLinkAudit ? 'animate-spin' : ''}`} />
                  Refresh Audit
                </button>
              </div>
            </div>

            {boostResult && (
              <div className="px-6 py-3.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-950 font-semibold">
                {boostResult.message}
              </div>
            )}

            {linkAudit && (
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Published Blog Posts Audited</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {linkAudit.totalPublished}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Under-Linked (&lt;4 Links / No Money Page)</div>
                    <div
                      className={`text-lg font-bold mt-0.5 ${
                        linkAudit.underLinkedCount > 0 ? 'text-[#b8430d]' : 'text-emerald-700'
                      }`}
                    >
                      {linkAudit.underLinkedCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                    <div className="text-neutral-500 font-sans">Target Money Pages &amp; City Hubs</div>
                    <div className="text-lg font-bold text-[#0a0a0a] mt-0.5">
                      {linkAudit.moneyPages.length}
                    </div>
                  </div>
                </div>

                <div className="border border-[#0a0a0a]/12 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f4f1ea] text-[11px] font-mono uppercase text-neutral-600 sticky top-0">
                        <tr>
                          <th className="px-4 py-2.5">Live Blog Post</th>
                          <th className="px-3 py-2.5">Internal Links</th>
                          <th className="px-3 py-2.5">Money Pages Linked</th>
                          <th className="px-4 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#0a0a0a]/10">
                        {linkAudit.posts.map((post) => (
                          <tr key={post.slug} className="hover:bg-[#f4f1ea]/50">
                            <td className="px-4 py-2.5 max-w-md">
                              <a
                                href={post.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#0a0a0a] hover:underline block truncate"
                              >
                                {post.title}
                              </a>
                              <span className="font-mono text-[11px] text-neutral-500">
                                /blog/{post.slug}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums font-bold">
                              {post.internalLinkCount}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px]">
                              {post.hasMoneyPageLink ? (
                                <span className="text-emerald-700 font-semibold">Yes</span>
                              ) : (
                                <span className="text-[#b8430d] font-semibold">Missing</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              {post.needsBoost ? (
                                <button
                                  type="button"
                                  disabled={boostingLinks}
                                  onClick={() => void handleBoostInternalLinks([post.slug])}
                                  className="px-2.5 py-1 text-[11px] font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-md transition-colors"
                                >
                                  Inject Links
                                </button>
                              ) : (
                                <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                                  Optimized
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
      <ConfirmModal
        open={Boolean(deletingWebFaq)}
        title="Remove Question from dreamclerk.com/faq?"
        description="This removes the selected internet question from Section 2 (src/data/webQuestionsFaq.ts) on GitHub and pings IndexNow. Your 12 core Dreamclerk Platform FAQs remain untouched."
        details={deletingWebFaq ? [deletingWebFaq.question] : []}
        confirmLabel="Remove from /faq"
        destructive
        busy={deleteWebFaqBusy}
        onConfirm={() => void handleConfirmDeleteWebFaq()}
        onCancel={() => {
          if (!deleteWebFaqBusy) setDeletingWebFaq(null);
        }}
      />
    </div>
  );
};
