import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { SiteProfile, StudioSeedTopic } from '../types';
import { downloadTextFile, normalizeDomain } from '../lib/seoUtils';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import {
  AppliedSeoChangesPreviewCard,
  SeoPatchPreviewModal,
  loadLastAppliedSeoPreview,
  saveLastAppliedSeoPreview,
  useSeoDesignGuardrail,
  type AppliedSeoChangeSnapshot,
  type CommitPreviewResponse,
  type PushDeliveryMode,
  type StagedPreviewResponse,
} from './SeoDesignGuardrailModal';
import {
  FindingAlternativesDrawer,
  SeoSkillChatPanel,
  type SeoSkillAlternative,
  type SeoSkillAuditContext,
} from './SeoSkillAdvisorPanel';

type ClaudeSeoCommandId =
  | 'audit'
  | 'geo'
  | 'agentic'
  | 'schema'
  | 'content'
  | 'technical'
  | 'sxo'
  | 'competitor-pages';

interface ClaudeSeoFinding {
  pillar: string;
  priority: string;
  severity: string;
  title: string;
  evidence: string;
  recommendation: string;
  verificationCheck: string;
}

interface ClaudeSeoPhase {
  phase: string;
  timeframe: string;
  items: string[];
}

interface ClaudeSeoOpportunity {
  title: string;
  primaryKeyword: string;
  secondaryKeywords?: string[];
  angle: string;
}

interface ClaudeSeoResult {
  command: ClaudeSeoCommandId;
  targetUrl: string;
  origin: string;
  healthScore: number;
  grade: string;
  businessType: string;
  executiveSummary: string;
  pillars: {
    technical: number;
    content: number;
    onPage: number;
    schema: number;
    performance: number;
    aiSearch: number;
    images: number;
  };
  weights: {
    technical: number;
    content: number;
    onPage: number;
    schema: number;
    performance: number;
    aiSearch: number;
    images: number;
  };
  whatWorks: string[];
  findings: ClaudeSeoFinding[];
  actionPlan: ClaudeSeoPhase[];
  telemetry: {
    httpStatus: number;
    ttfbMs: number;
    htmlBytes: number;
    ssrWordCount: number;
    isLikelySpaShell: boolean;
    securityHeadersPassed: number;
    secHeaders: Record<string, boolean>;
    jsonLdCount: number;
    schemaTypesFound: string[];
    deprecatedSchemasFound: Array<{ type: string; note: string }>;
    robotsOk: boolean;
    hasSitemapInRobots: boolean;
    hasContentSignal: boolean;
    aiBotPolicies: Record<string, string>;
    llmsValid: boolean;
    llmsStatus: number;
    llmsLooksLikeHtml: boolean;
    realHttp404: boolean;
    notFoundProbeStatus: number;
    totalImages: number;
    imagesMissingAlt: number;
  };
  artifacts: {
    llmsTxtDraft: string;
    robotsTxtDraft: string;
    schemaJsonLdDraft: string;
    markdownReport: string;
  };
  contentOpportunities: ClaudeSeoOpportunity[];
  provider?: string;
  auditedAt: string;
}

