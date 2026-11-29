import React, { useState } from 'react';
import { Monitor, Smartphone, Share2 } from 'lucide-react';
import { normalizeDomain } from '../lib/seoUtils';
import { EditorialCover } from './EditorialCover';

interface SerpSocialPreviewProps {
  title: string;
  metaTitle: string;
  metaDescription: string;
  slug: string;
  domain: string;
  brandName: string;
  category?: string;
  coverSrc?: string;
}

export const SerpSocialPreview: React.FC<SerpSocialPreviewProps> = ({
  title,
  metaTitle,
  metaDescription,
  slug,
  domain,
  brandName,
  category,
  coverSrc,
}) => {
  const [mode, setMode] = useState<'desktop' | 'mobile' | 'discover'>('desktop');

  const cleanBase = normalizeDomain(domain || 'https://www.dreamclerk.com');
  const displayHost = cleanBase.replace(/^https?:\/\//, '');
  const displayTitle = (metaTitle || title || 'Your High-CTR SEO Headline Appears Here').slice(
    0,
    65
  );
  const displayDesc = (
    metaDescription ||
    'Write a compelling 140–158 character description that wins clicks on Google Search and sets clear reader expectations.'
  ).slice(0, 162);

  return (
    <div className="border border-neutral-200 rounded-xl bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-neutral-950">
            Live Google SERP &amp; Discover Preview
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Verify click appeal before publishing to search and social feeds
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('desktop')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'desktop'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Desktop
          </button>
          <button
            type="button"
            onClick={() => setMode('mobile')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'mobile'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Mobile
          </button>
          <button
            type="button"
            onClick={() => setMode('discover')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'discover'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Share2 className="w-3.5 h-3.5" />
            Discover / Social
          </button>
        </div>
      </div>

      {mode === 'desktop' && (
        <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-5 max-w-2xl">
          <div className="text-xs text-neutral-800 font-medium">{brandName || displayHost}</div>
          <div className="text-xs text-neutral-500 font-mono truncate mt-0.5">
            {cleanBase} &rsaquo; blog &rsaquo; {slug || 'article-slug'}
          </div>
          <div className="text-lg font-semibold text-orange-600 hover:underline leading-snug mt-1.5">
            {displayTitle}
          </div>
          <p className="text-sm text-neutral-600 leading-relaxed mt-1">{displayDesc}</p>
        </div>
      )}

      {mode === 'mobile' && (
        <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-4 max-w-sm">
          <div className="text-xs font-medium text-neutral-800">{brandName || displayHost}</div>
          <div className="text-[11px] text-neutral-500 font-mono truncate">
            {displayHost}/blog/{slug || 'article-slug'}
          </div>
          <div className="text-base font-semibold text-orange-600 leading-snug mt-1.5">
            {displayTitle}
          </div>
          <p className="text-xs text-neutral-600 leading-relaxed mt-1">{displayDesc}</p>
        </div>
      )}

      {mode === 'discover' && (
        <div className="border border-neutral-200 rounded-lg overflow-hidden max-w-md bg-white">
          <EditorialCover
            src={coverSrc}
            title={title || displayTitle}
            category={category}
            brandName={brandName}
            className="border-0 rounded-none"
          />
          <div className="p-4">
            <div className="text-xs text-neutral-500 mb-1">
              {brandName || displayHost} · {displayHost}
            </div>
            <div className="text-base font-bold text-neutral-950 leading-snug">
              {title || displayTitle}
            </div>
            <p className="text-xs text-neutral-600 mt-1.5 line-clamp-2">{displayDesc}</p>
          </div>
        </div>
      )}
    </div>
  );
};
