import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BlogPost, SiteProfile } from '../types';
import {
  addHeadingIdsToHtml,
  applyArticleHeadMetadata,
  buildStandaloneHtmlExport,
  downloadTextFile,
  extractHeadingsFromMarkdown,
  normalizeDomain,
  renderSafeMarkdownHtml,
} from '../lib/seoUtils';
import { downloadBlogPostAsDoc } from '../lib/workspace';
import { StoredPostMedia } from '../lib/mediaStore';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import { ConfirmModal } from './ConfirmModal';
import { EditorialCover } from './EditorialCover';

interface LiveSupabasePostRow {
  id?: string;
  slug: string;
  title: string;
  excerpt?: string;
  meta_description?: string;
  published?: boolean;
  published_at?: string;
  created_at?: string;
  reading_time?: number;
  tags?: string[];
}

interface BlogHubViewProps {
  site: SiteProfile | null;
  posts: BlogPost[];
  selectedPostId: string | null;
  mediaMap: Record<string, StoredPostMedia>;
  onSelectPost: (postId: string | null) => void;
  onEditPost: (post: BlogPost) => void;
  onDeletePost: (post: BlogPost) => Promise<void>;
  onCreatePost: () => void;
  onExportGoogleDoc: (post: BlogPost) => Promise<string>;
  onMediaUpdated: (postId: string, media: Partial<StoredPostMedia>) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

export const BlogHubView: React.FC<BlogHubViewProps> = ({
  site,
  posts,
  selectedPostId,
  mediaMap,
  onSelectPost,
  onEditPost,
  onDeletePost,
  onCreatePost,
  onExportGoogleDoc,
  onMediaUpdated,
  onNotify,
}) => {
  const [hubTab, setHubTab] = useState<'live' | 'workspace'>('live');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [confirmDocOpen, setConfirmDocOpen] = useState(false);
  const [exportingDoc, setExportingDoc] = useState(false);
  const [pushingLive, setPushingLive] = useState(false);

  // Live Supabase posts state
  const [livePosts, setLivePosts] = useState<LiveSupabasePostRow[]>([]);
  const [loadingLivePosts, setLoadingLivePosts] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [sanitizingClaims, setSanitizingClaims] = useState(false);

  // Live Supabase post inline editor modal
  const [loadingEditSlug, setLoadingEditSlug] = useState<string | null>(null);
  const [editingLivePost, setEditingLivePost] = useState<{
    slug: string;
    title: string;
    excerpt: string;
    meta_description: string;
    body: string;
  } | null>(null);
  const [savingLiveEdit, setSavingLiveEdit] = useState(false);

  // Unified delete confirmation state (for either live Supabase or workspace blog)
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'live'; slug: string; title: string }
    | { kind: 'workspace'; post: BlogPost; alsoDeleteLive: boolean }
    | null
  >(null);
  const [deletingPost, setDeletingPost] = useState(false);