interface ClaudeSeoSkillViewProps {
  site: SiteProfile | null;
  onSendToStudio: (seed: StudioSeedTopic) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const COMMANDS: Array<{
  id: ClaudeSeoCommandId;
  cmd: string;
  label: string;
  desc: string;
}> = [
  {
    id: 'audit',
    cmd: '/seo audit',
    label: 'Full 7-Pillar Audit',
    desc: 'Weighted 0-100 health score across Technical, E-E-A-T, On-Page, Schema, CWV, GEO/Agentic & Images',
  },
  {
    id: 'geo',
    cmd: '/seo geo',
    label: 'AI Overviews & GEO',
    desc: 'Citability blocks, AI crawler policy (GPTBot/ClaudeBot/PerplexityBot), and llms.txt readiness',
  },
  {
    id: 'agentic',
    cmd: '/seo agentic',
    label: 'Agentic Readiness',
    desc: 'P0/P1 agent browsing checks: SSR without JS, real HTTP 404, Content-Signal, and llms.txt',
  },
  {
    id: 'schema',
    cmd: '/seo schema',
    label: '2026 Schema Policy',
    desc: 'JSON-LD validation, deprecated type flags (HowTo/CourseInfo), and valid @graph generation',
  },
  {
    id: 'content',
    cmd: '/seo content',
    label: 'E-E-A-T & Content',
    desc: 'Experience, Expertise, Authoritativeness, Trustworthiness & Google Who/How/Why helpfulness',
  },
  {
    id: 'technical',
    cmd: '/seo technical',
    label: 'Technical SEO',
    desc: '9-category crawlability, canonicals, security headers (HSTS/CSP), TTFB, and SPA gap audit',
  },
  {
    id: 'sxo',
    cmd: '/seo sxo',
    label: 'Search Experience',
    desc: 'Search-intent match, student & recruiter persona conversion friction, and proof-of-work clarity',
  },
  {
    id: 'competitor-pages',
    cmd: '/seo competitor-pages',
    label: 'Competitor Pages',
    desc: 'High-converting Dreamclerk vs Internshala/Forage/Coursera comparison page blueprints',
  },
];

const DREAMCLERK_ROUTES = [
  { label: 'Homepage /', path: '/' },
  { label: '/internship-tracks', path: '/internship-tracks' },
  { label: '/for-companies', path: '/for-companies' },
  { label: '/how', path: '/how' },
  { label: '/blog', path: '/blog' },
];

export const ClaudeSeoSkillView: React.FC<ClaudeSeoSkillViewProps> = ({
  site,
  onSendToStudio,
  onNotify,
}) => {
  const baseOrigin = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const [command, setCommand] = useState<ClaudeSeoCommandId>('audit');
  const [targetUrl, setTargetUrl] = useState(baseOrigin);
  const [customTopic, setCustomTopic] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ClaudeSeoResult | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('All');
  const [activeArtifact, setActiveArtifact] = useState<'llms' | 'robots' | 'schema' | 'report'>(
    'llms'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pushingToGithub, setPushingToGithub] = useState(false);
  const [fixingFindingIdx, setFixingFindingIdx] = useState<number | null>(null);
  const [pushingArtifact, setPushingArtifact] = useState<string | null>(null);
  const [selectedFindingIdxs, setSelectedFindingIdxs] = useState<number[]>([]);
  const [includeLlmsArtifact, setIncludeLlmsArtifact] = useState(true);
  const [includeRobotsArtifact, setIncludeRobotsArtifact] = useState(true);
  const [includeSchemaArtifact, setIncludeSchemaArtifact] = useState(true);
  const [includeHeadersAndSitemap, setIncludeHeadersAndSitemap] = useState(true);
  const [committedFindingResults, setCommittedFindingResults] = useState<
    Record<
      number,
      {
        ok: boolean;
        committed: boolean;
        message: string;
        files?: Array<{ path: string; commitUrl: string }>;
      }
    >
  >({});
  const [githubPushResult, setGithubPushResult] = useState<{
    error?: string;
    message?: string;
    committedFiles?: Array<{ path: string; commitUrl: string }>;
    structuralChanges?: string[];
  } | null>(null);
  const [openAdvisorFindingIdx, setOpenAdvisorFindingIdx] = useState<number | null>(null);
  const [applyingAlternative, setApplyingAlternative] = useState(false);

  const { safetyMode } = useSeoDesignGuardrail();
  const cacheKey = `dreamclerk_claude_seo_v2_${command}_${targetUrl}`;

  const runSkill = useCallback(
    async (
      cmdOverride?: ClaudeSeoCommandId,
      urlOverride?: string,
      topicOverride?: string,
      skipCache = false
    ) => {
      const nextCmd = cmdOverride ?? command;
      const nextUrl = (urlOverride ?? targetUrl).trim() || baseOrigin;
      const nextTopic = (topicOverride ?? customTopic).trim();
      const key = `dreamclerk_claude_seo_v2_${nextCmd}_${nextUrl}`;

      if (!skipCache && !nextTopic) {
        try {
          const cached = sessionStorage.getItem(key);
          if (cached) {
            const parsed = JSON.parse(cached) as ClaudeSeoResult;
            if (parsed?.healthScore !== undefined) {
              setResult(parsed);
              return;
            }
          }
        } catch {
          // ignore storage errors
        }
      }

      setRunning(true);
      try {
        const res = await apiFetch('/api/seo/claude-skill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            command: nextCmd,
            targetUrl: nextUrl,
            domain: baseOrigin,
            brandName: site?.brandName || 'Dreamclerk',
            topic: nextTopic,
            safetyMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Claude-SEO skill execution failed.');
        }
        setResult(data as ClaudeSeoResult);
        try {
          sessionStorage.setItem(key, JSON.stringify(data));
        } catch {
          // ignore
        }
        onNotify(
          'success',
          `Completed /seo ${nextCmd}`,
          `SEO Health Score: ${data.healthScore}/100 (Grade ${data.grade}) on ${data.targetUrl}`
        );
      } catch (err) {
        onNotify(
          'error',
          'Claude-SEO skill run failed',
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setRunning(false);
      }
    },
    [baseOrigin, command, customTopic, onNotify, safetyMode, site?.brandName, targetUrl]
  );

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as ClaudeSeoResult;
        if (parsed?.healthScore !== undefined) {
          setResult(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [cacheKey]);

  useEffect(() => {
    if (!result) {
      setSelectedFindingIdxs([]);
      setCommittedFindingResults({});
      return;
    }
    setSelectedFindingIdxs(result.findings.map((_, i) => i));
    setCommittedFindingResults({});
    setGithubPushResult(null);
  }, [result]);

  const indexedFindings = useMemo(() => {
    if (!result) return [];
    const all = result.findings
      .map((finding, origIdx) => ({ finding, origIdx }))
      .filter(({ origIdx }) => !committedFindingResults[origIdx]?.committed);
    if (severityFilter === 'All') return all;
    return all.filter(
      ({ finding }) => finding.severity.toLowerCase() === severityFilter.toLowerCase()
    );
  }, [result, severityFilter, committedFindingResults]);

  const pillarRows = useMemo(() => {
    if (!result) return [];
    return [
      { key: 'technical', label: 'Technical SEO', weight: result.weights.technical, score: result.pillars.technical },
      { key: 'content', label: 'Content Quality & E-E-A-T', weight: result.weights.content, score: result.pillars.content },
      { key: 'onPage', label: 'On-Page SEO', weight: result.weights.onPage, score: result.pillars.onPage },
      { key: 'schema', label: 'Schema / Structured Data', weight: result.weights.schema, score: result.pillars.schema },
      { key: 'performance', label: 'Performance (CWV)', weight: result.weights.performance, score: result.pillars.performance },
      { key: 'aiSearch', label: 'AI Search (GEO + Agentic)', weight: result.weights.aiSearch, score: result.pillars.aiSearch },
      { key: 'images', label: 'Images & Media', weight: result.weights.images, score: result.pillars.images },
    ];
  }, [result]);

  const activeCommandMeta = COMMANDS.find((c) => c.id === command) || COMMANDS[0];

  const activeArtifactContent = useMemo(() => {
    if (!result) return '';
    if (activeArtifact === 'llms') return result.artifacts.llmsTxtDraft;
    if (activeArtifact === 'robots') return result.artifacts.robotsTxtDraft;
    if (activeArtifact === 'schema') return result.artifacts.schemaJsonLdDraft;
    return result.artifacts.markdownReport;
  }, [activeArtifact, result]);

  const handleCopyText = async (label: string, text: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1800);
    onNotify('success', `Copied ${label} to clipboard`);
  };

  const toggleFindingSelection = (origIdx: number) => {
    setSelectedFindingIdxs((prev) =>
      prev.includes(origIdx) ? prev.filter((i) => i !== origIdx) : [...prev, origIdx]
    );
  };

  const [stagedPreview, setStagedPreview] = useState<StagedPreviewResponse | null>(null);
  const [committingPreview, setCommittingPreview] = useState(false);
  const [lastAppliedPreview, setLastAppliedPreview] = useState<AppliedSeoChangeSnapshot | null>(
    () => loadLastAppliedSeoPreview()
  );
  const [inspectAppliedModal, setInspectAppliedModal] = useState(false);
  const [pendingPushContext, setPendingPushContext] = useState<{
    kind: 'single' | 'artifact' | 'batch';
    origIdx?: number;
    title?: string;
    selectedIdxs?: number[];
  } | null>(null);

  const handleConfirmStagedPush = async (opts: {
    patchToken: string;
    selectedPaths: string[];
    deliveryMode: PushDeliveryMode;
  }) => {
    setCommittingPreview(true);
    try {
      const res = await apiFetch('/api/seo-skills/commit-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patchToken: opts.patchToken,
          selectedPaths: opts.selectedPaths,
          deliveryMode: opts.deliveryMode,
          publishUnpublished: false,
          installGithubCron: false,
        }),
      });
      const parsed = await parseJsonSafe<CommitPreviewResponse>(res);
      const data = parsed.data;
      if (!res.ok || !data) {
        const msg = data?.error || parsed.rawSnippet || `GitHub commit failed (HTTP ${res.status}).`;
        if (res.status === 410) {
          setStagedPreview(null);
          setPendingPushContext(null);
        }
        if (pendingPushContext?.kind === 'single' && pendingPushContext.origIdx !== undefined) {
          const idx = pendingPushContext.origIdx;
          setCommittedFindingResults((prev) => ({
            ...prev,
            [idx]: { ok: false, committed: false, message: msg },
          }));
        } else {
          setGithubPushResult({ error: msg });
        }
        onNotify('error', res.status === 410 ? 'Diff preview expired' : 'GitHub push failed', msg);
        return;
      }

      const files = data.committedFiles || [];
      const count = files.length;
      const didCommitOrPr = count > 0 || Boolean(data.prUrl);
      const activeSnapshotSource = stagedPreview;
      setStagedPreview(null);
      setGithubPushResult(data);

      if (didCommitOrPr && activeSnapshotSource) {
        const committedPathSet = new Set(
          files.length > 0 ? files.map((f) => f.path) : opts.selectedPaths
        );
        const appliedFiles = activeSnapshotSource.files.filter((f) => committedPathSet.has(f.path));
        if (appliedFiles.length > 0) {
          const snapshot: AppliedSeoChangeSnapshot = {
            id: `applied_${Date.now().toString(36)}`,
            appliedAt: new Date().toISOString(),
            skillLabel: activeSnapshotSource.skillLabel,
            repo: activeSnapshotSource.repo,
            branch: activeSnapshotSource.branch,
            mode: activeSnapshotSource.mode,
            deliveryMode: opts.deliveryMode,
            commitUrl: data.commitUrl,
            prUrl: data.prUrl,
            designFingerprint: activeSnapshotSource.designFingerprint,
            files: appliedFiles,
            blockedEdits: activeSnapshotSource.blockedEdits,
          };
          setLastAppliedPreview(snapshot);
          saveLastAppliedSeoPreview(snapshot);
        }
      }

      // Immediately remove solved findings from UI and sessionStorage so already-solved items never stay displayed
      if (didCommitOrPr && result) {
        let solvedIdxSet: Set<number> | null = null;
        if (pendingPushContext?.kind === 'single' && pendingPushContext.origIdx !== undefined) {
          solvedIdxSet = new Set([pendingPushContext.origIdx]);
        } else if (pendingPushContext?.kind === 'batch' && pendingPushContext.selectedIdxs?.length) {
          solvedIdxSet = new Set(pendingPushContext.selectedIdxs);
        }
        if (solvedIdxSet && solvedIdxSet.size > 0) {
          const updatedFindings = result.findings.filter((_, idx) => !solvedIdxSet!.has(idx));
          const updatedResult: ClaudeSeoResult = { ...result, findings: updatedFindings };
          setResult(updatedResult);
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(updatedResult));
          } catch {
            // ignore storage errors
          }
        }
      }

      if (opts.deliveryMode === 'pull_request' && data.prUrl) {
        onNotify(
          'success',
          `Opened Preview Pull Request (${count} file${count === 1 ? '' : 's'})`,
          data.message
        );
      } else if (count > 0) {
        onNotify(
          'success',
          `Committed ${count} design-locked Claude-SEO file(s)!`,
          data.message
        );
      } else {
        onNotify('info', 'No new GitHub diffs pushed', data.message);
      }
      setPendingPushContext(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGithubPushResult({ error: msg });
      onNotify('error', 'GitHub push failed', msg);
    } finally {
      setCommittingPreview(false);
    }
  };

  const handlePushSingleFinding = async (finding: ClaudeSeoFinding, origIdx: number) => {
    if (!result) return;
    setFixingFindingIdx(origIdx);
    try {
      const findingText = `${finding.pillar} ${finding.title} ${finding.recommendation}`.toLowerCase();
      const wantsLlms = /llms\.txt/i.test(findingText) && Boolean(result.artifacts.llmsTxtDraft);
      const wantsRobots = /robots\.txt|content-signal|gptbot|claudebot|perplexitybot|ai crawler/i.test(findingText);
      const wantsSchema = /schema|json-ld|@graph|structured data/i.test(findingText) && Boolean(result.artifacts.schemaJsonLdDraft);
      const wantsStructural = /header|hsts|csp|footer|internal link|schema|json-ld/i.test(findingText);

      const res = await apiFetch('/api/seo-skills/preview-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixStructuralSeo: wantsStructural,
          fixIndexingAndSitemap: /sitemap|indexnow|noindex|404/i.test(findingText),
          fixRobotsAndLlms: wantsRobots && !result.artifacts.robotsTxtDraft,
          publishUnpublished: false,
          targetUrl: result.targetUrl,
          skillLabel: `Claude-SEO Fix: ${finding.title.slice(0, 60)}`,
          safetyMode,
          auditFixes: [
            {
              priority: finding.priority,
              area: finding.pillar,
              title: finding.title,
              evidence: finding.evidence,
              recommendation: finding.recommendation,
              verificationCheck: finding.verificationCheck,
            },
          ],
          artifacts:
            wantsLlms || wantsRobots || wantsSchema
              ? {
                  ...(wantsRobots && result.artifacts.robotsTxtDraft
                    ? { robotsTxtDraft: result.artifacts.robotsTxtDraft }
                    : {}),
                  ...(wantsLlms ? { llmsTxtDraft: result.artifacts.llmsTxtDraft } : {}),
                  ...(wantsSchema ? { schemaJsonLdDraft: result.artifacts.schemaJsonLdDraft } : {}),
                }
              : undefined,
        }),
      });
      const parsed = await parseJsonSafe<StagedPreviewResponse>(res);
      if (!res.ok || !parsed.data || !parsed.data.ok) {
        const msg = parsed.data?.error || parsed.rawSnippet || `Diff preview failed (HTTP ${res.status}).`;
        setCommittedFindingResults((prev) => ({
          ...prev,
          [origIdx]: { ok: false, committed: false, message: msg },
        }));
        onNotify('error', 'Individual fix preview failed', msg);
        return;
      }
      setPendingPushContext({ kind: 'single', origIdx, title: finding.title });
      setStagedPreview(parsed.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCommittedFindingResults((prev) => ({
        ...prev,
        [origIdx]: { ok: false, committed: false, message: msg },
      }));
      onNotify('error', 'Individual fix preview failed', msg);
    } finally {
      setFixingFindingIdx(null);
    }
  };

  const handleApplyAlternative = async (
    alt: SeoSkillAlternative,
    sourceFinding?: ClaudeSeoFinding,
    origIdx?: number
  ) => {
    if (!result) return;
    setApplyingAlternative(true);
    try {
      const wantsRewrite =
        alt.changeKind === 'title' ||
        alt.changeKind === 'meta_description' ||
        alt.changeKind === 'heading_or_copy';
      const fixTitle = sourceFinding
        ? `${sourceFinding.title} — ${alt.label}`
        : `Custom Wording: ${alt.label}`;
      const res = await apiFetch('/api/seo-skills/preview-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixStructuralSeo: alt.changeKind === 'technical_seo',
          fixIndexingAndSitemap: false,
          fixRobotsAndLlms: false,
          publishUnpublished: false,
          targetUrl: result.targetUrl,
          skillLabel: `Claude-SEO Custom Suggestion: ${alt.label}`,
          safetyMode,
          auditFixes: [
            {
              priority: sourceFinding?.priority || 'P1',
              area: sourceFinding?.pillar || alt.changeKind,
              title: fixTitle,
              evidence: sourceFinding?.evidence || alt.currentText || '',
              recommendation: `${alt.exactFix} Exact wording: "${alt.wording}"`,
              verificationCheck: sourceFinding?.verificationCheck || `Verify "${alt.wording}" appears cleanly.`,
            },
          ],
          auditRewrites: wantsRewrite
            ? [
                {
                  page: alt.targetPage || '/',
                  current: alt.currentText || '',
                  recommended: alt.wording,
                },
              ]
            : [],
        }),
      });
      const parsed = await parseJsonSafe<StagedPreviewResponse>(res);
      if (!res.ok || !parsed.data || !parsed.data.ok) {
        const msg = parsed.data?.error || parsed.rawSnippet || `Diff preview failed (HTTP ${res.status}).`;
        onNotify('error', 'Could not preview alternative suggestion', msg);
        return;
      }
      setPendingPushContext(
        origIdx !== undefined
          ? { kind: 'single', origIdx, title: sourceFinding?.title || fixTitle }
          : { kind: 'artifact', title: fixTitle }
      );
      setStagedPreview(parsed.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onNotify('error', 'Could not preview alternative suggestion', msg);
    } finally {
      setApplyingAlternative(false);
    }
  };

  const handlePushSingleArtifact = async (artifactType: 'llms' | 'robots' | 'schema') => {
    if (!result) return;
    setPushingArtifact(artifactType);
    try {
      const artifactsPayload: Record<string, string> = {};
      let label = '';
      if (artifactType === 'llms') {
        artifactsPayload.llmsTxtDraft = result.artifacts.llmsTxtDraft;
        label = '/llms.txt';
      } else if (artifactType === 'robots') {
        artifactsPayload.robotsTxtDraft = result.artifacts.robotsTxtDraft;
        label = '/robots.txt';
      } else {
        artifactsPayload.schemaJsonLdDraft = result.artifacts.schemaJsonLdDraft;
        label = '2026 Schema JSON-LD';
      }
      const res = await apiFetch('/api/seo-skills/preview-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixStructuralSeo: false,
          fixIndexingAndSitemap: false,
          fixRobotsAndLlms: false,
          publishUnpublished: false,
          targetUrl: result.targetUrl,
          skillLabel: `Claude-SEO Artifact (${label})`,
          safetyMode,
          auditFixes: [],
          artifacts: artifactsPayload,
        }),
      });
      const parsed = await parseJsonSafe<StagedPreviewResponse>(res);
      if (!res.ok || !parsed.data || !parsed.data.ok) {
        const msg = parsed.data?.error || parsed.rawSnippet || `Artifact preview failed (HTTP ${res.status}).`;
        setGithubPushResult({ error: msg });
        onNotify('error', `Failed to preview ${label}`, msg);
        return;
      }
      setPendingPushContext({ kind: 'artifact', title: label });
      setStagedPreview(parsed.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGithubPushResult({ error: msg });
      onNotify('error', 'Artifact preview failed', msg);
    } finally {
      setPushingArtifact(null);
    }
  };

  const handlePushAuditToGithub = async () => {
    if (!result) return;
    const pickedFindings = result.findings.filter((_, idx) => selectedFindingIdxs.includes(idx));
    const hasAnyArtifact =
      (includeRobotsArtifact && Boolean(result.artifacts.robotsTxtDraft)) ||
      (includeLlmsArtifact && Boolean(result.artifacts.llmsTxtDraft)) ||
      (includeSchemaArtifact && Boolean(result.artifacts.schemaJsonLdDraft));

    if (pickedFindings.length === 0 && !hasAnyArtifact && !includeHeadersAndSitemap) {
      onNotify('info', 'Select at least 1 finding or artifact to push together');
      return;
    }

    setPushingToGithub(true);
    setGithubPushResult(null);
    try {
      const res = await apiFetch('/api/seo-skills/preview-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fixStructuralSeo: includeHeadersAndSitemap,
          fixIndexingAndSitemap: includeHeadersAndSitemap,
          fixRobotsAndLlms: includeRobotsArtifact && !result.artifacts.robotsTxtDraft,
          publishUnpublished: false,
          targetUrl: result.targetUrl,
          skillLabel: `Claude-SEO /seo ${result.command} (${pickedFindings.length} fixes)`,
          safetyMode,
          auditFixes: pickedFindings.map((f) => ({
            priority: f.priority,
            area: f.pillar,
            title: f.title,
            evidence: f.evidence,
            recommendation: f.recommendation,
            verificationCheck: f.verificationCheck,
          })),
          artifacts: hasAnyArtifact
            ? {
                ...(includeRobotsArtifact && result.artifacts.robotsTxtDraft
                  ? { robotsTxtDraft: result.artifacts.robotsTxtDraft }
                  : {}),
                ...(includeLlmsArtifact && result.artifacts.llmsTxtDraft
                  ? { llmsTxtDraft: result.artifacts.llmsTxtDraft }
                  : {}),
                ...(includeSchemaArtifact && result.artifacts.schemaJsonLdDraft
                  ? { schemaJsonLdDraft: result.artifacts.schemaJsonLdDraft }
                  : {}),
              }
            : undefined,
        }),
      });
      const parsed = await parseJsonSafe<StagedPreviewResponse>(res);
      if (!res.ok || !parsed.data || !parsed.data.ok) {
        const msg = parsed.data?.error || parsed.rawSnippet || `Diff preview failed (HTTP ${res.status}).`;
        setGithubPushResult({ error: msg });
        onNotify('error', 'Could not prepare batch diff preview', msg);
        return;
      }
      setPendingPushContext({ kind: 'batch', selectedIdxs: [...selectedFindingIdxs] });
      setStagedPreview(parsed.data);
      onNotify(
        'info',
        `Batch diff preview ready (${parsed.data.files.length} file${parsed.data.files.length === 1 ? '' : 's'})`,
        parsed.data.blockedEdits.length > 0
          ? `${parsed.data.blockedEdits.length} unsafe layout/style edit(s) blocked automatically.`
          : 'Inspect exact line diffs before pushing to GitHub.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGithubPushResult({ error: msg });
      onNotify('error', 'Batch diff preview failed', msg);
    } finally {
      setPushingToGithub(false);
    }
  };

  const severityTextClass = (severity: string) => {
    const s = severity.toLowerCase();
    if (s === 'critical') return 'text-red-700 font-bold';
    if (s === 'high') return 'text-[#b8430d] font-bold';
    if (s === 'medium') return 'text-amber-700 font-semibold';
    return 'text-neutral-600 font-medium';
  };

  const scoreTextClass = (score: number) => {
    if (score >= 85) return 'text-emerald-700';
    if (score >= 65) return 'text-[#b8430d]';
    return 'text-red-700';
  };

  return (
    <div className="space-y-6">
      {/* Matte-Black Claude-SEO Command Console */}
      <section className="rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#1c1c1c] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5" />
              <span>Claude-SEO Skill Engine · AgriciDaniel/claude-seo v2.6 Methodology</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#f4f1ea] mt-1 tracking-tight">
              7-Pillar SEO, GEO, Agentic &amp; 2026 Schema Command Suite
            </h1>
            <p className="text-sm text-[#a8a49c] mt-1.5 leading-relaxed">
              Live SSRF-safe page crawler combined with Claude-SEO&apos;s weighted scoring engine
              (Technical 22%, Content/E-E-A-T 23%, On-Page 20%, Schema 10%, CWV 10%, AI Search 10%,
              Images 5%), AI crawler &amp; <code className="font-mono text-[#f4f1ea]">/llms.txt</code>{' '}
              diagnostics, and 4-phase roadmaps tailored to{' '}
              <span className="font-mono text-[#f4f1ea]">{baseOrigin.replace(/^https?:\/\//, '')}</span>.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void runSkill(command, targetUrl, customTopic, true)}
              disabled={running}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {running ? `Running /seo ${command}...` : `Run ${activeCommandMeta.cmd}`}
            </button>
          </div>
        </div>

        {/* 8 Claude-SEO Specialist Command Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {COMMANDS.map((item) => {
            const active = command === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCommand(item.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#1c1c1c] border-[#fc5d15] text-[#f4f1ea]'
                    : 'bg-[#141414] border-[#262626] text-[#a8a49c] hover:border-[#404040] hover:text-[#f4f1ea]'
                }`}
              >
                <div className="font-mono text-[11px] font-semibold text-[#fc5d15] truncate">
                  {item.cmd}
                </div>
                <div className="text-xs font-bold text-[#f4f1ea] mt-0.5 truncate">{item.label}</div>
              </button>
            );
          })}
        </div>

        {/* Target URL + Optional Focus Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSkill(command, targetUrl, customTopic, true);
          }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 pt-1"
        >
          <div className="lg:col-span-6">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#a8a49c] mb-1">
              Target URL
            </label>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://www.dreamclerk.com"
              className="w-full px-3.5 py-2.5 text-sm bg-[#f4f1ea] text-[#0a0a0a] border border-[#2a2a2a] rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#fc5d15]/40"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-mono uppercase tracking-wider text-[#a8a49c] mb-1">
              Optional Competitor / Focus Keyword
            </label>
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder={
                command === 'competitor-pages'
                  ? 'e.g., Dreamclerk vs Internshala vs Forage'
                  : 'e.g., online internship for college students India'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-[#141414] text-[#f4f1ea] placeholder:text-[#73706a] border border-[#2a2a2a] rounded-lg focus:outline-none focus:border-[#fc5d15]"
            />
          </div>

          <div className="lg:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={running}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Execute
            </button>
          </div>
        </form>

        {/* Quick Dreamclerk Route Selectors */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#a8a49c] font-mono text-[11px]">Quick route:</span>
          {DREAMCLERK_ROUTES.map((r) => {
            const fullUrl = r.path === '/' ? baseOrigin : `${baseOrigin}${r.path}`;
            return (
              <button
                key={r.path}
                type="button"
                onClick={() => setTargetUrl(fullUrl)}
                className={`px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors whitespace-nowrap ${
                  targetUrl === fullUrl
                    ? 'bg-[#fc5d15] text-[#0a0a0a] border-[#fc5d15] font-bold'
                    : 'bg-[#141414] text-[#d6d2c8] border-[#262626] hover:border-[#fc5d15]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
          <span className="text-[#73706a] text-[11px] ml-auto hidden sm:inline">
            {activeCommandMeta.desc}
          </span>
        </div>
      </section>

      {/* Initial Empty / Ready State before first execution */}
      {!result && !running && (
        <section className="rounded-xl border border-[#0a0a0a]/12 bg-white p-10 text-center space-y-4">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[#0a0a0a] text-[#fc5d15]">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0a0a0a]">
              Ready to run {activeCommandMeta.cmd} on {targetUrl}
            </h2>
            <p className="text-xs text-neutral-600 mt-1 max-w-xl mx-auto leading-relaxed">
              This engine crawls the live page, <code className="font-mono">/robots.txt</code>,{' '}
              <code className="font-mono">/llms.txt</code>, HTTP security headers, JSON-LD blocks,
              and a real 404 probe, then scores all 7 Claude-SEO weighted pillars and generates
              ready-to-deploy fixes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runSkill(command, targetUrl, customTopic, true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors"
          >
            <Zap className="w-4 h-4" />
            Launch {activeCommandMeta.cmd} Now
          </button>
        </section>
      )}

      {running && !result && (
        <section className="rounded-xl border border-[#0a0a0a]/12 bg-white p-12 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#fc5d15] mx-auto" />
          <div className="text-sm font-bold text-[#0a0a0a]">
            Executing {activeCommandMeta.cmd} against {targetUrl}...
          </div>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Probing live HTML, SSR text ratio, robots.txt AI crawler policies, /llms.txt, real HTTP
            404 response, security headers, and 2026 Schema.org compliance.
          </p>
        </section>
      )}

      {/* Results Dashboard */}
      {result && (
        <div className="space-y-6">
          {/* Top Health Score + Live Telemetry Strip */}
          <section className="grid grid-cols-1 lg:grid-cols-12 border border-[#0a0a0a]/12 rounded-xl bg-white overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-[#0a0a0a]/10">
            <div className="lg:col-span-4 p-6 bg-[#ece8de]/60 flex flex-col justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                  /seo {result.command} · {result.businessType}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span
                    className={`text-5xl font-extrabold font-mono tabular-nums tracking-tight ${scoreTextClass(
                      result.healthScore
                    )}`}
                  >
                    {result.healthScore}
                  </span>
                  <span className="text-sm font-mono text-neutral-500">/100</span>
                  <span className="ml-auto text-lg font-mono font-bold text-[#0a0a0a] px-2.5 py-0.5 border border-[#0a0a0a]/20 rounded-md bg-white">
                    Grade {result.grade}
                  </span>
                </div>
                <p className="mt-3 text-xs text-neutral-700 leading-relaxed">
                  {result.executiveSummary}
                </p>
              </div>

              <div className="pt-3 border-t border-[#0a0a0a]/10 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePushAuditToGithub()}
                  disabled={pushingToGithub || fixingFindingIdx !== null || pushingArtifact !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap disabled:opacity-60"
                >
                  {pushingToGithub ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  {pushingToGithub
                    ? 'Pushing Together...'
                    : `Push Together (${selectedFindingIdxs.length}/${result.findings.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(
                      `claude-seo-${result.command}-report.md`,
                      result.artifacts.markdownReport,
                      'text/markdown'
                    );
                    onNotify('success', 'Downloaded FULL-AUDIT-REPORT.md');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-[#1c1c1c] rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#fc5d15]" />
                  Download Report
                </button>
              </div>
              {githubPushResult && (
                <div
                  className={`p-3 rounded-lg text-[11px] space-y-1.5 border ${
                    githubPushResult.error
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <div className="font-semibold flex items-start gap-1.5">
                    {githubPushResult.error ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    )}
                    <span>{githubPushResult.error || githubPushResult.message}</span>
                  </div>
                  {githubPushResult.committedFiles && githubPushResult.committedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {githubPushResult.committedFiles.map((f) => (
                        <a
                          key={f.path}
                          href={f.commitUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#b8430d] hover:underline"
                        >
                          {f.path}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 7-Pillar Weighted Breakdown */}
            <div className="lg:col-span-8 p-6 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0a0a0a]">
                  Claude-SEO 7-Pillar Weighted Health Breakdown
                </h2>
                <span className="text-[11px] font-mono text-neutral-500">
                  Weights sum to 100%
                </span>
              </div>

              <div className="space-y-2.5">
                {pillarRows.map((row) => (
                  <div key={row.key} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <div className="col-span-5 sm:col-span-4 font-semibold text-[#0a0a0a] truncate">
                      {row.label}
                    </div>
                    <div className="col-span-2 sm:col-span-1 font-mono tabular-nums text-[11px] text-neutral-500">
                      {row.weight}%
                    </div>
                    <div className="col-span-3 sm:col-span-5 h-2 bg-[#ece8de] rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-[#fc5d15] transition-all duration-300"
                        style={{ width: `${Math.max(4, Math.min(100, row.score))}%` }}
                      />
                    </div>
                    <div
                      className={`col-span-2 text-right font-mono tabular-nums font-bold ${scoreTextClass(
                        row.score
                      )}`}
                    >
                      {row.score}/100
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Live Crawled Infrastructure Telemetry Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-[#0a0a0a]/12 rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#0a0a0a]/10 text-xs">
            <div className="p-4">
              <div className="text-[11px] text-neutral-500">HTTP · TTFB</div>
              <div className="mt-1 font-mono tabular-nums font-bold text-[#0a0a0a]">
                {result.telemetry.httpStatus || 'ERR'} · {result.telemetry.ttfbMs}ms
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {(result.telemetry.htmlBytes / 1024).toFixed(1)} KB HTML
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500">SSR vs SPA Shell</div>
              <div
                className={`mt-1 font-mono font-bold ${
                  result.telemetry.isLikelySpaShell ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {result.telemetry.isLikelySpaShell ? 'SPA Shell Risk' : 'SSR Content OK'}
              </div>
              <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                {result.telemetry.ssrWordCount} words raw
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500">Security Headers</div>
              <div className="mt-1 font-mono tabular-nums font-bold text-[#0a0a0a]">
                {result.telemetry.securityHeadersPassed}/5 passed
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                HSTS {result.telemetry.secHeaders.hsts ? 'OK' : 'Missing'} · CSP{' '}
                {result.telemetry.secHeaders.csp ? 'OK' : 'Missing'}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500">/llms.txt (AI Search)</div>
              <div
                className={`mt-1 font-mono font-bold ${
                  result.telemetry.llmsValid ? 'text-emerald-700' : 'text-[#b8430d]'
                }`}
              >
                {result.telemetry.llmsValid
                  ? 'Valid Markdown'
                  : result.telemetry.llmsLooksLikeHtml
                    ? 'SPA HTML Catch-All'
                    : `HTTP ${result.telemetry.llmsStatus || '404'}`}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">Draft ready below</div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500">Real HTTP 404 Check</div>
              <div
                className={`mt-1 font-mono font-bold ${
                  result.telemetry.realHttp404 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {result.telemetry.realHttp404
                  ? `Real ${result.telemetry.notFoundProbeStatus}`
                  : `Catch-All ${result.telemetry.notFoundProbeStatus}`}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">Agentic P1 check</div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-neutral-500">2026 Schema JSON-LD</div>
              <div className="mt-1 font-mono tabular-nums font-bold text-[#0a0a0a]">
                {result.telemetry.jsonLdCount} block{result.telemetry.jsonLdCount === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                {result.telemetry.schemaTypesFound.length > 0
                  ? result.telemetry.schemaTypesFound.join(', ')
                  : 'None detected'}
              </div>
            </div>
          </section>

          {/* AI Crawler Policy Matrix (robots.txt) + What Works */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 border border-[#0a0a0a]/12 rounded-xl bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#fc5d15]" />
                  AI Search &amp; Agent Crawler Policy (robots.txt)
                </h2>
                <span className="text-[11px] font-mono text-neutral-500">
                  Content-Signal: {result.telemetry.hasContentSignal ? 'Present' : 'Not configured'}
                </span>
              </div>
              <div className="divide-y divide-neutral-100 text-xs">
                {Object.entries(result.telemetry.aiBotPolicies).map(([bot, status]) => (
                  <div key={bot} className="py-2 flex items-center justify-between gap-3">
                    <span className="font-mono font-semibold text-[#0a0a0a]">{bot}</span>
                    <span
                      className={`font-mono text-[11px] ${
                        status.startsWith('Blocked')
                          ? 'text-red-700 font-bold'
                          : status.startsWith('Explicitly')
                            ? 'text-emerald-700 font-semibold'
                            : 'text-neutral-600'
                      }`}
                    >
                      {status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 border border-[#0a0a0a]/12 rounded-xl bg-white p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                Verified Strengths
              </h2>
              <ul className="space-y-2.5 text-xs text-neutral-700">
                {result.whatWorks.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-[#fc5d15] shrink-0">
                      0{idx + 1}.
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {lastAppliedPreview && (
            <AppliedSeoChangesPreviewCard
              snapshot={lastAppliedPreview}
              onOpenFullModal={() => setInspectAppliedModal(true)}
              onDismiss={() => {
                setLastAppliedPreview(null);
                saveLastAppliedSeoPreview(null);
              }}
            />
          )}

          {/* Prioritized Findings Table with Individual Fix + Together Atomic Push */}
          <section className="border border-[#0a0a0a]/12 rounded-xl bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0a0a0a]">
                  Prioritized Evidence-Backed Findings ({indexedFindings.length})
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Commit any single fix individually, or check multiple findings &amp; artifacts to push together in 1 atomic GitHub commit
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-[#ece8de] rounded-lg">
                {['All', 'Critical', 'High', 'Medium', 'Info'].map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      severityFilter === sev
                        ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                        : 'text-neutral-700 hover:text-[#0a0a0a]'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            {/* Together Atomic Push Control Bar */}
            <div className="px-6 py-3.5 bg-[#0a0a0a] text-[#f4f1ea] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-[#fc5d15]">
                    {selectedFindingIdxs.length}/{result.findings.length} Findings Selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedFindingIdxs(result.findings.map((_, i) => i))}
                    className="text-[11px] underline text-[#d6d2c8] hover:text-white"
                  >
                    Select All
                  </button>
                  <span className="text-neutral-600">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFindingIdxs([])}
                    className="text-[11px] underline text-[#d6d2c8] hover:text-white"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-[#d6d2c8]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeLlmsArtifact}
                      onChange={(e) => setIncludeLlmsArtifact(e.target.checked)}
                      className="accent-[#fc5d15]"
                    />
                    <span>/llms.txt</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeRobotsArtifact}
                      onChange={(e) => setIncludeRobotsArtifact(e.target.checked)}
                      className="accent-[#fc5d15]"
                    />
                    <span>/robots.txt</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSchemaArtifact}
                      onChange={(e) => setIncludeSchemaArtifact(e.target.checked)}
                      className="accent-[#fc5d15]"
                    />
                    <span>2026 Schema JSON-LD</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeHeadersAndSitemap}
                      onChange={(e) => setIncludeHeadersAndSitemap(e.target.checked)}
                      className="accent-[#fc5d15]"
                    />
                    <span>Cloudflare _headers + Sitemap</span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handlePushAuditToGithub()}
                disabled={pushingToGithub || fixingFindingIdx !== null || pushingArtifact !== null}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {pushingToGithub ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wrench className="w-4 h-4" />
                )}
                {pushingToGithub
                  ? 'Pushing Selected Together...'
                  : 'Push Selected Together (1 Atomic Commit)'}
              </button>
            </div>

            <div className="divide-y divide-neutral-200">
              {indexedFindings.length === 0 ? (
                <div className="p-6 flex items-center gap-3 text-sm text-[#0a0a0a]">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <div className="font-bold">All findings for this command are resolved.</div>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      Already-solved checks and committed fixes are automatically excluded from this list.
                    </p>
                  </div>
                </div>
              ) : (
                indexedFindings.map(({ finding: f, origIdx }) => {
                  const isSelected = selectedFindingIdxs.includes(origIdx);
                  const isFixingThis = fixingFindingIdx === origIdx;
                  const fixOutcome = committedFindingResults[origIdx];
                return (
                  <div
                    key={origIdx}
                    className={`p-5 transition-colors space-y-2.5 ${
                      isSelected ? 'bg-white hover:bg-[#f4f1ea]/50' : 'bg-neutral-50/60 opacity-80'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 flex-1 min-w-[240px]">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <label className="inline-flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleFindingSelection(origIdx)}
                              aria-label={`Select finding ${f.title}`}
                              className="w-4 h-4 accent-[#fc5d15] rounded"
                            />
                            <span className={`font-mono uppercase ${severityTextClass(f.severity)}`}>
                              {f.severity}
                            </span>
                          </label>
                          <span className="text-neutral-300" aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-[#0a0a0a]">{f.priority}</span>
                          <span className="text-neutral-300" aria-hidden="true">·</span>
                          <span className="font-semibold text-[#b8430d]">{f.pillar}</span>
                          {fixOutcome?.committed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Committed
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[#0a0a0a]">{f.title}</h3>
                      </div>

                      <div className="shrink-0 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenAdvisorFindingIdx((prev) => (prev === origIdx ? null : origIdx))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                            openAdvisorFindingIdx === origIdx
                              ? 'bg-[#fc5d15]/15 border-[#fc5d15] text-[#b8430d]'
                              : 'bg-[#f4f1ea] border-[#0a0a0a]/15 text-[#0a0a0a] hover:bg-[#ece8de]'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#fc5d15]" />
                          {openAdvisorFindingIdx === origIdx ? 'Hide Options' : 'Different Wording / Ask'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handlePushSingleFinding(f, origIdx)}
                          disabled={
                            isFixingThis ||
                            pushingToGithub ||
                            fixingFindingIdx !== null ||
                            pushingArtifact !== null ||
                            applyingAlternative
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {isFixingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wrench className="w-3.5 h-3.5" />
                          )}
                          {isFixingThis ? 'Fixing & Committing...' : 'Fix & Commit Now'}
                        </button>
                      </div>
                    </div>

                    {fixOutcome && (
                      <div
                        className={`px-3 py-2 rounded-lg text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
                          !fixOutcome.ok
                            ? 'bg-red-50 border-red-200 text-red-900'
                            : fixOutcome.committed
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                              : 'bg-neutral-100 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        <span className="font-medium">{fixOutcome.message}</span>
                        {fixOutcome.files && fixOutcome.files.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            {fixOutcome.files.map((file) => (
                              <a
                                key={file.path}
                                href={file.commitUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#b8430d] hover:underline"
                              >
                                {file.path}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-0.5 text-xs">
                      <div className="p-3 rounded-lg bg-[#f4f1ea] border border-[#0a0a0a]/10">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                          Observed Evidence
                        </div>
                        <p className="text-neutral-800 mt-1 leading-relaxed">{f.evidence}</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#ece8de]/70 border border-[#0a0a0a]/10">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
                          Actionable Fix
                        </div>
                        <p className="text-[#0a0a0a] mt-1 leading-relaxed">{f.recommendation}</p>
                      </div>
                      <div className="p-3 rounded-lg bg-white border border-[#0a0a0a]/10">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 font-semibold">
                          How to Verify
                        </div>
                        <p className="text-neutral-700 mt-1 leading-relaxed">{f.verificationCheck}</p>
                      </div>
                    </div>

                    {openAdvisorFindingIdx === origIdx && (
                      <FindingAlternativesDrawer
                        engine="claude-seo"
                        skillLabel={`claude-seo /${result.command}`}
                        targetUrl={result.targetUrl}
                        finding={{
                          title: f.title,
                          pillar: f.pillar,
                          severity: f.severity,
                          priority: f.priority,
                          evidence: f.evidence,
                          recommendation: f.recommendation,
                        }}
                        auditContext={{
                          score: result.healthScore,
                          summary: result.executiveSummary,
                          telemetrySummary: `HTTP ${result.telemetry.httpStatus}, SSR words: ${result.telemetry.ssrWordCount}, Schema blocks: ${result.telemetry.jsonLdCount}, llms.txt: ${result.telemetry.llmsValid ? 'valid' : 'missing'}`,
                        }}
                        busy={applyingAlternative || fixingFindingIdx !== null || pushingToGithub}
                        onApplyAlternative={(alt) => void handleApplyAlternative(alt, f, origIdx)}
                        onClose={() => setOpenAdvisorFindingIdx(null)}
                      />
                    )}
                  </div>
                );
              }))}
            </div>
          </section>

          {/* Interactive Ask This SEO Skill Panel */}
          <SeoSkillChatPanel
            key={`${result.command}-${result.targetUrl}`}
            engine="claude-seo"
            skillLabel={`AgriciDaniel/claude-seo /${result.command}`}
            targetUrl={result.targetUrl}
            auditContext={
              {
                score: result.healthScore,
                summary: result.executiveSummary,
                telemetrySummary: `HTTP ${result.telemetry.httpStatus}, TTFB ${result.telemetry.ttfbMs}ms, SSR words ${result.telemetry.ssrWordCount}, Security Headers ${result.telemetry.securityHeadersPassed}/5, JSON-LD ${result.telemetry.jsonLdCount}, llms.txt ${result.telemetry.llmsValid ? 'valid' : 'missing'}`,
                findingsSummary: result.findings.map((f) => ({
                  title: f.title,
                  priority: f.priority,
                  severity: f.severity,
                  fix: f.recommendation,
                })),
              } satisfies SeoSkillAuditContext
            }
            busy={applyingAlternative || pushingToGithub || fixingFindingIdx !== null}
            onApplyAlternative={(alt) => void handleApplyAlternative(alt)}
          />

          {/* 4-Phase Claude-SEO Implementation Roadmap */}
          {result.actionPlan.length > 0 && (
            <section className="border border-[#0a0a0a]/12 rounded-xl bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-[#0a0a0a]/10">
                <h2 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#fc5d15]" />
                  4-Phase SEO &amp; AI Search Execution Roadmap
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#0a0a0a]/10">
                {result.actionPlan.map((phase, idx) => (
                  <div key={idx} className="p-5 space-y-3">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                        {phase.timeframe}
                      </div>
                      <h3 className="text-sm font-bold text-[#0a0a0a] mt-0.5">{phase.phase}</h3>
                    </div>
                    <ul className="space-y-2 text-xs text-neutral-700">
                      {(phase.items || []).map((item, i) => (
                        <li key={i} className="flex items-start gap-2 leading-relaxed">
                          <span className="font-mono text-[#b8430d] font-bold shrink-0">→</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Ready-to-Deploy Artifacts (llms.txt, robots.txt, 2026 JSON-LD, Full Report) */}
          <section className="border border-[#0a0a0a]/15 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#222] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'llms' as const, label: '/llms.txt (AI Search)', icon: FileText },
                  { id: 'robots' as const, label: '/robots.txt (AI Bots)', icon: Globe },
                  { id: 'schema' as const, label: '2026 Schema JSON-LD', icon: Code2 },
                  { id: 'report' as const, label: 'FULL-AUDIT-REPORT.md', icon: Terminal },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeArtifact === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveArtifact(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#fc5d15] text-[#0a0a0a]'
                          : 'bg-[#141414] text-[#a8a49c] hover:text-[#f4f1ea]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeArtifact !== 'report' && (
                  <button
                    type="button"
                    onClick={() => void handlePushSingleArtifact(activeArtifact)}
                    disabled={
                      pushingArtifact !== null ||
                      pushingToGithub ||
                      fixingFindingIdx !== null ||
                      !activeArtifactContent
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-md whitespace-nowrap disabled:opacity-50"
                  >
                    {pushingArtifact === activeArtifact ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    {pushingArtifact === activeArtifact
                      ? 'Committing...'
                      : activeArtifact === 'llms'
                        ? 'Commit /llms.txt'
                        : activeArtifact === 'robots'
                          ? 'Commit /robots.txt'
                          : 'Commit 2026 Schema'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyText(activeArtifact, activeArtifactContent)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#f4f1ea] bg-[#1c1c1c] hover:bg-[#2a2a2a] border border-[#333] rounded-md whitespace-nowrap"
                >
                  {copiedKey === activeArtifact ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#fc5d15]" />
                  )}
                  {copiedKey === activeArtifact ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fileMap = {
                      llms: 'llms.txt',
                      robots: 'robots.txt',
                      schema: 'dreamclerk-schema-2026.json',
                      report: `claude-seo-${result.command}-report.md`,
                    };
                    downloadTextFile(fileMap[activeArtifact], activeArtifactContent, 'text/plain');
                    onNotify('success', `Downloaded ${fileMap[activeArtifact]}`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#f4f1ea] bg-[#1c1c1c] hover:bg-[#2a2a2a] border border-[#333] rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#fc5d15]" />
                  Download
                </button>
              </div>
            </div>

            <pre className="p-5 text-xs font-mono leading-relaxed text-[#e5e1d8] overflow-x-auto max-h-80">
              {activeArtifactContent || 'No draft content generated for this artifact.'}
            </pre>
          </section>

          {/* 1-Click 100/100 GEO & Competitor Content Opportunities -> AI Blog Studio */}
          {result.contentOpportunities.length > 0 && (
            <section className="border border-[#0a0a0a]/12 rounded-xl bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-[#0a0a0a]/10">
                <h2 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#fc5d15]" />
                  1-Click 100/100 SEO &amp; GEO Content Blueprints from this Audit
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Launch directly into AI Blog Studio with Claude-SEO citability &amp; E-E-A-T rules pre-loaded
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-[#0a0a0a]/10">
                {result.contentOpportunities.map((opp, idx) => (
                  <div
                    key={idx}
                    className="bg-white p-5 flex flex-col justify-between gap-3 hover:bg-[#f4f1ea]/50 transition-colors"
                  >
                    <div>
                      <div className="text-[11px] font-mono text-[#b8430d] font-semibold">
                        KW: {opp.primaryKeyword}
                      </div>
                      <h3 className="text-sm font-bold text-[#0a0a0a] mt-1 leading-snug">
                        {opp.title}
                      </h3>
                      <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">{opp.angle}</p>
                    </div>
                    <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                        100/100 GEO + E-E-A-T Ready
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSendToStudio({
                            topic: opp.title,
                            primaryKeyword: opp.primaryKeyword,
                            secondaryKeywords: opp.secondaryKeywords,
                            trendingAngle: opp.angle,
                            autoRun: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#f4f1ea] bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        Auto-Write 100/100 Post
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <SeoPatchPreviewModal
        preview={
          stagedPreview ||
          (inspectAppliedModal && lastAppliedPreview
            ? {
                ok: true,
                patchToken: lastAppliedPreview.id,
                mode: lastAppliedPreview.mode,
                repo: lastAppliedPreview.repo,
                branch: lastAppliedPreview.branch,
                skillLabel: lastAppliedPreview.skillLabel,
                designFingerprint: lastAppliedPreview.designFingerprint,
                files: lastAppliedPreview.files,
                blockedEdits: lastAppliedPreview.blockedEdits,
                alreadyPresent: [],
                auditPatchNotes: [],
                skippedUnchanged: [],
              }
            : null)
        }
        committing={committingPreview}
        readOnly={!stagedPreview && inspectAppliedModal}
        appliedCommitUrl={lastAppliedPreview?.prUrl || lastAppliedPreview?.commitUrl}
        onClose={() => {
          setStagedPreview(null);
          setInspectAppliedModal(false);
          setPendingPushContext(null);
        }}
        onConfirmPush={(opts) => void handleConfirmStagedPush(opts)}
      />
    </div>
  );
};
