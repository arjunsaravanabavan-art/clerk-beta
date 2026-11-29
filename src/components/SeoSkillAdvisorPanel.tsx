import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

export interface SeoSkillAlternative {
  id: string;
  label: string;
  wording: string;
  exactFix: string;
  whyItWorks: string;
  changeKind: 'title' | 'meta_description' | 'heading_or_copy' | 'section_addition' | 'technical_seo' | string;
  targetPage?: string;
  currentText?: string;
}

export interface SeoSkillAskFindingContext {
  title?: string;
  issue?: string;
  pillar?: string;
  area?: string;
  severity?: string;
  priority?: string;
  evidence?: string;
  recommendation?: string;
  exactFix?: string;
  impact?: string;
  page?: string;
  current?: string;
  recommended?: string;
}

export interface SeoSkillAuditContext {
  score?: number;
  summary?: string;
  telemetrySummary?: string;
  findingsSummary?: Array<{
    title: string;
    priority?: string;
    severity?: string;
    fix?: string;
  }>;
}

interface SkillAskApiResponse {
  ok?: boolean;
  provider?: string;
  answer?: string;
  alternatives?: SeoSkillAlternative[];
  followUpQuestions?: string[];
  error?: string;
}

const TONE_PRESETS = [
  { id: 'balanced', label: '4 Different Wordings', prompt: '' },
  { id: 'short', label: 'Shorter & Punchier', prompt: 'Shorter, tighter wording (under 8 words for headings, concise copy)' },
  { id: 'seo', label: 'SEO Keyword-Rich', prompt: 'Higher search intent and primary Indian fresher internship keywords' },
  { id: 'proof', label: 'Proof-Led & Technical', prompt: 'Proof-first, realistic engineering workspace tone without marketing hype' },
  { id: 'student', label: 'Student / Fresher Focus', prompt: 'Direct, empathetic tone speaking to Indian college students and freshers' },
];

const CHANGE_KIND_LABELS: Record<string, string> = {
  title: 'Page Title',
  meta_description: 'Meta Description',
  heading_or_copy: 'On-Page Copy / Heading',
  section_addition: 'Design-Matched Section',
  technical_seo: 'Technical / Head SEO',
};

function AlternativeOptionCard({
  alt,
  disabled,
  onApply,
}: {
  alt: SeoSkillAlternative;
  disabled?: boolean;
  onApply?: (alt: SeoSkillAlternative) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(alt.wording);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="rounded-lg border border-[#0a0a0a]/14 bg-white p-3.5 space-y-2.5 flex flex-col justify-between">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-[#0a0a0a]">{alt.label}</span>
            <span className="text-neutral-300" aria-hidden="true">·</span>
            <span className="font-mono text-[10px] uppercase text-[#b8430d] font-semibold">
              {CHANGE_KIND_LABELS[alt.changeKind] || 'Wording Option'}
            </span>
          </div>
          <span className="font-mono text-[10px] text-neutral-500 tabular-nums">
            {alt.wording.length} chars
          </span>
        </div>

        <div className="rounded-md bg-[#f4f1ea] border border-[#0a0a0a]/12 px-3 py-2 text-xs font-semibold text-[#0a0a0a] leading-relaxed">
          “{alt.wording}”
        </div>

        {alt.whyItWorks && (
          <p className="text-[11px] text-neutral-600 leading-relaxed">{alt.whyItWorks}</p>
        )}

        {alt.exactFix && alt.exactFix !== alt.wording && (
          <p className="text-[11px] text-neutral-500 leading-relaxed">
            <strong className="text-neutral-700">How it applies:</strong> {alt.exactFix}
          </p>
        )}
      </div>

      <div className="pt-2 border-t border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0a0a0a] bg-[#ece8de] hover:bg-[#e2ddd0] rounded-md transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy Text'}
        </button>

        {onApply && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onApply(alt)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-md transition-colors disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5" />
            Use &amp; Preview on Landing Page
          </button>
        )}
      </div>
    </div>
  );
}