  const loadLiveSupabasePosts = useCallback(async () => {
    setLoadingLivePosts(true);
    setLiveError(null);
    try {
      const res = await apiFetch('/api/supabase/live-posts');
      const parsed = await parseJsonSafe<{ posts?: LiveSupabasePostRow[]; error?: string }>(res);
      if (!res.ok || !parsed.data) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Could not load live Supabase posts.');
      }
      setLivePosts(Array.isArray(parsed.data.posts) ? parsed.data.posts : []);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingLivePosts(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveSupabasePosts();
  }, [loadLiveSupabasePosts]);

  const filteredLivePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return livePosts;
    return livePosts.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q) ||
        (p.excerpt || '').toLowerCase().includes(q)
    );
  }, [livePosts, searchQuery]);

  const handleOpenLiveEdit = async (slug: string) => {
    setLoadingEditSlug(slug);
    try {
      const res = await apiFetch(`/api/supabase/posts/${encodeURIComponent(slug)}`);
      const parsed = await parseJsonSafe<{
        post?: {
          slug?: string;
          title?: string;
          excerpt?: string;
          meta_description?: string;
          body?: string;
        };
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.post) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Could not load post for editing.');
      }
      const p = parsed.data.post;
      setEditingLivePost({
        slug: p.slug || slug,
        title: p.title || '',
        excerpt: p.excerpt || '',
        meta_description: p.meta_description || '',
        body: p.body || '',
      });
    } catch (err) {
      onNotify(
        'error',
        'Could not load live post',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setLoadingEditSlug(null);
    }
  };

  const handleSaveLiveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLivePost) return;
    setSavingLiveEdit(true);
    try {
      const res = await apiFetch(`/api/supabase/posts/${encodeURIComponent(editingLivePost.slug)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editingLivePost.title,
          excerpt: editingLivePost.excerpt,
          meta_description: editingLivePost.meta_description,
          body: editingLivePost.body,
        }),
      });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        post?: LiveSupabasePostRow;
        liveUrl?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.success) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Could not update live post.');
      }
      setLivePosts((prev) =>
        prev.map((row) =>
          row.slug === editingLivePost.slug
            ? {
                ...row,
                title: parsed.data?.post?.title || editingLivePost.title,
                excerpt: parsed.data?.post?.excerpt || editingLivePost.excerpt,
                meta_description: parsed.data?.post?.meta_description || editingLivePost.meta_description,
              }
            : row
        )
      );
      onNotify(
        'success',
        'Updated live blog post on dreamclerk.com',
        parsed.data.liveUrl || `/blog/${editingLivePost.slug}`
      );
      setEditingLivePost(null);
    } catch (err) {
      onNotify(
        'error',
        'Failed to save live post edits',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSavingLiveEdit(false);
    }
  };

  const handleSanitizeLiveClaims = async () => {
    setSanitizingClaims(true);
    try {
      const res = await apiFetch('/api/supabase/sanitize-claims', { method: 'POST' });
      const parsed = await parseJsonSafe<{
        success?: boolean;
        updatedCount?: number;
        scanned?: number;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok || !parsed.data?.success) {
        throw new Error(parsed.data?.error || parsed.rawSnippet || 'Truthfulness scan failed.');
      }
      onNotify(
        'success',
        parsed.data.updatedCount ? 'Fixed unverified claims in live blogs' : 'All live blogs verified honest',
        parsed.data.message
      );
      await loadLiveSupabasePosts();
    } catch (err) {
      onNotify(
        'error',
        'Could not scan live blogs',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSanitizingClaims(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingPost(true);
    try {
      if (deleteTarget.kind === 'live') {
        const res = await apiFetch('/api/supabase/delete-post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: deleteTarget.slug }),
        });
        const parsed = await parseJsonSafe<{
          success?: boolean;
          deletedSlug?: string;
          error?: string;
        }>(res);
        if (!res.ok || !parsed.data?.success) {
          throw new Error(parsed.data?.error || parsed.rawSnippet || 'Delete failed.');
        }
        setLivePosts((prev) => prev.filter((p) => p.slug !== deleteTarget.slug));
        onNotify(
          'success',
          'Deleted blog post from live dreamclerk.com',
          `/blog/${deleteTarget.slug} removed from Supabase & IndexNow notified.`
        );
      } else {
        await onDeletePost(deleteTarget.post);
        if (deleteTarget.alsoDeleteLive && deleteTarget.post.slug) {
          const res = await apiFetch('/api/supabase/delete-post', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug: deleteTarget.post.slug }),
          }).catch(() => null);
          if (res?.ok) {
            setLivePosts((prev) => prev.filter((p) => p.slug !== deleteTarget.post.slug));
          }
        }
        onNotify(
          'success',
          'Blog post deleted',
          deleteTarget.alsoDeleteLive
            ? `Removed "${deleteTarget.post.title}" from workspace and live Supabase.`
            : `Removed "${deleteTarget.post.title}" from workspace.`
        );
      }
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        'error',
        'Failed to delete blog post',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setDeletingPost(false);
    }
  };

  const visiblePosts = useMemo(() => {
    const published = posts.filter((p) => p.status === 'published');
    return published.length > 0 ? published : posts;
  }, [posts]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of visiblePosts) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set)];
  }, [visiblePosts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visiblePosts.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.primaryKeyword.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q)
      );
    });
  }, [visiblePosts, searchQuery, categoryFilter]);

  const activePost = useMemo(
    () => (selectedPostId ? posts.find((p) => p.id === selectedPostId) || null : null),
    [posts, selectedPostId]
  );

  // Dynamically inject per-article SEO meta tags & Schema.org JSON-LD into document.head
  useEffect(() => {
    applyArticleHeadMetadata(activePost, site);
    return () => applyArticleHeadMetadata(null, site);
  }, [activePost, site]);

  // Reading progress indicator in Reader View
  useEffect(() => {
    if (!activePost) {
      setScrollProgress(0);
      return;
    }
    const onScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.round((window.scrollY / docHeight) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [activePost]);

  const handleShareCopy = async (post: BlogPost) => {
    const shareUrl = `${normalizeDomain(site?.domain || window.location.origin)}/blog/${post.slug}`;
    await navigator.clipboard.writeText(shareUrl);
    onNotify('success', 'Article link copied', shareUrl);
  };

  const handleDownloadHtml = (post: BlogPost) => {
    const html = buildStandaloneHtmlExport(post, site);
    downloadTextFile(`${post.slug}.html`, html, 'text/html');
    onNotify('success', 'Exported standalone SEO HTML package');
  };

  const handleConfirmDocExport = async () => {
    if (!activePost) return;
    setExportingDoc(true);
    try {
      await onExportGoogleDoc(activePost);
      setConfirmDocOpen(false);
    } finally {
      setExportingDoc(false);
    }
  };

  const handlePushLiveSupabase = async (post: BlogPost) => {
    setPushingLive(true);
    try {
      const res = await apiFetch('/api/supabase/publish-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: post.title,
          slug: post.slug,
          category: post.category,
          status: 'published',
          primaryKeyword: post.primaryKeyword,
          secondaryKeywords: post.secondaryKeywords,
          metaTitle: post.metaTitle,
          metaDescription: post.metaDescription,
          excerpt: post.excerpt,
          keyTakeaways: post.keyTakeaways,
          contentMarkdown: post.contentMarkdown,
          contentHtml: renderSafeMarkdownHtml(post.contentMarkdown),
          faqs: post.faqs,
          internalLinks: post.internalLinks,
          schemaJsonLd: post.schemaJsonLd,
          coverImageUrl: post.coverImageUrl,
          seoScore: post.seoScore,
          wordCount: post.wordCount,
          readTimeMinutes: post.readTimeMinutes,
          domain: site?.domain || 'https://www.dreamclerk.com',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Supabase publish failed.');
      if (data.liveSsrMismatch) {
        onNotify(
          'info',
          'Saved to Supabase — apply Blog SSR Fix to show on dreamclerk.com',
          `Live URL returned HTTP ${data.liveHttpStatus}. Apply the blog.functions.ts fix in Landing & GSC so Cloudflare renders Supabase posts permanently.`
        );
      } else {
        onNotify(
          'success',
          'Published live to dreamclerk.com (Supabase)',
          `${data.liveUrl} · IndexNow HTTP ${data.indexNowStatus || 'OK'}`
        );
      }
    } catch (err) {
      onNotify(
        'error',
        'Supabase live push failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setPushingLive(false);
    }
  };

  // ARTICLE READER VIEW
  if (activePost) {
    const headings = extractHeadingsFromMarkdown(activePost.contentMarkdown);
    const articleHtml = addHeadingIdsToHtml(renderSafeMarkdownHtml(activePost.contentMarkdown));
    const media = mediaMap[activePost.id];
    const relatedPosts = visiblePosts.filter((p) => p.id !== activePost.id).slice(0, 3);
    const ctaTargetUrl = normalizeDomain(
      site?.ctaUrl || site?.domain || 'https://www.dreamclerk.com/internship-tracks'
    );

    return (
      <div className="space-y-6">
        {/* Reading Progress Bar */}
        <div className="fixed top-0 left-0 right-0 h-1 bg-[#ece8de] z-40">
          <div
            className="h-full bg-[#fc5d15] transition-transform duration-150 origin-left"
            style={{ transform: `scaleX(${scrollProgress / 100})` }}
          />
        </div>

        {/* Top Reader Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-200">
          <button
            type="button"
            onClick={() => onSelectPost(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 hover:text-neutral-950 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            All Blog Hub Articles
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleShareCopy(activePost)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Copy Share Link
            </button>
            <button
              type="button"
              onClick={() => handleDownloadHtml(activePost)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              HTML + JSON-LD
            </button>
            <button
              type="button"
              onClick={() => {
                downloadBlogPostAsDoc(activePost, site?.brandName || 'RankPress');
                onNotify('success', 'Downloaded .DOC file');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-orange-600" />
              .DOC
            </button>
            <button
              type="button"
              onClick={() => handlePushLiveSupabase(activePost)}
              disabled={pushingLive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              {pushingLive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
              ) : (
                <Database className="w-3.5 h-3.5 text-orange-500" />
              )}
              {pushingLive ? 'Pushing Live...' : 'Push Live to Supabase'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDocOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-orange-600" />
              Google Docs
            </button>
            <button
              type="button"
              onClick={() => onEditPost(activePost)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit in Studio
            </button>
            <button
              type="button"
              onClick={() =>
                setDeleteTarget({ kind: 'workspace', post: activePost, alsoDeleteLive: true })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        {/* Main Editorial Article Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Primary Prose Column — Dreamclerk Editorial Paper Surface */}
          <article className="lg:col-span-8 bg-[#f4f1ea] border border-[#0a0a0a]/15 rounded-xl p-6 sm:p-10">
            <div className="text-xs font-mono text-neutral-600 flex flex-wrap items-center gap-2 mb-4">
              <span className="font-bold text-[#b8430d] uppercase tracking-wider">
                {activePost.category || 'Editorial'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activePost.scheduledDate || 'Published'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{activePost.readTimeMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {activePost.wordCount.toLocaleString()} words
              </span>
            </div>

            <h1 className="text-3xl sm:text-[42px] font-bold tracking-tight text-[#0a0a0a] leading-[1.08]">
              {activePost.title}
            </h1>

            {activePost.excerpt && (
              <p className="mt-4 font-editorial-serif italic text-xl sm:text-2xl text-[#0a0a0a]/80 leading-snug">
                {activePost.excerpt}
              </p>
            )}

            {/* 16:9 Discover-Ready Hero Cover */}
            <div className="mt-7">
              <EditorialCover
                src={media?.coverDataUrl || activePost.coverImageUrl}
                title={activePost.title}
                category={activePost.category}
                brandName={site?.brandName || 'dreamclerk'}
                className="rounded-xl border border-[#0a0a0a]/15"
              />
            </div>

            {/* Executive Key Takeaways */}
            {activePost.keyTakeaways.length > 0 && (
              <div className="mt-8 border border-[#0a0a0a]/12 rounded-xl bg-[#ece8de] p-6">
                <h2 className="text-xs font-mono uppercase tracking-wider font-bold text-[#b8430d] mb-3">
                  Key Takeaways
                </h2>
                <ul className="space-y-2.5 text-sm text-[#0a0a0a]">
                  {activePost.keyTakeaways.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-[#fc5d15] font-bold mt-0.5">
                        0{idx + 1}.
                      </span>
                      <span className="leading-relaxed">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Sanitized Long-Form Editorial Prose */}
            <div
              className="editorial-prose mt-8 max-w-[72ch]"
              dangerouslySetInnerHTML={{ __html: articleHtml }}
            />

            {/* Interactive FAQ Accordion */}
            {activePost.faqs.length > 0 && (
              <section className="mt-12 pt-8 border-t border-[#0a0a0a]/15">
                <h2 className="text-xl font-bold text-[#0a0a0a] mb-4">
                  Frequently Asked Questions
                </h2>
                <div className="divide-y divide-[#0a0a0a]/12 border border-[#0a0a0a]/15 rounded-xl overflow-hidden bg-white">
                  {activePost.faqs.map((faq, idx) => {
                    const expanded = openFaqIndex === idx;
                    return (
                      <div key={idx} className="bg-white">
                        <button
                          type="button"
                          onClick={() => setOpenFaqIndex(expanded ? null : idx)}
                          className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#f4f1ea]/60 transition-colors"
                        >
                          <span className="text-sm font-semibold text-[#0a0a0a]">
                            {faq.question}
                          </span>
                          {expanded ? (
                            <ChevronUp className="w-4 h-4 text-[#fc5d15] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-neutral-500 shrink-0" />
                          )}
                        </button>
                        {expanded && (
                          <div className="px-5 pb-4 text-sm text-neutral-700 leading-relaxed">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Dreamclerk Conversion CTA Banner */}
            <section className="mt-12 border border-[#1c1c1c] rounded-xl bg-[#0a0a0a] text-[#f4f1ea] p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div>
                <div className="text-xs text-[#fc5d15] font-mono uppercase tracking-wider font-semibold">
                  {site?.brandName || 'dreamclerk'} · Proof of Work
                </div>
                <h2 className="text-lg font-bold mt-1 text-[#f4f1ea]">
                  {site?.ctaHeadline || 'Turn your skills into verified proof of work on Dreamclerk'}
                </h2>
                <p className="text-xs text-[#a8a49c] mt-1">
                  Continue directly to {site?.domain || 'https://www.dreamclerk.com'} to join live
                  internship tracks or hire verified builders.
                </p>
              </div>
              <a
                href={ctaTargetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Visit {site?.brandName || 'Dreamclerk'}
                <ArrowUpRight className="w-4 h-4" />
              </a>
            </section>
          </article>

          {/* Right Sticky Rail: Table of Contents + Related Articles */}
          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">
            {headings.length > 0 && (
              <div className="border border-neutral-200 rounded-xl bg-white p-5">
                <h2 className="text-xs font-bold text-neutral-950 mb-3">On This Page</h2>
                <nav className="space-y-2 text-xs">
                  {headings.map((h) => (
                    <a
                      key={h.id}
                      href={`#${h.id}`}
                      className={`block text-neutral-600 hover:text-orange-600 transition-colors leading-snug ${
                        h.level === 3 ? 'pl-3 text-neutral-500' : 'font-medium'
                      }`}
                    >
                      {h.text}
                    </a>
                  ))}
                </nav>
              </div>
            )}

            <div className="border border-neutral-200 rounded-xl bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-neutral-950">SEO Signals Injected</h2>
                <span className="font-mono tabular-nums text-xs font-bold text-orange-600">
                  {activePost.seoScore}/100
                </span>
              </div>
              <div className="text-xs text-neutral-600 space-y-1.5">
                <div>Primary keyword: {activePost.primaryKeyword}</div>
                <div>Schema: Article · BreadcrumbList · FAQPage</div>
                <div>Discover meta: max-image-preview:large</div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(activePost.schemaJsonLd || '');
                  onNotify('success', 'Copied Article + FAQ JSON-LD');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-neutral-50 border border-neutral-300 hover:bg-neutral-100 rounded-lg transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Live JSON-LD
              </button>
            </div>

            {relatedPosts.length > 0 && (
              <div className="border border-neutral-200 rounded-xl bg-white p-5 space-y-3">
                <h2 className="text-xs font-bold text-neutral-950">Keep Reading</h2>
                <div className="divide-y divide-neutral-100">
                  {relatedPosts.map((rp) => (
                    <button
                      key={rp.id}
                      type="button"
                      onClick={() => {
                        onSelectPost(rp.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="w-full text-left py-3 first:pt-0 last:pb-0 group"
                    >
                      <div className="text-xs font-semibold text-neutral-950 group-hover:text-orange-600 transition-colors line-clamp-2">
                        {rp.title}
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-1">
                        {rp.category} · {rp.readTimeMinutes} min read
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        <ConfirmModal
          open={confirmDocOpen}
          title="Export Article to Google Docs?"
          description="RankPress will create a new Google Doc with this published article, SEO metadata, FAQs, and Crowd Distribution Kit."
          details={[`Title: ${activePost.title}`, `Word count: ${activePost.wordCount.toLocaleString()}`]}
          confirmLabel="Create Google Doc"
          busy={exportingDoc}
          onConfirm={handleConfirmDocExport}
          onCancel={() => setConfirmDocOpen(false)}
        />

        <ConfirmModal
          open={Boolean(deleteTarget)}
          title="Delete Blog Post Permanently?"
          description="This permanently removes the article from your workspace and (if published) from live dreamclerk.com Supabase."
          details={
            deleteTarget?.kind === 'workspace'
              ? [
                  `Title: ${deleteTarget.post.title}`,
                  `Slug: /blog/${deleteTarget.post.slug}`,
                ]
              : []
          }
          confirmLabel="Delete Permanently"
          busy={deletingPost}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    );
  }

  // PUBLIC BLOG HUB FEED VIEW
  const featuredPost = filteredPosts[0] || null;
  const remainingPosts = filteredPosts.slice(1);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#0a0a0a]/15 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
            dreamclerk.com/blog · Native Editorial Preview
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0a0a0a] tracking-tight mt-0.5">
            {site?.brandName ? `${site.brandName} Editorial Journal` : 'Dreamclerk Blog Hub'}
          </h1>
          <p className="font-editorial-serif italic text-lg text-neutral-700 mt-0.5">
            Styled to mirror dreamclerk.com typography, warm paper canvas, and live Supabase publishing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[#ece8de] rounded-lg border border-[#0a0a0a]/12">
            <button
              type="button"
              onClick={() => setHubTab('live')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                hubTab === 'live'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-[#fc5d15]" />
              Live on dreamclerk.com ({livePosts.length})
            </button>
            <button
              type="button"
              onClick={() => setHubTab('workspace')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                hubTab === 'workspace'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Workspace Drafts ({posts.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title or slug..."
              className="pl-9 pr-3 py-2 text-xs bg-white border border-[#0a0a0a]/15 rounded-lg focus:outline-none focus:border-[#fc5d15] w-52"
            />
          </div>

          {hubTab === 'live' ? (
            <button
              type="button"
              onClick={() => void loadLiveSupabasePosts()}
              disabled={loadingLivePosts}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLivePosts ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          ) : (
            <div className="inline-flex items-center gap-1 p-1 bg-[#ece8de] rounded-lg">
              {categories.slice(0, 5).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                      : 'text-neutral-700 hover:text-[#0a0a0a]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LIVE SUPABASE POSTS TABLE WITH DELETE */}
      {hubTab === 'live' && (
        <section className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f4f1ea] border-b border-[#0a0a0a]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-[#0a0a0a] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#fc5d15]" />
              <span>
                Live Supabase Blog Posts on dreamclerk.com ({filteredLivePosts.length})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSanitizeLiveClaims()}
                disabled={sanitizingClaims}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0a0a0a] bg-white hover:bg-[#ece8de] border border-[#0a0a0a]/20 rounded-lg disabled:opacity-60 transition-colors"
                title="Scan live Supabase blogs and rewrite any unverified past graduate/salary claims into honest phrasing"
              >
                {sanitizingClaims ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                )}
                {sanitizingClaims ? 'Scanning Live Blogs...' : 'Fix Unverified Claims'}
              </button>
              <span className="text-[11px] font-mono text-neutral-600 hidden md:inline">
                Edit or delete updates dreamclerk.com &amp; pings IndexNow
              </span>
            </div>
          </div>

          {liveError ? (
            <div className="p-6 text-xs text-red-700 bg-red-50">{liveError}</div>
          ) : loadingLivePosts && livePosts.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-600 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#fc5d15]" />
              <span>Loading live dreamclerk.com posts from Supabase...</span>
            </div>
          ) : filteredLivePosts.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-600">
              No live Supabase blog posts match your search.
            </div>
          ) : (
            <div className="divide-y divide-[#0a0a0a]/10">
              {filteredLivePosts.map((lp) => (
                <div
                  key={lp.slug}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f4f1ea]/40 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span
                        className={`font-bold uppercase ${
                          lp.published ? 'text-emerald-700' : 'text-[#b8430d]'
                        }`}
                      >
                        {lp.published ? 'Live' : 'Draft'}
                      </span>
                      <span className="text-neutral-400">·</span>
                      <span className="text-neutral-500">
                        {(lp.published_at || lp.created_at || '').slice(0, 10) || '—'}
                      </span>
                      {lp.reading_time ? (
                        <>
                          <span className="text-neutral-400">·</span>
                          <span className="text-neutral-500">{lp.reading_time} min</span>
                        </>
                      ) : null}
                    </div>
                    <div className="text-sm font-bold text-[#0a0a0a] mt-0.5 truncate">
                      {lp.title || lp.slug}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-500 truncate">
                      /blog/{lp.slug}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`https://www.dreamclerk.com/blog/${lp.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-[#f4f1ea] hover:bg-[#ece8de] border border-[#0a0a0a]/15 rounded-lg"
                    >
                      View Live
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleOpenLiveEdit(lp.slug)}
                      disabled={loadingEditSlug === lp.slug}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0a0a0a] bg-white hover:bg-[#f4f1ea] border border-[#0a0a0a]/20 rounded-lg transition-colors disabled:opacity-60"
                      title={`Edit /blog/${lp.slug} directly in Supabase`}
                    >
                      {loadingEditSlug === lp.slug ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
                      ) : (
                        <Edit3 className="w-3.5 h-3.5" />
                      )}
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          kind: 'live',
                          slug: lp.slug,
                          title: lp.title || lp.slug,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors"
                      title={`Delete /blog/${lp.slug}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* WORKSPACE ARTICLES VIEW WITH DELETE */}
      {hubTab === 'workspace' &&
        (filteredPosts.length === 0 ? (
          <div className="border border-[#0a0a0a]/15 rounded-xl bg-white p-14 text-center">
            <p className="text-base font-bold text-[#0a0a0a]">
              Your Dreamclerk Blog Hub is ready for its first 100/100 story
            </p>
            <p className="text-sm text-neutral-600 mt-1.5 max-w-md mx-auto">
              Publish an article from Daily Traffic Engine to preview it in Dreamclerk&apos;s
              exact editorial design system and push it live to Supabase.
            </p>
            <button
              type="button"
              onClick={onCreatePost}
              className="mt-5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors"
            >
              Create First Blog Post
            </button>
          </div>
        ) : (
          <>
            {/* Featured Hero Story */}
            {featuredPost && (
              <article className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden">
                <div className="lg:col-span-7">
                  <EditorialCover
                    src={mediaMap[featuredPost.id]?.coverDataUrl || featuredPost.coverImageUrl}
                    title={featuredPost.title}
                    category={featuredPost.category}
                    brandName={site?.brandName || 'dreamclerk'}
                    aspectClass="aspect-[16/9] lg:h-full"
                    className="border-0 rounded-none"
                  />
                </div>
                <div className="lg:col-span-5 p-6 lg:p-8 flex flex-col justify-between bg-[#f4f1ea]/50">
                  <div>
                    <div className="text-xs font-mono text-neutral-600 flex flex-wrap items-center gap-2 mb-3">
                      <span className="font-bold text-[#b8430d] uppercase">
                        {featuredPost.category || 'Featured'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{featuredPost.scheduledDate || 'Latest'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{featuredPost.readTimeMinutes} min read</span>
                    </div>
                    <h2 className="text-2xl font-bold text-[#0a0a0a] leading-snug tracking-tight">
                      {featuredPost.title}
                    </h2>
                    <p className="mt-3 font-editorial-serif italic text-base text-neutral-700 leading-relaxed line-clamp-3">
                      {featuredPost.excerpt || featuredPost.metaDescription}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#0a0a0a]/12 flex items-center justify-between gap-3">
                    <span className="text-xs text-neutral-600 font-mono tabular-nums">
                      SEO {featuredPost.seoScore}/100 · {featuredPost.wordCount.toLocaleString()} words
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'workspace',
                            post: featuredPost,
                            alsoDeleteLive: true,
                          })
                        }
                        className="p-2 text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors"
                        title="Delete blog post"
                        aria-label="Delete blog post"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPost(featuredPost.id)}
                        className="px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Read Article
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            )}

            {/* Editorial Grid */}
            {remainingPosts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {remainingPosts.map((post) => (
                  <article
                    key={post.id}
                    className="border border-[#0a0a0a]/15 rounded-xl bg-white overflow-hidden flex flex-col justify-between hover:border-[#fc5d15] transition-colors"
                  >
                    <div>
                      <EditorialCover
                        src={mediaMap[post.id]?.coverDataUrl || post.coverImageUrl}
                        title={post.title}
                        category={post.category}
                        brandName={site?.brandName || 'dreamclerk'}
                        className="border-0 border-b border-[#0a0a0a]/10 rounded-none"
                      />
                      <div className="p-5">
                        <div className="text-xs font-mono text-neutral-500 flex items-center gap-2 mb-2">
                          <span className="font-bold text-[#b8430d] uppercase">
                            {post.category || 'Editorial'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{post.readTimeMinutes} min read</span>
                        </div>
                        <h3 className="text-base font-bold text-[#0a0a0a] leading-snug line-clamp-2">
                          {post.title}
                        </h3>
                        <p className="mt-2 text-xs text-neutral-600 leading-relaxed line-clamp-3">
                          {post.excerpt || post.metaDescription}
                        </p>
                      </div>
                    </div>
                    <div className="px-5 py-3.5 border-t border-neutral-100 flex items-center justify-between text-xs bg-[#f4f1ea]/40">
                      <span className="text-neutral-600 font-mono tabular-nums">
                        SEO {post.seoScore}/100
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'workspace',
                              post,
                              alsoDeleteLive: true,
                            })
                          }
                          className="inline-flex items-center gap-1 text-red-700 hover:text-red-800 font-semibold"
                          title="Delete blog post"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPost(post.id)}
                          className="font-bold text-[#b8430d] hover:text-[#fc5d15]"
                        >
                          Read Story &rarr;
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        ))}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'live'
            ? 'Delete Live Blog Post from dreamclerk.com?'
            : 'Delete Blog Post Permanently?'
        }
        description={
          deleteTarget?.kind === 'live'
            ? 'This permanently deletes the blog row from your live Supabase database and notifies IndexNow.'
            : 'This permanently deletes the blog from your workspace and also removes its matching live slug from Supabase if published.'
        }
        details={
          deleteTarget?.kind === 'live'
            ? [
                `Title: ${deleteTarget.title}`,
                `Live URL: https://www.dreamclerk.com/blog/${deleteTarget.slug}`,
              ]
            : deleteTarget?.kind === 'workspace'
              ? [
                  `Title: ${deleteTarget.post.title}`,
                  `Slug: /blog/${deleteTarget.post.slug}`,
                ]
              : []
        }
        confirmLabel="Delete Permanently"
        busy={deletingPost}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {editingLivePost && (
        <div
          className="fixed inset-0 z-50 bg-[#0a0a0a]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-live-post-title"
        >
          <form
            onSubmit={handleSaveLiveEdit}
            className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#f4f1ea] border border-[#0a0a0a]/20 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-white border-b border-[#0a0a0a]/15 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id="edit-live-post-title" className="text-sm font-bold text-[#0a0a0a]">
                  Edit Live Supabase Blog Post
                </h2>
                <div className="text-[11px] font-mono text-neutral-500 truncate">
                  https://www.dreamclerk.com/blog/{editingLivePost.slug}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingLivePost(null)}
                className="p-1.5 text-neutral-500 hover:text-[#0a0a0a] rounded-lg"
                aria-label="Close editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#0a0a0a] mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editingLivePost.title}
                  onChange={(e) =>
                    setEditingLivePost((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-[#0a0a0a] mb-1">Excerpt / Summary</label>
                  <textarea
                    rows={3}
                    value={editingLivePost.excerpt}
                    onChange={(e) =>
                      setEditingLivePost((prev) =>
                        prev ? { ...prev, excerpt: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0a0a0a] mb-1">Meta Description</label>
                  <textarea
                    rows={3}
                    value={editingLivePost.meta_description}
                    onChange={(e) =>
                      setEditingLivePost((prev) =>
                        prev ? { ...prev, meta_description: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#0a0a0a] mb-1">
                  Article Markdown Body
                </label>
                <textarea
                  rows={14}
                  required
                  value={editingLivePost.body}
                  onChange={(e) =>
                    setEditingLivePost((prev) => (prev ? { ...prev, body: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#0a0a0a]/20 rounded-lg font-mono text-[11px] leading-relaxed focus:outline-none focus:border-[#fc5d15]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#0a0a0a]/15 flex items-center justify-between gap-3">
              <span className="text-[11px] text-neutral-500">
                Truthfulness guard automatically runs on save &amp; pings IndexNow.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLivePost(null)}
                  disabled={savingLiveEdit}
                  className="px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLiveEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg disabled:opacity-60"
                >
                  {savingLiveEdit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {savingLiveEdit ? 'Saving Live...' : 'Save Live to dreamclerk.com'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
