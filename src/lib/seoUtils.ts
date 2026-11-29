import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { BlogPost, IndexingRecord, SiteProfile } from '../types';

export function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120)
    .replace(/^-+|-+$/g, '');
  return clean || `post-${Date.now().toString(36)}`;
}

export function normalizeDomain(domain: string): string {
  const trimmed = domain.trim();
  if (!trimmed) return 'https://www.dreamclerk.com';
  const withProtocol = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
  return withProtocol.replace(/\/+$/, '');
}

export function countWords(markdown: string): number {
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`~[\]()|]/g, ' ')
    .trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).filter(Boolean).length;
}

export function estimateReadTime(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / 225));
}

export interface SeoChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export function evaluatePostSeo(post: {
  title: string;
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  contentMarkdown: string;
  faqs: Array<{ question: string; answer: string }>;
  keyTakeaways: string[];
  hasCoverImage?: boolean;
}): { score: number; wordCount: number; readTimeMinutes: number; checks: SeoChecklistItem[] } {
  const wordCount = countWords(post.contentMarkdown);
  const readTimeMinutes = estimateReadTime(wordCount);
  const kw = post.primaryKeyword.trim().toLowerCase();
  const titleLen = (post.metaTitle || post.title).trim().length;
  const descLen = post.metaDescription.trim().length;
  const h2Count = (post.contentMarkdown.match(/^##\s+/gm) ?? []).length;
  const hasTable = /\|.+\|\n\|[-:\s|]+\|/m.test(post.contentMarkdown);
  const kwInTitle = kw ? (post.metaTitle || post.title).toLowerCase().includes(kw) : false;
  const kwInOpening = kw
    ? post.contentMarkdown.slice(0, 800).toLowerCase().includes(kw)
    : false;

  const checks: SeoChecklistItem[] = [
    {
      id: 'meta-title',
      label: 'Meta title length (40–65 chars)',
      passed: titleLen >= 40 && titleLen <= 65,
      detail: `${titleLen} chars`,
    },
    {
      id: 'meta-desc',
      label: 'Meta description length (120–160 chars)',
      passed: descLen >= 120 && descLen <= 160,
      detail: `${descLen} chars`,
    },
    {
      id: 'kw-title',
      label: 'Primary keyword in headline / title',
      passed: kwInTitle,
      detail: kw ? (kwInTitle ? 'Matched' : 'Missing') : 'Set keyword',
    },
    {
      id: 'kw-intro',
      label: 'Primary keyword in opening hook',
      passed: kwInOpening,
      detail: kw ? (kwInOpening ? 'Present' : 'Add to intro') : 'Set keyword',
    },
    {
      id: 'depth',
      label: 'Long-form search depth (1,000+ words)',
      passed: wordCount >= 1000,
      detail: `${wordCount.toLocaleString()} words`,
    },
    {
      id: 'structure',
      label: 'Structured H2 sections (3+ headings)',
      passed: h2Count >= 3,
      detail: `${h2Count} H2s`,
    },
    {
      id: 'faq',
      label: 'FAQPage rich snippet pairs (3+ FAQs)',
      passed: post.faqs.length >= 3,
      detail: `${post.faqs.length} FAQs`,
    },
    {
      id: 'table',
      label: 'Scannable comparison / data table',
      passed: hasTable,
      detail: hasTable ? 'Included' : 'Recommended',
    },
    {
      id: 'takeaways',
      label: 'Executive Key Takeaways box',
      passed: post.keyTakeaways.length >= 3,
      detail: `${post.keyTakeaways.length} bullets`,
    },
    {
      id: 'discover',
      label: 'Google Discover 16:9 cover artwork',
      passed: Boolean(post.hasCoverImage),
      detail: post.hasCoverImage ? 'Ready' : 'Generate cover',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return { score, wordCount, readTimeMinutes, checks };
}

export function buildArticleJsonLd(post: Partial<BlogPost>, site: SiteProfile | null): string {
  const baseUrl = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const articleUrl = `${baseUrl}/blog/${post.slug || slugify(post.title || 'article')}`;
  const today = new Date().toISOString().slice(0, 10);

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Article',
      headline: post.metaTitle || post.title || 'SEO Blog Post',
      description: post.metaDescription || post.excerpt || '',
      mainEntityOfPage: articleUrl,
      datePublished: post.scheduledDate || today,
      dateModified: today,
      keywords: [post.primaryKeyword, ...(post.secondaryKeywords ?? [])].filter(Boolean).join(', '),
      author: {
        '@type': 'Organization',
        name: site?.brandName || 'RankPress Editorial',
        url: baseUrl,
      },
      publisher: {
        '@type': 'Organization',
        name: site?.brandName || 'RankPress Editorial',
        url: baseUrl,
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: baseUrl },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${baseUrl}/blog` },
        { '@type': 'ListItem', position: 3, name: post.title || 'Article', item: articleUrl },
      ],
    },
  ];

  if (post.faqs && post.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: post.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': graph,
    },
    null,
    2
  );
}