interface FindingAlternativesDrawerProps {
  engine: 'claude-seo' | 'illyism';
  skillLabel: string;
  targetUrl: string;
  finding: SeoSkillAskFindingContext;
  auditContext?: SeoSkillAuditContext;
  busy?: boolean;
  onApplyAlternative: (alt: SeoSkillAlternative) => void;
  onClose: () => void;
}

export const FindingAlternativesDrawer: React.FC<FindingAlternativesDrawerProps> = ({
  engine,
  skillLabel,
  targetUrl,
  finding,
  auditContext,
  busy = false,
  onApplyAlternative,
  onClose,
}) => {
  const [questionInput, setQuestionInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string>('');
  const [alternatives, setAlternatives] = useState<SeoSkillAlternative[]>([]);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [activeTone, setActiveTone] = useState<string>('');

  const runSkillAsk = async (opts: {
    mode: 'alternatives' | 'question';
    question?: string;
    tonePreference?: string;
  }) => {
    setLoading(true);
    setError(null);
    if (opts.tonePreference !== undefined) {
      setActiveTone(opts.tonePreference);
    }
    try {
      const res = await apiFetch('/api/seo-skills/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          skillLabel,
          targetUrl,
          mode: opts.mode,
          question: opts.question || '',
          tonePreference: opts.tonePreference || '',
          finding,
          auditContext,
          history,
        }),
      });
      const parsed = await parseJsonSafe<SkillAskApiResponse>(res);
      if (!res.ok || !parsed.data?.ok) {
        setError(parsed.data?.error || parsed.rawSnippet || `Skill request failed (HTTP ${res.status}).`);
        return;
      }
      const nextAnswer = parsed.data.answer || '';
      const nextAlts = Array.isArray(parsed.data.alternatives) ? parsed.data.alternatives : [];
      const nextFollowUps = Array.isArray(parsed.data.followUpQuestions)
        ? parsed.data.followUpQuestions
        : [];
      setAnswer(nextAnswer);
      setAlternatives(nextAlts);
      setFollowUps(nextFollowUps);

      const userTurn =
        opts.question ||
        (opts.tonePreference
          ? `Generate 4 alternative wordings (${opts.tonePreference})`
          : 'Generate 4 alternative wordings');
      const assistantSummary =
        nextAnswer +
        (nextAlts.length > 0
          ? ` Options: ${nextAlts.map((a, i) => `${i + 1}) ${a.wording}`).join(' | ')}`
          : '');
      setHistory((prev) => [
        ...prev.slice(-6),
        { role: 'user', content: userTurn },
        { role: 'assistant', content: assistantSummary.slice(0, 1000) },
      ]);
      if (opts.mode === 'question') {
        setQuestionInput('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ask SEO skill.');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    void runSkillAsk({ mode: 'alternatives' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmitQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || loading) return;
    void runSkillAsk({ mode: 'question', question: q });
  };

  return (
    <div className="mt-3 rounded-xl border border-[#fc5d15]/40 bg-[#f4f1ea] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#0a0a0a]/12">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0a0a0a]">
          <Sparkles className="w-4 h-4 text-[#fc5d15] shrink-0" />
          <span>Alternative Wordings &amp; Ask This SEO Skill</span>
          <span className="font-mono font-normal text-[10px] text-neutral-500">
            ({engine === 'claude-seo' ? 'claude-seo' : 'seo-skills'} · Design-Locked)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close alternatives panel"
          className="p-1 rounded-md text-neutral-600 hover:text-[#0a0a0a] hover:bg-[#0a0a0a]/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tone / Style Quick Buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TONE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={loading}
            onClick={() =>
              void runSkillAsk({
                mode: 'alternatives',
                tonePreference: preset.prompt,
              })
            }
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors disabled:opacity-50 ${
              activeTone === preset.prompt && alternatives.length > 0
                ? 'bg-[#0a0a0a] text-[#f4f1ea] border-[#0a0a0a]'
                : 'bg-white text-[#0a0a0a] border-[#0a0a0a]/14 hover:bg-[#ece8de]'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Custom Question / Custom Lettering Input */}
      <form onSubmit={handleSubmitQuestion} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={questionInput}
          onChange={(e) => setQuestionInput(e.target.value)}
          disabled={loading}
          placeholder="Ask for different letterings or ask a question (e.g. 'Try shorter copy mentioning 8-week sprints' or 'Why is this needed?')"
          className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-[#0a0a0a]/20 rounded-lg text-[#0a0a0a] placeholder:text-neutral-400 focus:outline-none focus:border-[#fc5d15]"
        />
        <button
          type="submit"
          disabled={loading || !questionInput.trim()}
          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#f4f1ea] bg-[#0a0a0a] hover:bg-[#fc5d15] hover:text-[#0a0a0a] rounded-lg transition-colors disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Ask Skill
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900">
          {error}
        </div>
      )}

      {loading && alternatives.length === 0 && !answer ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-neutral-600 bg-white/70 rounded-lg border border-[#0a0a0a]/10">
          <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
          <span>Generating alternative wordings locked to Dreamclerk’s design system…</span>
        </div>
      ) : (
        <>
          {answer && (
            <div className="rounded-lg bg-white border border-[#0a0a0a]/12 p-3 text-xs text-neutral-800 leading-relaxed whitespace-pre-wrap">
              {answer}
            </div>
          )}

          {alternatives.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {alternatives.map((alt) => (
                <AlternativeOptionCard
                  key={alt.id}
                  alt={alt}
                  disabled={busy || loading}
                  onApply={onApplyAlternative}
                />
              ))}
            </div>
          )}

          {followUps.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono uppercase text-neutral-500 font-semibold mr-1">
                Ask next:
              </span>
              {followUps.map((fq, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={loading}
                  onClick={() => void runSkillAsk({ mode: 'question', question: fq })}
                  className="text-[11px] text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/14 rounded-md px-2.5 py-1 transition-colors text-left"
                >
                  {fq}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  alternatives?: SeoSkillAlternative[];
  followUpQuestions?: string[];
}

interface SeoSkillChatPanelProps {
  engine: 'claude-seo' | 'illyism';
  skillLabel: string;
  targetUrl: string;
  auditContext: SeoSkillAuditContext;
  busy?: boolean;
  onApplyAlternative: (alt: SeoSkillAlternative) => void;
}

export const SeoSkillChatPanel: React.FC<SeoSkillChatPanelProps> = ({
  engine,
  skillLabel,
  targetUrl,
  auditContext,
  busy = false,
  onApplyAlternative,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const starterQuestions =
    engine === 'claude-seo'
      ? [
          'Give me 4 different homepage title & meta wording options for Indian freshers',
          'Which single finding here gives the biggest SEO & AI search boost first?',
          'Suggest 4 alternative H1 / hero section letterings without changing layout',
          'Which fixes can I push safely with zero visual impact on my landing page?',
        ]
      : [
          'Give me 4 different headline & subheadline wordings for our homepage',
          'Which fix from this audit should I push first for fastest organic clicks?',
          'Write 4 higher-CTR title tag variations targeting freshers in India',
          'How can we rename sections for better keywords without changing design?',
        ];

  const sendQuestion = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    setInput('');

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
    };
    const nextHistory = [
      ...messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    ];
    setMessages((prev) => [...prev, userMsg]);

    try {
      const res = await apiFetch('/api/seo-skills/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          skillLabel,
          targetUrl,
          mode: 'question',
          question: q,
          auditContext,
          history: nextHistory,
        }),
      });
      const parsed = await parseJsonSafe<SkillAskApiResponse>(res);
      if (!res.ok || !parsed.data?.ok) {
        setError(parsed.data?.error || parsed.rawSnippet || `Skill Q&A failed (HTTP ${res.status}).`);
        return;
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: parsed.data.answer || 'Here are tailored options based on your audit:',
        alternatives: Array.isArray(parsed.data.alternatives) ? parsed.data.alternatives : [],
        followUpQuestions: Array.isArray(parsed.data.followUpQuestions)
          ? parsed.data.followUpQuestions
          : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach SEO skill advisor.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
      <div className="px-6 py-4 bg-[#ece8de]/70 border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#fc5d15] shrink-0" />
            <span>Ask This SEO Skill &amp; Request Different Wordings</span>
          </h3>
          <p className="text-xs text-neutral-600 mt-0.5">
            Ask <strong className="text-[#0a0a0a]">{skillLabel}</strong> any follow-up question, compare strategies, or ask for alternative copy/letterings you can preview directly on your live landing page.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 bg-white border border-[#0a0a0a]/15 hover:bg-[#f4f1ea] rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        )}
      </div>

      <div className="p-5 space-y-4">
        {/* Starter question buttons */}
        {messages.length === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {starterQuestions.map((sq, i) => (
              <button
                key={i}
                type="button"
                disabled={loading}
                onClick={() => void sendQuestion(sq)}
                className="text-left px-3.5 py-2.5 rounded-lg border border-[#0a0a0a]/14 bg-[#f4f1ea]/70 hover:bg-[#ece8de] text-xs font-medium text-[#0a0a0a] transition-colors flex items-start gap-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#fc5d15] shrink-0 mt-0.5" />
                <span>{sq}</span>
              </button>
            ))}
          </div>
        )}

        {/* Conversation thread */}
        {messages.length > 0 && (
          <div className="space-y-4 max-h-[540px] overflow-y-auto pr-1">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'ml-auto max-w-2xl rounded-xl bg-[#0a0a0a] text-[#f4f1ea] px-4 py-3 text-xs leading-relaxed'
                    : 'rounded-xl bg-[#f4f1ea] border border-[#0a0a0a]/12 p-4 space-y-3'
                }
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase font-bold text-[#b8430d]">
                    <span>{engine === 'claude-seo' ? 'AgriciDaniel/claude-seo' : 'Illyism/seo-skills'} · {skillLabel}</span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        void sendQuestion(
                          'Give me 4 completely different wording alternatives from a fresh angle.'
                        )
                      }
                      className="inline-flex items-center gap-1 text-neutral-600 hover:text-[#0a0a0a] normal-case font-sans font-semibold"
                    >
                      <RefreshCw className="w-3 h-3" />
                      More options
                    </button>
                  </div>
                )}

                <div className="text-xs leading-relaxed whitespace-pre-wrap">{msg.content}</div>

                {msg.alternatives && msg.alternatives.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {msg.alternatives.map((alt) => (
                      <AlternativeOptionCard
                        key={alt.id}
                        alt={alt}
                        disabled={busy || loading}
                        onApply={onApplyAlternative}
                      />
                    ))}
                  </div>
                )}

                {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-mono uppercase text-neutral-500 font-semibold mr-1">
                      Follow-up:
                    </span>
                    {msg.followUpQuestions.map((fq, i) => (
                      <button
                        key={i}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendQuestion(fq)}
                        className="text-[11px] text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/14 rounded-md px-2.5 py-1 transition-colors text-left"
                      >
                        {fq}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-neutral-600 px-3 py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                <span>Consulting {skillLabel}…</span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900">
            {error}
          </div>
        )}

        {/* Input bar */}
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={loading}
            placeholder="Ask any question to this SEO skill or request different wording (e.g. 'Give me 5 shorter H1 options for freshers')…"
            className="flex-1 min-w-0 px-3.5 py-2.5 text-xs bg-[#f4f1ea]/50 border border-[#0a0a0a]/20 rounded-lg text-[#0a0a0a] placeholder:text-neutral-500 focus:outline-none focus:bg-white focus:border-[#fc5d15]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Ask Skill
          </button>
        </form>
      </div>
    </section>
  );
};
