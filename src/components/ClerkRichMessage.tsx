import React from 'react';
import { CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';

export interface ClerkActionCardData {
  type: string;
  ok: boolean;
  summary: string;
  needsGscConnect?: boolean;
  details?: string[];
}

export interface ClerkMessageData {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  createdAt?: string;
  actionCard?: ClerkActionCardData | null;
}

const HUMAN_PIPELINE_MAP: Record<string, string> = {
  internalLinkBooster: 'Internal Link Booster',
  dailyAutoBlog: 'Auto SEO Blog Publisher',
  faqRedditEngine: 'FAQ & Reddit Hub',
  clerkAutopilotPatrol: 'Sitemap & 404 Patrol',
  dailyLinkedInPost: 'LinkedIn Daily Poster',
  jobNewsDigest: 'India Job News Digest',
  sitemapAndUnpublishedSync: 'Drafts & Sitemap Sync',
  masterEnabled: 'Master 24/7 Autopilot',
  faqFocusTopic: 'FAQ Focus Topic',
};

function humanizeIdentifiers(text: string): string {
  let out = text;
  for (const [raw, label] of Object.entries(HUMAN_PIPELINE_MAP)) {
    const re = new RegExp(`\`?\\b${raw}\\b\`?`, 'g');
    out = out.replace(re, label);
  }
  return out;
}

/**
 * Normalizes messy AI markdown/JSON artifacts (e.g., ***"Knowledge Database."***, raw JSON objects,
 * stray backticks) into clean, readable executive prose before rendering React nodes.
 */
function cleanAiArtifacts(raw: string): string {
  let text = String(raw || '').trim();
  if (!text) return '';

  // If the entire message is accidentally wrapped in a JSON block, unwrap key/value pairs cleanly
  const fencedJsonMatch = text.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (fencedJsonMatch) {
    try {
      const parsed = JSON.parse(fencedJsonMatch[1]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const lines = Object.entries(parsed as Record<string, unknown>)
          .map(([k, v]) => {
            const label = k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim();
            const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
            return `- **${label.charAt(0).toUpperCase() + label.slice(1)}:** ${val}`;
          })
          .join('\n');
        text = lines;
      }
    } catch {
      text = fencedJsonMatch[1].trim();
    }
  }

  // Strip fenced code markers while preserving readable content
  text = text.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, (_m, inner: string) => inner.trim());

  // Replace internal camelCase pipeline IDs with clean English names
  text = humanizeIdentifiers(text);

  // Fix broken triple-asterisk or awkward bold-quote combos like ***"Knowledge Database."*** or **"List"**
  text = text
    .replace(/\*\*\*+/g, '**')
    .replace(/\*\*"([^"]+)"\*\*/g, '**$1**')
    .replace(/"\*\*([^"]+)\*\*"/g, '**$1**')
    .replace(/`([^`]{1,80})`/g, '$1');

  return text;
}

function renderInlineNodes(line: string, keyPrefix: string): React.ReactNode[] {
  // Split on **bold** segments or https:// URLs safely without dangerouslySetInnerHTML
  const tokenRegex = /(\*\*[^*]+\*\*|https?:\/\/[^\s)<>]+)/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}_${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2).trim();
      return (
        <strong key={key} className="font-semibold text-neutral-950">
          {inner}
        </strong>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      const cleanHref = part.replace(/[.,;:!?]+$/, '');
      const trailing = part.slice(cleanHref.length);
      return (
        <React.Fragment key={key}>
          <a
            href={cleanHref}
            target="_blank"
            rel="noreferrer"
            className="text-orange-700 hover:text-orange-900 underline underline-offset-2 inline-flex items-center gap-0.5 break-all"
          >
            <span>{cleanHref.replace(/^https?:\/\/(www\.)?/, '')}</span>
            <ExternalLink className="w-3 h-3 shrink-0 inline" />
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

function formatActionTitle(type: string): string {
  switch (type) {
    case 'modify_automation_settings':
      return 'Automation Settings Updated';
    case 'enable_autopilot':
      return 'Autopilot Enabled';
    case 'pause_autopilot':
      return 'Autopilot Paused';
    case 'run_full_autopilot_cycle':
      return 'Full Autopilot Patrol Complete';
    case 'submit_gsc_sitemap':
      return 'Sitemap Submitted';
    case 'fix_crawl_blockers':
      return '404 Cleanup Complete';
    case 'boost_internal_links':
      return 'Internal Links Updated';
    case 'publish_fresh_blog':
      return 'Blog Published';
    case 'publish_trending_faqs':
      return 'FAQs Published';
    case 'schedule_timer':
      return 'Timer Scheduled';
    default:
      return 'Action Completed';
  }
}

interface ClerkRichMessageProps {
  text: string;
  actionCard?: ClerkActionCardData | null;
  compact?: boolean;
  onConnectGsc?: () => Promise<void>;
}

export const ClerkRichMessage: React.FC<ClerkRichMessageProps> = ({
  text,
  actionCard,
  compact = false,
  onConnectGsc,
}) => {
  const cleaned = cleanAiArtifacts(text);
  const rawLines = cleaned.split('\n');

  const blocks: Array<
    | { kind: 'heading'; text: string }
    | { kind: 'ul'; items: string[] }
    | { kind: 'ol'; items: string[] }
    | { kind: 'p'; text: string }
  > = [];

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      blocks.push({ kind: 'heading', text: line.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, '') });
      i++;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < rawLines.length && /^[-*•]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push({ kind: 'ul', items });
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < rawLines.length && /^\d+[.)]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ kind: 'ol', items });
      continue;
    }

    // Collect contiguous paragraph lines
    const paraLines: string[] = [];
    while (
      i < rawLines.length &&
      rawLines[i].trim() &&
      !/^#{1,3}\s+/.test(rawLines[i].trim()) &&
      !/^[-*•]\s+/.test(rawLines[i].trim()) &&
      !/^\d+[.)]\s+/.test(rawLines[i].trim())
    ) {
      paraLines.push(rawLines[i].trim());
      i++;
    }
    blocks.push({ kind: 'p', text: paraLines.join(' ') });
  }

  return (
    <div className={compact ? 'space-y-2 text-[13px] leading-relaxed text-neutral-800' : 'space-y-3 text-[14.5px] leading-relaxed text-neutral-800'}>
      {blocks.map((block, bIdx) => {
        if (block.kind === 'heading') {
          return (
            <h4
              key={bIdx}
              className={compact ? 'text-xs font-semibold text-neutral-950 pt-1' : 'text-sm font-semibold text-neutral-950 pt-1'}
            >
              {block.text}
            </h4>
          );
        }
        if (block.kind === 'ul') {
          return (
            <ul key={bIdx} className="space-y-1.5 pl-4 list-disc marker:text-neutral-400">
              {block.items.map((item, idx) => (
                <li key={idx} className="pl-0.5">
                  {renderInlineNodes(item, `ul_${bIdx}_${idx}`)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'ol') {
          return (
            <ol key={bIdx} className="space-y-1.5 pl-5 list-decimal marker:text-neutral-500 marker:font-mono marker:text-xs">
              {block.items.map((item, idx) => (
                <li key={idx} className="pl-0.5">
                  {renderInlineNodes(item, `ol_${bIdx}_${idx}`)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bIdx} className="text-neutral-800">
            {renderInlineNodes(block.text, `p_${bIdx}`)}
          </p>
        );
      })}

      {actionCard && (
        <div
          className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
            actionCard.ok
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50/70 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            {actionCard.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
            )}
            <span>{formatActionTitle(actionCard.type)}</span>
          </div>
          <p className="text-neutral-800 leading-snug">{humanizeIdentifiers(actionCard.summary)}</p>
          {actionCard.details && actionCard.details.length > 0 && (
            <ul className="space-y-1 pt-1 border-t border-black/10 text-[11.5px] text-neutral-700">
              {actionCard.details.slice(0, 6).map((detail, idx) => (
                <li key={idx} className="font-mono text-[11px] leading-snug break-words">
                  {humanizeIdentifiers(detail)}
                </li>
              ))}
            </ul>
          )}
          {actionCard.needsGscConnect && onConnectGsc && (
            <button
              type="button"
              onClick={() => void onConnectGsc()}
              className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-950 text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
            >
              Connect Google Search Console
            </button>
          )}
        </div>
      )}
    </div>
  );
};