export function renderSafeMarkdownHtml(markdown: string): string {
  const rawHtml = marked.parse(markdown || '', { async: false }) as string;
  return DOMPurify.sanitize(rawHtml);
}

export function extractHeadingsFromMarkdown(
  markdown: string
): Array<{ id: string; text: string; level: number }> {
  const headings: Array<{ id: string; text: string; level: number }> = [];
  const lines = (markdown || '').split('\n');
  for (const line of lines) {
    const match = line.match(/^(#{2,3})\s+(.+)$/);
    if (match) {
      const level = match[1].length;
      const text = match[2].replace(/[*_`]/g, '').trim();
      headings.push({
        id: slugify(text),
        text,
        level,
      });
    }
  }
  return headings;
}

export function addHeadingIdsToHtml(sanitizedHtml: string): string {
  return sanitizedHtml.replace(/<(h[23])>([\s\S]*?)<\/\1>/gi, (_full, tag: string, inner: string) => {
    const plain = inner.replace(/<[^>]+>/g, '').trim();
    const id = slugify(plain);
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
}

export function buildStandaloneHtmlExport(
  post: BlogPost,
  site: SiteProfile | null
): string {
  const baseUrl = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const canonicalUrl = `${baseUrl}/blog/${post.slug}`;
  const bodyHtml = addHeadingIdsToHtml(renderSafeMarkdownHtml(post.contentMarkdown));
  const jsonLd = post.schemaJsonLd || buildArticleJsonLd(post, site);

  const faqHtml =
    post.faqs.length > 0
      ? `<section class="faq"><h2>Frequently Asked Questions</h2>${post.faqs
          .map(
            (f) =>
              `<details><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`
          )
          .join('')}</section>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(post.metaTitle || post.title)}</title>
  <meta name="description" content="${escapeHtml(post.metaDescription || post.excerpt)}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(post.metaTitle || post.title)}" />
  <meta property="og:description" content="${escapeHtml(post.metaDescription || post.excerpt)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(post.metaTitle || post.title)}" />
  <meta name="twitter:description" content="${escapeHtml(post.metaDescription || post.excerpt)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    :root { --ink:#0a0a0a; --paper:#f4f1ea; --paper-2:#ece8de; --orange:#fc5d15; --line:rgba(10,10,10,0.14); }
    body { margin:0; background:var(--paper); color:var(--ink); font-family:'Geist',system-ui,sans-serif; line-height:1.72; -webkit-font-smoothing:antialiased; }
    article { max-width:760px; margin:0 auto; padding:56px 24px 80px; }
    .meta { font-family:'JetBrains Mono',monospace; font-size:12px; color:rgba(10,10,10,0.62); margin-bottom:14px; }
    .meta strong { color:var(--orange); }
    h1 { font-size:clamp(32px,4.5vw,48px); line-height:1.08; letter-spacing:-0.03em; margin:0 0 18px; }
    h2 { font-size:24px; letter-spacing:-0.025em; margin-top:40px; padding-top:20px; border-top:1px solid var(--line); }
    a { color:#b8430d; text-decoration-color:var(--orange); }
    blockquote { background:var(--paper-2); border:1px solid var(--line); border-radius:8px; padding:18px 22px; font-family:'Instrument Serif',Georgia,serif; font-size:22px; font-style:italic; }
    table { width:100%; border-collapse:collapse; background:#fff; border:1px solid var(--line); margin:24px 0; }
    th { background:var(--paper-2); font-family:'JetBrains Mono',monospace; font-size:12px; text-align:left; padding:10px 14px; border-bottom:1px solid var(--line); }
    td { padding:10px 14px; border-bottom:1px solid rgba(10,10,10,0.08); }
    details { background:#fff; border:1px solid var(--line); border-radius:8px; padding:14px 18px; margin-bottom:10px; }
    summary { font-weight:600; cursor:pointer; }
  </style>
  <script type="application/ld+json">
${jsonLd}
  </script>
</head>
<body>
  <article>
    <header style="display:flex;align-items:center;justify-content:space-between;margin-bottom:28px;padding-bottom:18px;border-bottom:1px solid var(--line);">
      <a href="${escapeHtml(baseUrl)}" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink,#0A0A0A);" aria-label="Dreamclerk">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 426 120" width="160" height="45" role="img" aria-label="Dreamclerk" style="background:transparent;">
          <defs>
            <radialGradient id="dcOrb" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#FFB35C"/><stop offset="48%" stop-color="#FC5D15"/><stop offset="100%" stop-color="#C43B00"/></radialGradient>
            <linearGradient id="dcSwp" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#E64A07"/><stop offset="55%" stop-color="#FC5D15"/><stop offset="100%" stop-color="#FF8A2B"/></linearGradient>
          </defs>
          <circle cx="58" cy="60" r="46" fill="none" stroke="currentColor" stroke-width="5.2"/>
          <path d="M 28 96 C 55 86, 72 64, 92 26 C 84 44, 66 78, 36 96 Z" fill="url(#dcSwp)"/>
          <path d="M 30 46 C 40 28, 56 18, 76 16 C 58 23, 44 33, 35 48 Z" fill="#FC5D15"/>
          <text x="56" y="78" text-anchor="middle" font-family="Geist,system-ui,sans-serif" font-weight="900" font-size="58" letter-spacing="-4.5" fill="currentColor">dc</text>
          <circle cx="91" cy="24" r="15.5" fill="url(#dcOrb)"/>
          <circle cx="21" cy="30" r="8.2" fill="url(#dcOrb)"/>
          <circle cx="21" cy="90" r="8.2" fill="url(#dcOrb)"/>
          <circle cx="93" cy="91" r="8" fill="url(#dcOrb)"/>
          <rect x="122" y="32" width="4" height="56" rx="2" fill="#FC5D15"/>
          <text x="138" y="78" font-family="Geist,system-ui,sans-serif" font-weight="900" font-size="54" letter-spacing="-2.4"><tspan fill="currentColor">dream</tspan><tspan fill="#FC5D15">clerk</tspan></text>
        </svg>
      </a>
      <span class="meta" style="margin:0;">${escapeHtml(post.scheduledDate || '')}</span>
    </header>
    <div class="meta"><strong>${escapeHtml(post.category || 'Dreamclerk')}</strong> · ${post.readTimeMinutes || 6} min read</div>
    <h1>${escapeHtml(post.title)}</h1>
    ${bodyHtml}
    ${faqHtml}
  </article>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface LiveSitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

export function generateSitemapXml(
  site: SiteProfile | null,
  posts: BlogPost[],
  indexingItems: IndexingRecord[],
  liveSitemapUrls: LiveSitemapEntry[] = []
): string {
  const baseUrl = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  const today = new Date().toISOString().slice(0, 10);
  const urlSet = new Map<string, { loc: string; lastmod: string; priority: string }>();

  // Preserve all fetched live sitemap URLs first
  for (const live of liveSitemapUrls) {
    if (!live.loc) continue;
    const key = live.loc.replace(/\/+$/, '');
    urlSet.set(key, {
      loc: live.loc,
      lastmod: live.lastmod || today,
      priority: live.priority || '0.80',
    });
  }

  urlSet.set(baseUrl, { loc: `${baseUrl}/`, lastmod: today, priority: '1.0' });
  urlSet.set(`${baseUrl}/blog`, { loc: `${baseUrl}/blog`, lastmod: today, priority: '0.9' });

  for (const post of posts.filter((p) => p.status === 'published')) {
    const loc = `${baseUrl}/blog/${post.slug}`;
    urlSet.set(loc.replace(/\/+$/, ''), {
      loc,
      lastmod: post.scheduledDate || today,
      priority: '0.85',
    });
  }

  for (const item of indexingItems) {
    if (item.url && item.status !== 'Draft') {
      urlSet.set(item.url.replace(/\/+$/, ''), {
        loc: item.url,
        lastmod: today,
        priority: '0.80',
      });
    }
  }

  const entries = Array.from(urlSet.values())
    .map(
      (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
}

export function generateRobotsTxt(site: SiteProfile | null): string {
  const baseUrl = normalizeDomain(site?.domain || 'https://www.dreamclerk.com');
  return `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml
`;
}

export function generateEditorialCoverDataUrl(opts: {
  title: string;
  category?: string;
  brandName?: string;
  domain?: string;
}): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dreamclerk warm ink backdrop (#0a0a0a) with paper-tinted architectural grid & brand orange (#fc5d15)
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, 1600, 900);

  // Subtle paper-toned architectural grid lines matching dreamclerk.com
  ctx.strokeStyle = 'rgba(244, 241, 234, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 80; x < 1600; x += 120) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 900);
    ctx.stroke();
  }
  for (let y = 80; y < 900; y += 120) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1600, y);
    ctx.stroke();
  }

  // Dreamclerk signature brand orange bar (#fc5d15)
  ctx.fillStyle = '#fc5d15';
  ctx.fillRect(96, 110, 148, 10);

  // Editorial warm paper right frame (#f4f1ea) with brand orange telemetry bars
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(1180, 110, 324, 680);
  ctx.strokeStyle = '#fc5d15';
  ctx.lineWidth = 4;
  ctx.strokeRect(1180, 110, 324, 680);

  const bars = [148, 224, 184, 256, 232];
  bars.forEach((w, idx) => {
    ctx.fillStyle = idx === 3 ? '#fc5d15' : '#0a0a0a';
    ctx.fillRect(1214, 230 + idx * 94, w, 30);
  });

  // Mono category label matching Dreamclerk JetBrains Mono style
  ctx.fillStyle = '#fc5d15';
  ctx.font = '600 24px "JetBrains Mono", ui-monospace, Menlo, monospace';
  ctx.fillText((opts.category || 'DREAMCLERK · PROOF OF WORK').toUpperCase().slice(0, 36), 96, 178);

  // Wrapped bold editorial headline in Dreamclerk Geist + warm paper ink
  ctx.fillStyle = '#f4f1ea';
  ctx.font = '700 66px "Geist", system-ui, -apple-system, sans-serif';
  const words = (opts.title || 'Online Internships & Proof-of-Work Hiring Guide').split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > 980 && current) {
      lines.push(current);
      current = word;
      if (lines.length === 4) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < 4) lines.push(current);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 96, 288 + idx * 88);
  });

  // Bottom editorial rule & Dreamclerk wordmark
  ctx.fillStyle = 'rgba(244, 241, 234, 0.2)';
  ctx.fillRect(96, 720, 980, 2);

  ctx.fillStyle = '#f4f1ea';
  ctx.font = '700 32px "Geist", system-ui, sans-serif';
  ctx.fillText((opts.brandName || 'dreamclerk').toLowerCase(), 96, 784);

  ctx.fillStyle = '#fc5d15';
  ctx.font = '500 24px "JetBrains Mono", ui-monospace, Menlo, monospace';
  const cleanHost = normalizeDomain(opts.domain || 'https://www.dreamclerk.com').replace(
    /^https?:\/\//,
    ''
  );
  ctx.fillText(`${cleanHost}/blog`, 340, 784);

  return canvas.toDataURL('image/png');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function applyArticleHeadMetadata(post: BlogPost | null, site: SiteProfile | null) {
  if (typeof document === 'undefined') return;
  const defaultTitle = 'Dreamclerk SEO & Traffic Command – RankPress';
  const defaultDesc =
    'Dreamclerk.com SEO optimization, viral news traffic pulling, 100/100 autonomous blog studio, Google Search Console analytics, and live Supabase Notify Me tracking.';

  document.title = post
    ? `${post.metaTitle || post.title} | ${site?.brandName || 'Dreamclerk'}`
    : defaultTitle;

  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };

  setMeta('meta[name="description"]', post ? post.metaDescription || post.excerpt : defaultDesc);
  setMeta('meta[property="og:title"]', post ? post.metaTitle || post.title : defaultTitle);
  setMeta('meta[property="og:description"]', post ? post.metaDescription || post.excerpt : defaultDesc);
  setMeta('meta[name="twitter:title"]', post ? post.metaTitle || post.title : defaultTitle);
  setMeta('meta[name="twitter:description"]', post ? post.metaDescription || post.excerpt : defaultDesc);

  const existingScript = document.getElementById('rankpress-article-schema');
  if (post) {
    const jsonLd = post.schemaJsonLd || buildArticleJsonLd(post, site);
    if (existingScript) {
      existingScript.textContent = jsonLd;
    } else {
      const script = document.createElement('script');
      script.id = 'rankpress-article-schema';
      script.type = 'application/ld+json';
      script.textContent = jsonLd;
      document.head.appendChild(script);
    }
  } else if (existingScript) {
    existingScript.remove();
  }
}
