import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { FaqItem, SiteProfile } from '../types';
import {
  addHeadingIdsToHtml,
  normalizeDomain,
  renderSafeMarkdownHtml,
} from '../lib/seoUtils';
import { EditorialCover } from './EditorialCover';

interface DreamclerkBlogPreviewProps {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  faqs: FaqItem[];
  coverSrc?: string;
  seoScore: number;
  wordCount: number;
  readTimeMinutes: number;
  scheduledDate?: string;
  site: SiteProfile | null;
}

export const DreamclerkBlogPreview: React.FC<DreamclerkBlogPreviewProps> = ({
  title,
  slug,
  category,
  excerpt,
  contentMarkdown,
  keyTakeaways,
  faqs,
  coverSrc,
  seoScore,
  wordCount,
  readTimeMinutes,
  scheduledDate,
  site,
}) => {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const safeHtml = useMemo(
    () => addHeadingIdsToHtml(renderSafeMarkdownHtml(contentMarkdown || '')),
    [contentMarkdown]
  );

  const domain = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const liveUrl = `${domain}/blog/${slug || 'untitled-post'}`;
  const ctaUrl = normalizeDomain(site?.ctaUrl || `${domain}/internship-tracks`);

  return (
    <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
      {/* Browser Preview Chrome */}
      <div className="px-4 py-3 bg-[#0a0a0a] text-[#f4f1ea] flex flex-wrap items-center justify-between gap-3 border-b border-[#1c1c1c]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold shrink-0">
            Live dreamclerk.com/blog Preview
          </div>
          <div className="hidden sm:block text-[11px] font-mono text-[#a8a49c] bg-[#141414] border border-[#262626] px-2.5 py-1 rounded-md truncate max-w-md">
            {liveUrl}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-400">
            SEO {seoScore}/100
          </span>
          <div className="inline-flex items-center gap-1 p-0.5 bg-[#141414] border border-[#262626] rounded-md">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                viewport === 'desktop'
                  ? 'bg-[#fc5d15] text-[#0a0a0a]'
                  : 'text-[#a8a49c] hover:text-[#f4f1ea]'
              }`}
              title="Desktop preview"
            >
              <Monitor className="w-3.5 h-3.5" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                viewport === 'mobile'
                  ? 'bg-[#fc5d15] text-[#0a0a0a]'
                  : 'text-[#a8a49c] hover:text-[#f4f1ea]'
              }`}
              title="Mobile preview"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Mobile
            </button>
          </div>
        </div>
      </div>

      {/* Authentic dreamclerk.com Warm Paper Canvas */}
      <div className="bg-[#e3decf]/60 p-3 sm:p-5 overflow-x-auto">
        <div
          className={`mx-auto bg-[#f4f1ea] text-[#0a0a0a] border border-[#0a0a0a]/15 rounded-xl overflow-hidden transition-all ${
            viewport === 'mobile' ? 'max-w-[400px]' : 'w-full'
          }`}
        >
          {/* Authentic dreamclerk.com Landing Navbar Replica */}
          <div className="px-5 sm:px-8 h-14 bg-[#f4f1ea] border-b border-[#0a0a0a]/10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <span className="text-base font-extrabold tracking-tight text-[#0a0a0a]">
                dream<span className="text-[#fc5d15]">clerk</span>
              </span>
              {viewport === 'desktop' && (
                <div className="hidden md:flex items-center gap-5 text-xs font-medium text-[#0a0a0a]/70">
                  <span>Tracks</span>
                  <span>How it works</span>
                  <span>For companies</span>
                  <span className="font-bold text-[#0a0a0a]">Blog</span>
                </div>
              )}
            </div>
            <span className="px-3 py-1.5 text-[11px] font-bold bg-[#0a0a0a] text-[#f4f1ea] rounded-md whitespace-nowrap">
              Notify me
            </span>
          </div>

          {/* Authentic dreamclerk.com Article Container */}
          <div className="px-5 sm:px-10 py-8 sm:py-10 max-w-[780px] mx-auto">
            {/* JetBrains Mono Metadata Line */}
            <div className="text-[11px] font-mono text-neutral-600 flex flex-wrap items-center gap-2 mb-3">
              <span className="font-bold text-[#b8430d] uppercase tracking-wider">
                {category || 'Career Guides'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{scheduledDate || new Date().toISOString().slice(0, 10)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{readTimeMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{wordCount.toLocaleString()} words</span>
            </div>

            {/* Geist Display H1 */}
            <h1
              className={`font-bold tracking-tight text-[#0a0a0a] leading-[1.08] ${
                viewport === 'mobile' ? 'text-2xl' : 'text-3xl sm:text-[40px]'
              }`}
            >
              {title || 'Your Generated Dreamclerk Article Headline'}
            </h1>

            {/* Instrument Serif Italic Deck */}
            {excerpt && (
              <p className="mt-4 font-editorial-serif italic text-xl sm:text-2xl text-[#0a0a0a]/80 leading-snug">
                {excerpt}
              </p>
            )}

            {/* 16:9 Discover Cover */}
            <div className="mt-6">
              <EditorialCover
                src={coverSrc}
                title={title || 'Dreamclerk Editorial'}
                category={category}
                brandName="dreamclerk"
                className="rounded-xl border border-[#0a0a0a]/12"
              />
            </div>

            {/* Secondary Paper Key Takeaways */}
            {keyTakeaways.length > 0 && (
              <div className="mt-7 border border-[#0a0a0a]/12 rounded-xl bg-[#ece8de] p-5">
                <div className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#b8430d] mb-2.5">
                  Key Takeaways
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-[#0a0a0a]">
                  {keyTakeaways.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs font-bold text-[#fc5d15] mt-0.5 shrink-0">
                        0{idx + 1}.
                      </span>
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Sanitized Dreamclerk Editorial Prose */}
            {contentMarkdown ? (
              <div
                className="editorial-prose mt-8 max-w-none"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            ) : (
              <div className="mt-8 p-6 rounded-lg border border-dashed border-[#0a0a0a]/20 text-xs text-neutral-500 text-center">
                Generate or write your article to inspect the live dreamclerk.com/blog layout here.
              </div>
            )}

            {/* FAQ Accordion */}
            {faqs.length > 0 && (
              <div className="mt-10 pt-7 border-t border-[#0a0a0a]/15">
                <h2 className="text-lg font-bold text-[#0a0a0a] mb-3">
                  Frequently Asked Questions
                </h2>
                <div className="divide-y divide-[#0a0a0a]/12 border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                  {faqs.map((faq, idx) => {
                    const expanded = openFaq === idx;
                    return (
                      <div key={idx}>
                        <button
                          type="button"
                          onClick={() => setOpenFaq(expanded ? null : idx)}
                          className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#f4f1ea]/50"
                        >
                          <span className="text-xs sm:text-sm font-semibold text-[#0a0a0a]">
                            {faq.question}
                          </span>
                          {expanded ? (
                            <ChevronUp className="w-4 h-4 text-[#fc5d15] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-neutral-500 shrink-0" />
                          )}
                        </button>
                        {expanded && (
                          <div className="px-4 pb-3.5 text-xs sm:text-sm text-neutral-700 leading-relaxed">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Authentic Dreamclerk Matte-Black Conversion Banner */}
            <div className="mt-10 rounded-xl bg-[#0a0a0a] text-[#f4f1ea] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                  dreamclerk · Proof of Work
                </div>
                <div className="text-base font-bold mt-1">
                  {site?.ctaHeadline ||
                    'Explore Dreamclerk online internship tracks & build verifiable proof of work'}
                </div>
              </div>
              <a
                href={ctaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg whitespace-nowrap shrink-0"
              >
                Explore Tracks
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
