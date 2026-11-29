import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Unlink,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';
import {
  BrandPosterSpec,
  BuilderImageStyle,
  LinkedInPostBuilder,
} from './LinkedInPostBuilder';

type LinkedInPostStyle = 'contrarian' | 'playbook' | 'story' | 'hiring-alert';
type LinkedInImageStyle = BuilderImageStyle;
type LinkedInAspectRatio = '4:3' | '1:1' | '16:9';

interface LinkedInProfile {
  memberUrn: string;
  fullName: string;
  email: string;
  avatarUrl: string;
  expiresAt: string | null;
  scopes: string[];
}

interface LinkedInHistoryRecord {
  id: string;
  blogSlug: string;
  blogTitle: string;
  blogUrl: string;
  utmUrl: string;
  postUrn: string;
  postUrl: string;
  style: LinkedInPostStyle;
  commentary: string;
  firstComment: string;
  firstCommentPosted: boolean;
  hasImage?: boolean;
  imageUrn?: string;
  status: 'published' | 'failed';
  trigger: 'auto-on-publish' | 'manual' | 'scheduled' | 'clerk';
  publishedAt: string;
  error?: string;
}

interface ScheduledTimerItem {
  id: string;
  label: string;
  runAt: string;
  status: string;
  note?: string;
}

interface LinkedInStatusData {
  configured: boolean;
  connected: boolean;
  profile: LinkedInProfile | null;
  autoPostOnBlogPublish: boolean;
  autoGenerateImage: boolean;
  defaultStyle: LinkedInPostStyle;
  defaultImageStyle: LinkedInImageStyle;
  defaultIncludeLinkInBody: boolean;
  redirectUri: string;
  devRedirectUri: string;
  sharedRedirectUri: string;
  stats: {
    publishedCount: number;
    autoPostedCount: number;
    scheduledCount: number;
  };
  postedSlugs: string[];
  history: LinkedInHistoryRecord[];
  scheduledTimers: ScheduledTimerItem[];
}

interface PublishedBlogRow {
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
  liveUrl?: string;
  source?: 'supabase' | 'sitemap';
}

interface LinkedInGrowthViewProps {
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const STYLE_OPTIONS: Array<{ id: LinkedInPostStyle; label: string }> = [
  { id: 'contrarian', label: 'Contrarian Hook' },
  { id: 'playbook', label: 'Action Playbook' },
  { id: 'story', label: 'Founder Story' },
  { id: 'hiring-alert', label: 'Hiring Alert' },
];



function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function nextIstPeakTime(hourIst: number, minuteIst: number): Date {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(now.getTime() + istOffsetMs);
  const targetIst = new Date(nowIst);
  targetIst.setUTCHours(hourIst, minuteIst, 0, 0);
  if (targetIst.getTime() <= nowIst.getTime() + 5 * 60_000) {
    targetIst.setUTCDate(targetIst.getUTCDate() + 1);
  }
  return new Date(targetIst.getTime() - istOffsetMs);
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const LinkedInGrowthView: React.FC<LinkedInGrowthViewProps> = ({ onNotify }) => {
  const [status, setStatus] = useState<LinkedInStatusData | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [blogs, setBlogs] = useState<PublishedBlogRow[]>([]);
  const [loadingBlogs, setLoadingBlogs] = useState(true);

  const [connecting, setConnecting] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [scheduling, setScheduling] = useState(false);

  const [leftTab, setLeftTab] = useState<'blogs' | 'history'>('blogs');
  const [blogFilter, setBlogFilter] = useState<'all' | 'unshared' | 'shared'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBlog, setSelectedBlog] = useState<PublishedBlogRow | null>(null);

  const [postStyle, setPostStyle] = useState<LinkedInPostStyle>('contrarian');
  const [postFormat, setPostFormat] = useState<string>('');
  const [postFormatLabel, setPostFormatLabel] = useState<string>('');
  const [includeLinkInBody, setIncludeLinkInBody] = useState(true);
  const [commentary, setCommentary] = useState('');
  const [firstComment, setFirstComment] = useState('');
  const [utmUrl, setUtmUrl] = useState('');
  const [postFirstComment, setPostFirstComment] = useState(false);

  // Dreamclerk Orange / White / Black HTML Post Builder state
  const [imageStyle, setImageStyle] = useState<LinkedInImageStyle>('editorial-poster');
  const [aspectRatio, setAspectRatio] = useState<LinkedInAspectRatio>('4:3');
  const [customImagePrompt, setCustomImagePrompt] = useState('');
  const [generatedImageUrl, setGeneratedImageUrl] = useState('');
  const [standaloneHtml, setStandaloneHtml] = useState('');
  const [renderingPoster, setRenderingPoster] = useState(false);
  const [imageError, setImageError] = useState('');
  const [posterSpec, setPosterSpec] = useState<BrandPosterSpec>({
    kicker: 'DREAMCLERK PLAYBOOK',
    headline: 'Build Verifiable Proof of Work That Gets You Hired',
    accentPhrase: 'Proof of Work',
    statValue: '3X',
    statLabel: 'More recruiter callbacks',
    showStat: true,
    takeaways: [
      'Ship weekly real-world projects instead of generic PDF resumes',
      'Back every skill claim with live links and verified logs',
      'Read the full actionable career breakdown on Dreamclerk',
    ],
    motif: 'growth-bars',
    footerUrl: 'dreamclerk.com/blog',
    ctaText: 'READ FULL GUIDE',
    logoStyle: 'orbital-full',
  });

  const [scheduleInput, setScheduleInput] = useState(() =>
    toLocalDateTimeInputValue(nextIstPeakTime(18, 30))
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showExpandedPreview, setShowExpandedPreview] = useState(false);

  const loadLinkedInStatus = useCallback(async () => {
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await apiFetch(`/api/linkedin/status?origin=${originParam}`);
      const parsed = await parseJsonSafe<LinkedInStatusData & { error?: string }>(res);
      const data = parsed.data;
      if (parsed.ok && data) {
        setStatus(data);
        setPostStyle((prev) => prev || data.defaultStyle || 'contrarian');
        if (data.defaultImageStyle) setImageStyle(data.defaultImageStyle);
        setIncludeLinkInBody(data.defaultIncludeLinkInBody !== false);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadPublishedBlogs = useCallback(async () => {
    setLoadingBlogs(true);
    try {
      const res = await apiFetch('/api/linkedin/blogs');
      const parsed = await parseJsonSafe<{ ok?: boolean; blogs?: PublishedBlogRow[] }>(res);
      const data = parsed.data;
      const list = Array.isArray(data?.blogs) ? data.blogs.filter((b) => b.slug) : [];
      setBlogs(list);
      setSelectedBlog((prev) => {
        if (prev) {
          const match = list.find((b) => b.slug === prev.slug);
          if (match) return match;
        }
        return list[0] || null;
      });
    } catch {
      // ignore
    } finally {
      setLoadingBlogs(false);
    }
  }, []);

  useEffect(() => {
    void loadLinkedInStatus();
    void loadPublishedBlogs();
  }, [loadLinkedInStatus, loadPublishedBlogs]);

  useEffect(() => {
    if (!selectedBlog) return;
    setPosterSpec((prev) => ({
      ...prev,
      headline: selectedBlog.title || prev.headline,
      footerUrl: `dreamclerk.com/blog/${selectedBlog.slug}`,
    }));
  }, [selectedBlog?.slug, selectedBlog?.title]);

  // Listen for OAuth popup completion postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'LINKEDIN_OAUTH_SUCCESS') {
        setConnecting(false);
        onNotify(
          'success',
          'LinkedIn profile connected',
          event.data.fullName
            ? `Connected as ${event.data.fullName}. Ready to publish Dreamclerk blog posts & brand visuals.`
            : 'Personal LinkedIn account connected.'
        );
        void loadLinkedInStatus();
      } else if (event.data?.type === 'LINKEDIN_OAUTH_ERROR') {
        setConnecting(false);
        onNotify(
          'error',
          'LinkedIn connection failed',
          String(event.data.error || 'Could not complete LinkedIn authorization.')
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [loadLinkedInStatus, onNotify]);

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify('info', `Copied ${label}`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      onNotify('error', 'Copy failed', 'Select and copy the text manually.');
    }
  };

  const handleConnectLinkedIn = async () => {
    setConnecting(true);
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await apiFetch(`/api/linkedin/auth-url?origin=${originParam}`);
      const parsed = await parseJsonSafe<{ url?: string; error?: string }>(res);
      const data = parsed.data;
      if (!parsed.ok || !data?.url) {
        throw new Error(data?.error || 'Unable to generate LinkedIn authorization URL.');
      }
      const popup = window.open(data.url, 'linkedin_oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnecting(false);
        onNotify(
          'error',
          'Popup blocked',
          'Allow popups for this dashboard to sign in with LinkedIn.'
        );
      }
    } catch (err) {
      setConnecting(false);
      onNotify(
        'error',
        'LinkedIn setup needed',
        err instanceof Error ? err.message : 'Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET.'
      );
    }
  };

  const handleDisconnectLinkedIn = async () => {
    try {
      const res = await apiFetch('/api/linkedin/disconnect', { method: 'POST' });
      if (res.ok) {
        onNotify('info', 'LinkedIn disconnected');
        void loadLinkedInStatus();
      }
    } catch {
      onNotify('error', 'Failed to disconnect LinkedIn');
    }
  };

  const handleUpdateSettings = async (patch: {
    autoPostOnBlogPublish?: boolean;
    autoGenerateImage?: boolean;
    defaultStyle?: LinkedInPostStyle;
    defaultImageStyle?: LinkedInImageStyle;
    defaultIncludeLinkInBody?: boolean;
  }) => {
    setSavingSettings(true);
    try {
      const res = await apiFetch('/api/linkedin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        autoPostOnBlogPublish?: boolean;
        autoGenerateImage?: boolean;
        defaultStyle?: LinkedInPostStyle;
        defaultImageStyle?: LinkedInImageStyle;
        defaultIncludeLinkInBody?: boolean;
      }>(res);
      const data = parsed.data;
      if (parsed.ok && data?.ok) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                autoPostOnBlogPublish:
                  data.autoPostOnBlogPublish ?? prev.autoPostOnBlogPublish,
                autoGenerateImage: data.autoGenerateImage ?? prev.autoGenerateImage,
                defaultStyle: data.defaultStyle ?? prev.defaultStyle,
                defaultImageStyle: data.defaultImageStyle ?? prev.defaultImageStyle,
                defaultIncludeLinkInBody:
                  data.defaultIncludeLinkInBody ?? prev.defaultIncludeLinkInBody,
              }
            : prev
        );
        if (typeof patch.autoPostOnBlogPublish === 'boolean') {
          onNotify(
            'success',
            patch.autoPostOnBlogPublish
              ? 'Auto-post on blog publish enabled'
              : 'Auto-post on blog publish paused'
          );
        } else if (typeof patch.autoGenerateImage === 'boolean') {
          onNotify(
            'success',
            patch.autoGenerateImage
              ? 'Auto Dreamclerk brand visual enabled'
              : 'Auto brand visual turned off'
          );
        }
      }
    } catch {
      onNotify('error', 'Could not save LinkedIn settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleGenerateCopy = async (blogOverride?: PublishedBlogRow) => {
    const target = blogOverride || selectedBlog;
    if (!target) {
      onNotify('info', 'Select a Dreamclerk blog post first');
      return false;
    }
    setGeneratingCopy(true);
    try {
      const res = await apiFetch('/api/linkedin/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: target.slug,
          title: target.title,
          excerpt: target.excerpt || target.meta_description || '',
          liveUrl: target.liveUrl || `https://www.dreamclerk.com/blog/${target.slug}`,
          style: postStyle,
          autoVaryStyle: true,
          avoidStyle: postStyle,
          autoVaryFormat: true,
          avoidFormat: postFormat || undefined,
          includeLinkInBody,
        }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        commentary?: string;
        firstComment?: string;
        utmUrl?: string;
        style?: LinkedInPostStyle;
        postFormat?: string;
        postFormatLabel?: string;
        provider?: string;
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!parsed.ok || !data?.commentary) {
        throw new Error(data?.error || 'Could not generate LinkedIn post caption.');
      }
      setCommentary(data.commentary);
      setFirstComment(data.firstComment || '');
      setUtmUrl(data.utmUrl || `https://www.dreamclerk.com/blog/${target.slug}?utm_source=linkedin`);
      if (data.style) setPostStyle(data.style);
      if (data.postFormat) setPostFormat(data.postFormat);
      if (data.postFormatLabel) setPostFormatLabel(data.postFormatLabel);
      setPostFirstComment(!includeLinkInBody);
      setShowExpandedPreview(false);
      return true;
    } catch (err) {
      onNotify('error', 'Caption generation failed', err instanceof Error ? err.message : undefined);
      return false;
    } finally {
      setGeneratingCopy(false);
    }
  };

  const handleGenerateBrandImage = async (blogOverride?: PublishedBlogRow) => {
    const target = blogOverride || selectedBlog;
    if (!target && !customImagePrompt.trim()) {
      onNotify('info', 'Select a Dreamclerk blog post first');
      return false;
    }
    setGeneratingImage(true);
    setImageError('');
    try {
      const res = await apiFetch('/api/linkedin/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: target?.slug || '',
          title: target?.title || '',
          excerpt: target?.excerpt || target?.meta_description || '',
          imageStyle,
          autoVaryDesign: true,
          avoidImageStyle: imageStyle,
          avoidMotif: posterSpec.motif,
          aspectRatio,
          customPrompt: customImagePrompt.trim(),
          logoStyle: posterSpec.logoStyle || 'orbital-full',
          customLogoDataUrl: posterSpec.customLogoDataUrl,
          attachmentImageDataUrl: posterSpec.attachmentImageDataUrl,
          attachmentCaption: posterSpec.attachmentCaption,
          showStat: posterSpec.showStat !== false,
          ctaText: posterSpec.ctaText,
        }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        imageDataUrl?: string;
        standaloneHtml?: string;
        imageStyle?: LinkedInImageStyle;
        spec?: BrandPosterSpec;
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!parsed.ok || !data?.imageDataUrl) {
        throw new Error(data?.error || `Could not generate Dreamclerk brand visual (HTTP ${res.status}).`);
      }
      setGeneratedImageUrl(data.imageDataUrl);
      if (data.imageStyle) setImageStyle(data.imageStyle);
      if (data.standaloneHtml) setStandaloneHtml(data.standaloneHtml);
      if (data.spec) setPosterSpec(data.spec);
      setImageError('');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate Dreamclerk brand visual.';
      setImageError(msg);
      onNotify('error', 'Brand image generation failed', msg);
      return false;
    } finally {
      setGeneratingImage(false);
    }
  };

  const handleRenderPosterFromSpec = async (
    overrideSpec?: BrandPosterSpec,
    overrideStyle?: LinkedInImageStyle,
    overrideAspect?: LinkedInAspectRatio
  ) => {
    const activeSpec = overrideSpec || posterSpec;
    const activeStyle = overrideStyle || imageStyle;
    const activeAspect = overrideAspect || aspectRatio;
    setRenderingPoster(true);
    setImageError('');
    try {
      const res = await apiFetch('/api/linkedin/render-poster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageStyle: activeStyle,
          aspectRatio: activeAspect,
          spec: activeSpec,
        }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        imageDataUrl?: string;
        standaloneHtml?: string;
        spec?: BrandPosterSpec;
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!parsed.ok || !data?.imageDataUrl) {
        throw new Error(data?.error || `Could not render HTML poster (HTTP ${res.status}).`);
      }
      setGeneratedImageUrl(data.imageDataUrl);
      if (data.standaloneHtml) setStandaloneHtml(data.standaloneHtml);
      if (data.spec) setPosterSpec(data.spec);
      setImageError('');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not render HTML poster.';
      setImageError(msg);
      onNotify('error', 'HTML poster render failed', msg);
      return false;
    } finally {
      setRenderingPoster(false);
    }
  };

  const handleDraftPostAndImage = async (blogOverride?: PublishedBlogRow) => {
    const target = blogOverride || selectedBlog;
    if (!target) {
      onNotify('info', 'Select a published Dreamclerk blog from the left');
      return;
    }
    if (blogOverride) setSelectedBlog(blogOverride);
    const [copyOk, imgOk] = await Promise.all([
      handleGenerateCopy(target),
      handleGenerateBrandImage(target),
    ]);
    if (copyOk && imgOk) {
      onNotify(
        'success',
        'Traffic-bringing caption & Dreamclerk brand visual ready',
        'Includes clickable Dreamclerk blog link, Orbital logo, and PNG + HTML export.'
      );
    } else if (copyOk && !imgOk) {
      onNotify(
        'info',
        'Caption drafted with Dreamclerk blog link — image needs attention',
        'See the error message in the HTML Post Builder panel below.'
      );
    } else if (imgOk) {
      onNotify('success', 'Dreamclerk orange/white/black visual generated');
    }
  };

  const handlePublishNow = async () => {
    if (!commentary.trim()) {
      onNotify('info', 'Generate or write your LinkedIn post caption first');
      return;
    }
    if (!status?.connected) {
      onNotify('error', 'Connect your LinkedIn profile first');
      return;
    }
    setPublishing(true);
    try {
      const slug = selectedBlog?.slug || 'custom-post';
      const blogUrl = selectedBlog?.liveUrl || `https://www.dreamclerk.com/blog/${slug}`;
      const res = await apiFetch('/api/linkedin/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blogSlug: slug,
          blogTitle: selectedBlog?.title || 'Dreamclerk Blog Update',
          blogUrl,
          utmUrl: utmUrl || `${blogUrl}?utm_source=linkedin&utm_medium=social&utm_campaign=blog_auto`,
          style: postStyle,
          commentary,
          firstComment,
          postFirstComment,
          imageDataUrl: generatedImageUrl || undefined,
        }),
      });
      const parsed = await parseJsonSafe<{
        ok?: boolean;
        record?: LinkedInHistoryRecord;
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!parsed.ok || !data?.ok) {
        throw new Error(data?.error || 'LinkedIn publish failed.');
      }
      onNotify(
        'success',
        data.record?.hasImage ? 'Published post + brand visual live to LinkedIn' : 'Published live to LinkedIn',
        data.record?.firstCommentPosted
          ? 'Post, creative, and first comment link are live on your feed.'
          : 'Your post is live on your personal LinkedIn profile.'
      );
      void loadLinkedInStatus();
    } catch (err) {
      onNotify('error', 'LinkedIn publish failed', err instanceof Error ? err.message : undefined);
    } finally {
      setPublishing(false);
    }
  };

  const handleSchedulePost = async () => {
    if (!selectedBlog && !commentary.trim()) {
      onNotify('info', 'Select a blog or write a post before scheduling');
      return;
    }
    const parsedDate = new Date(scheduleInput);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() < Date.now()) {
      onNotify('error', 'Pick a future date and time');
      return;
    }
    setScheduling(true);
    try {
      const slug = selectedBlog?.slug || 'custom-post';
      const blogUrl = selectedBlog?.liveUrl || `https://www.dreamclerk.com/blog/${slug}`;
      const res = await apiFetch('/api/linkedin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runAt: parsedDate.toISOString(),
          blogSlug: slug,
          blogTitle: selectedBlog?.title || 'Scheduled Dreamclerk Post',
          blogUrl,
          utmUrl: utmUrl || `${blogUrl}?utm_source=linkedin&utm_medium=social&utm_campaign=blog_auto`,
          style: postStyle,
          commentary,
          firstComment,
          postFirstComment,
          imageDataUrl: generatedImageUrl || undefined,
        }),
      });
      const parsedRes = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
      const data = parsedRes.data;
      if (!parsedRes.ok || !data?.ok) {
        throw new Error(data?.error || 'Could not schedule LinkedIn post.');
      }
      onNotify(
        'success',
        'LinkedIn post scheduled',
        `Queued for ${formatDateTime(parsedDate.toISOString())}${generatedImageUrl ? ' with Dreamclerk brand visual' : ''}`
      );
      void loadLinkedInStatus();
    } catch (err) {
      onNotify('error', 'Scheduling failed', err instanceof Error ? err.message : undefined);
    } finally {
      setScheduling(false);
    }
  };

  const postedSlugSet = useMemo(() => new Set(status?.postedSlugs || []), [status]);

  const filteredBlogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blogs.filter((b) => {
      const isShared = postedSlugSet.has(b.slug);
      if (blogFilter === 'unshared' && isShared) return false;
      if (blogFilter === 'shared' && !isShared) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.excerpt || '').toLowerCase().includes(q)
      );
    });
  }, [blogs, blogFilter, postedSlugSet, searchQuery]);

  const unsharedCount = useMemo(
    () => blogs.filter((b) => !postedSlugSet.has(b.slug)).length,
    [blogs, postedSlugSet]
  );

  const aboveFoldText = useMemo(() => commentary.slice(0, 210), [commentary]);
  const hasFoldOverflow = commentary.length > 210;
  const isDraftingAny = generatingCopy || generatingImage;

  return (
    <div className="space-y-6">
      {/* Header & Connection Status Bar */}
      <section className="bg-white border border-neutral-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {status?.connected && status.profile?.avatarUrl ? (
              <img
                src={status.profile.avatarUrl}
                alt={status.profile.fullName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-neutral-200 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#0a0a0a] text-[#fc5d15] flex items-center justify-center font-extrabold text-sm shrink-0">
                in
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-neutral-950 truncate">
                  {status?.connected && status.profile
                    ? status.profile.fullName
                    : 'LinkedIn Growth & Blog Auto-Poster'}
                </h2>
                {status?.connected ? (
                  <span className="text-xs font-medium text-emerald-700">· Connected</span>
                ) : (
                  <span className="text-xs font-medium text-neutral-500">· Not connected</span>
                )}
              </div>
              <p className="text-xs text-neutral-500 mt-0.5 truncate">
                {status?.connected ? (
                  <>
                    <span>Personal profile</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">
                      Expires {formatShortDate(status.profile?.expiresAt)}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>Dreamclerk Orange/White/Black Visual Studio</span>
                  </>
                ) : (
                  'Select any live dreamclerk.com blog to generate a traffic-bringing LinkedIn post + Dreamclerk brand image.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {status?.connected ? (
              <>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() =>
                    handleUpdateSettings({
                      autoPostOnBlogPublish: !status.autoPostOnBlogPublish,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    status.autoPostOnBlogPublish
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  Auto-Post: {status.autoPostOnBlogPublish ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() =>
                    handleUpdateSettings({
                      autoGenerateImage: !status.autoGenerateImage,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    status.autoGenerateImage
                      ? 'bg-orange-50 border-orange-200 text-[#b8430d] hover:bg-orange-100'
                      : 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  Auto Brand Image: {status.autoGenerateImage ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={handleConnectLinkedIn}
                  disabled={connecting}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${connecting ? 'animate-spin' : ''}`} />
                  Reconnect
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectLinkedIn}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-neutral-200 hover:bg-red-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConnectLinkedIn}
                disabled={connecting || !status?.configured}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0A66C2] hover:bg-[#004182] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {connecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                {connecting ? 'Waiting for LinkedIn…' : 'Connect LinkedIn Profile'}
              </button>
            )}
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-neutral-100">
          <div>
            <div className="text-xs text-neutral-500">Live Dreamclerk Blogs</div>
            <div className="text-xl font-bold text-neutral-950 font-mono tabular-nums mt-0.5">
              {blogs.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-neutral-500">Published on LinkedIn</div>
            <div className="text-xl font-bold text-neutral-950 font-mono tabular-nums mt-0.5">
              {status?.stats.publishedCount ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-neutral-500">Scheduled Peak Queue</div>
            <div className="text-xl font-bold text-neutral-950 font-mono tabular-nums mt-0.5">
              {status?.stats.scheduledCount ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-neutral-500">Ready to Share</div>
            <div className="text-xl font-bold text-[#fc5d15] font-mono tabular-nums mt-0.5">
              {unsharedCount}
            </div>
          </div>
        </div>

        {/* Setup Guide when LinkedIn OAuth credentials are not yet configured */}
        {!loadingStatus && !status?.configured && (
          <div className="mt-5 pt-4 border-t border-neutral-200 space-y-3">
            <div className="text-xs font-semibold text-neutral-900">
              One-Time LinkedIn Developer App Setup
            </div>
            <ol className="text-xs text-neutral-600 space-y-1.5 list-decimal pl-4">
              <li>
                Open{' '}
                <a
                  href="https://www.linkedin.com/developers/apps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0A66C2] font-semibold hover:underline"
                >
                  LinkedIn Developer Portal
                </a>{' '}
                → <strong>Products</strong> tab and enable{' '}
                <strong>Sign In with LinkedIn using OpenID Connect</strong> and{' '}
                <strong>Share on LinkedIn</strong>.
              </li>
              <li>
                Open the <strong>Auth</strong> tab → <strong>OAuth 2.0 settings → Authorized redirect URLs for your app</strong> (not Settings → Widgets) and add both URLs:
              </li>
            </ol>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {[
                { key: 'dev-uri', label: 'Development Callback URL', url: status?.devRedirectUri || '' },
                { key: 'shared-uri', label: 'Shared App Callback URL', url: status?.sharedRedirectUri || '' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-lg"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-neutral-500">{item.label}</div>
                    <div className="text-[11px] font-mono text-neutral-900 truncate">{item.url}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(item.key, item.url, item.label)}
                    className="p-1.5 text-neutral-600 hover:text-neutral-950 rounded hover:bg-neutral-200/70 shrink-0"
                    title="Copy URL"
                  >
                    {copiedKey === item.key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Main Two-Column Studio Workspace */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Live Dreamclerk Blogs Picker & Post History */}
        <section className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLeftTab('blogs')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  leftTab === 'blogs'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Dreamclerk Blogs ({blogs.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('history')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  leftTab === 'history'
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Post History ({status?.history.length ?? 0})
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadPublishedBlogs();
                void loadLinkedInStatus();
              }}
              className="p-1.5 text-neutral-500 hover:text-neutral-950 rounded-md hover:bg-neutral-100"
              title="Refresh live blogs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBlogs ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {leftTab === 'blogs' ? (
            <>
              <div className="p-3 border-b border-neutral-100 space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search all dreamclerk.com blogs…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-[#fc5d15]"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg w-fit">
                  {(
                    [
                      { id: 'all', label: `All (${blogs.length})` },
                      { id: 'unshared', label: `Not Shared (${unsharedCount})` },
                      { id: 'shared', label: 'Shared' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setBlogFilter(f.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                        blogFilter === f.id
                          ? 'bg-white text-neutral-950 shadow-xs'
                          : 'text-neutral-600 hover:text-neutral-950'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-neutral-100 max-h-[680px] overflow-y-auto">
                {loadingBlogs ? (
                  <div className="p-5 space-y-3">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <div key={n} className="h-14 bg-neutral-100 rounded animate-pulse" />
                    ))}
                  </div>
                ) : filteredBlogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-500">
                    No matching Dreamclerk blogs found.
                  </div>
                ) : (
                  filteredBlogs.map((blog) => {
                    const isSelected = selectedBlog?.slug === blog.slug;
                    const isShared = postedSlugSet.has(blog.slug);
                    return (
                      <div
                        key={blog.slug}
                        onClick={() => setSelectedBlog(blog)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBlog(blog);
                          }
                        }}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer border-l-2 ${
                          isSelected
                            ? 'bg-orange-50/70 border-l-[#fc5d15]'
                            : 'bg-white hover:bg-neutral-50 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-semibold text-neutral-950 line-clamp-2 leading-snug">
                            {blog.title}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDraftPostAndImage(blog);
                            }}
                            disabled={isDraftingAny}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-[#0a0a0a] bg-[#fc5d15]/15 hover:bg-[#fc5d15] hover:text-white rounded transition-colors disabled:opacity-50"
                            title="Generate LinkedIn caption + Dreamclerk brand image for this blog"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            Create
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 mt-1 flex-wrap">
                          <span className="font-mono tabular-nums">
                            {formatShortDate(blog.published_at || blog.created_at)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] text-neutral-400 truncate max-w-[160px]">
                            /blog/{blog.slug}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={isShared ? 'text-emerald-700 font-medium' : 'text-neutral-500'}>
                            {isShared ? 'Shared' : 'Ready'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="divide-y divide-neutral-100 max-h-[680px] overflow-y-auto">
              {(status?.scheduledTimers || []).filter((t) => t.status === 'scheduled').length > 0 && (
                <div className="p-3.5 bg-neutral-50">
                  <div className="text-[11px] font-semibold text-neutral-700 mb-2">
                    Upcoming Scheduled Posts
                  </div>
                  <div className="space-y-2">
                    {(status?.scheduledTimers || [])
                      .filter((t) => t.status === 'scheduled')
                      .map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 text-xs bg-white border border-neutral-200 rounded-lg px-3 py-2"
                        >
                          <span className="font-medium text-neutral-900 truncate">{t.label}</span>
                          <span className="font-mono tabular-nums text-[11px] text-neutral-500 shrink-0">
                            {formatDateTime(t.runAt)}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {!status?.history || status.history.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500">
                  No LinkedIn posts published yet. Pick any Dreamclerk blog on the left to create your first post &amp; brand image.
                </div>
              ) : (
                status.history.map((item) => (
                  <div key={item.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-semibold text-neutral-950 line-clamp-1">
                        {item.blogTitle}
                      </div>
                      {item.postUrl && item.status === 'published' && (
                        <a
                          href={item.postUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A66C2] hover:underline shrink-0"
                        >
                          View
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 flex-wrap">
                      <span
                        className={
                          item.status === 'published'
                            ? 'text-emerald-700 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {item.status === 'published' ? 'Published' : 'Failed'}
                      </span>
                      {item.hasImage && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#b8430d] font-medium">Brand Image</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{item.trigger}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDateTime(item.publishedAt)}</span>
                    </div>
                    {item.error && <div className="text-[11px] text-red-700">{item.error}</div>}
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* Right Column: Traffic-Bringing Post Composer + Dreamclerk Brand Image Studio + Feed Preview */}
        <section className="lg:col-span-7 bg-white border border-neutral-200 rounded-xl p-5 space-y-5">
          {/* Selected Blog & Primary 1-Click Action */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-100">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-neutral-500">Selected Dreamclerk Blog</div>
              <h3 className="text-sm font-bold text-neutral-950 mt-0.5 leading-snug">
                {selectedBlog ? selectedBlog.title : 'Select a published Dreamclerk blog from the left'}
              </h3>
              {selectedBlog && (
                <a
                  href={selectedBlog.liveUrl || `https://www.dreamclerk.com/blog/${selectedBlog.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#b8430d] hover:underline mt-1"
                >
                  https://www.dreamclerk.com/blog/{selectedBlog.slug}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void handleDraftPostAndImage()}
                disabled={isDraftingAny || !selectedBlog}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#fc5d15] hover:bg-[#e5500d] rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isDraftingAny ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {isDraftingAny ? 'Creating Post & Visual…' : 'Create Post + Brand Image'}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateCopy()}
                disabled={generatingCopy || !selectedBlog}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-neutral-100 hover:bg-neutral-200 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {generatingCopy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                Caption Only
              </button>
            </div>
          </div>

          {/* Dreamclerk HTML Post Builder (Orbital Logo · Orange/White/Black · Editable Props & Attachments) */}
          <LinkedInPostBuilder
            selectedBlog={selectedBlog}
            imageStyle={imageStyle}
            aspectRatio={aspectRatio}
            customPrompt={customImagePrompt}
            spec={posterSpec}
            generatedImageUrl={generatedImageUrl}
            standaloneHtml={standaloneHtml}
            generatingImage={generatingImage}
            renderingPoster={renderingPoster}
            imageError={imageError}
            onChangeImageStyle={(nextStyle) => {
              setImageStyle(nextStyle);
              void handleUpdateSettings({ defaultImageStyle: nextStyle });
            }}
            onChangeAspectRatio={(nextAr) => setAspectRatio(nextAr)}
            onChangeCustomPrompt={setCustomImagePrompt}
            onChangeSpec={setPosterSpec}
            onGenerateAiPoster={() => handleGenerateBrandImage()}
            onRenderPosterFromSpec={handleRenderPosterFromSpec}
            onAttachStandaloneImage={(dataUrl) => {
              setGeneratedImageUrl(dataUrl);
              setStandaloneHtml('');
              setImageError('');
            }}
            onRemoveImage={() => {
              setGeneratedImageUrl('');
              setStandaloneHtml('');
            }}
            onNotify={onNotify}
          />

          {/* Angle & Link Strategy Controls */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg flex-wrap">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPostStyle(opt.id);
                      void handleUpdateSettings({ defaultStyle: opt.id });
                    }}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      postStyle === opt.id
                        ? 'bg-white text-neutral-950 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-950'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setIncludeLinkInBody(true);
                    setPostFirstComment(false);
                    void handleUpdateSettings({ defaultIncludeLinkInBody: true });
                  }}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    includeLinkInBody
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  Blog Link in Caption
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeLinkInBody(false);
                    setPostFirstComment(true);
                    void handleUpdateSettings({ defaultIncludeLinkInBody: false });
                  }}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    !includeLinkInBody
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  Link in 1st Comment
                </button>
              </div>
            </div>

            {postFormatLabel && (
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5">
                <span>
                  Auto-varied Post Format:{' '}
                  <strong className="text-[#fc5d15]">{postFormatLabel}</strong>
                </span>
                <span className="text-neutral-500">Rotates design &amp; format every post</span>
              </div>
            )}

            {/* Editable Traffic-Bringing Caption */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-neutral-800">
                  Traffic-Bringing LinkedIn Caption (Includes Dreamclerk Blog Link)
                </label>
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    commentary.length > 2900 ? 'text-red-600 font-semibold' : 'text-neutral-500'
                  }`}
                >
                  {commentary.length.toLocaleString()} / 3,000 chars
                </span>
              </div>
              <textarea
                value={commentary}
                onChange={(e) => setCommentary(e.target.value)}
                rows={9}
                placeholder="Click 'Create Post + Brand Image' to generate a scroll-stopping LinkedIn caption with your clickable dreamclerk.com blog link and a matching orange/white/black brand visual…"
                className="w-full px-3.5 py-2.5 text-xs leading-relaxed text-neutral-900 border border-neutral-200 rounded-lg focus:outline-none focus:border-[#fc5d15] resize-y"
              />
            </div>

            {/* First Comment Box */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-neutral-800">
                  Optional First Comment (Bonus UTM Link)
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={postFirstComment}
                      onChange={(e) => setPostFirstComment(e.target.checked)}
                      className="rounded border-neutral-300"
                    />
                    Auto-post first comment
                  </label>
                  {firstComment && (
                    <button
                      type="button"
                      onClick={() => handleCopyText('first-comment', firstComment, 'first comment')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600 hover:text-neutral-950"
                    >
                      {copiedKey === 'first-comment' ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={firstComment}
                onChange={(e) => setFirstComment(e.target.value)}
                placeholder="Read the complete Dreamclerk guide here: https://www.dreamclerk.com/blog/..."
                className="w-full px-3 py-2 text-xs text-neutral-800 border border-neutral-200 rounded-lg focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
          </div>

          {/* Live Fold-Aware LinkedIn Feed Preview (Caption + Brand Visual) */}
          {(commentary.trim() || generatedImageUrl) && (
            <div className="border border-neutral-200 rounded-lg p-4 bg-neutral-50/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-neutral-600">
                  LinkedIn Feed Preview (210-char fold check + attached visual)
                </span>
                {hasFoldOverflow && (
                  <button
                    type="button"
                    onClick={() => setShowExpandedPreview((v) => !v)}
                    className="text-[11px] font-semibold text-[#0A66C2] hover:underline"
                  >
                    {showExpandedPreview ? 'Show folded preview' : 'Expand full post'}
                  </button>
                )}
              </div>
              <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
                <div className="p-3.5">
                  <div className="flex items-center gap-2.5 mb-2.5">
                    {status?.profile?.avatarUrl ? (
                      <img
                        src={status.profile.avatarUrl}
                        alt={status.profile.fullName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#0a0a0a] text-[#fc5d15] text-xs font-bold flex items-center justify-center shrink-0">
                        {(status?.profile?.fullName || 'DC').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="leading-tight">
                      <div className="text-xs font-bold text-neutral-950">
                        {status?.profile?.fullName || 'Dreamclerk Founder'}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        Dreamclerk · Just now · Public
                      </div>
                    </div>
                  </div>
                  {commentary.trim() && (
                    <div className="text-xs text-neutral-900 whitespace-pre-wrap leading-relaxed break-words">
                      {showExpandedPreview || !hasFoldOverflow ? (
                        commentary
                      ) : (
                        <>
                          {aboveFoldText}
                          <span className="text-neutral-500 font-semibold">…see more</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {generatedImageUrl && (
                  <div className="border-t border-neutral-200 bg-[#0a0a0a]">
                    <img
                      src={generatedImageUrl}
                      alt={selectedBlog?.title || 'Dreamclerk LinkedIn creative'}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-80 object-contain mx-auto"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Publish Now + Peak-Hour IST Schedule Bar */}
          <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handlePublishNow}
                disabled={publishing || !commentary.trim() || !status?.connected}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0A66C2] hover:bg-[#004182] rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {publishing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {publishing
                  ? generatedImageUrl
                    ? 'Uploading Visual & Publishing…'
                    : 'Publishing…'
                  : generatedImageUrl
                    ? 'Publish Post + Image to LinkedIn'
                    : 'Publish to LinkedIn Now'}
              </button>
              {commentary.trim() && (
                <button
                  type="button"
                  onClick={() => handleCopyText('post-copy', commentary, 'LinkedIn caption')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-200 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                >
                  {copiedKey === 'post-copy' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy Caption
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                {[
                  { label: '9 AM IST', h: 9, m: 0 },
                  { label: '1 PM IST', h: 13, m: 0 },
                  { label: '6:30 PM IST', h: 18, m: 30 },
                ].map((slot) => (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() =>
                      setScheduleInput(toLocalDateTimeInputValue(nextIstPeakTime(slot.h, slot.m)))
                    }
                    className="px-2 py-1 text-[11px] font-medium text-neutral-600 bg-neutral-100 hover:bg-neutral-200 rounded whitespace-nowrap"
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                value={scheduleInput}
                onChange={(e) => setScheduleInput(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono tabular-nums border border-neutral-200 rounded-lg"
              />
              <button
                type="button"
                onClick={handleSchedulePost}
                disabled={scheduling || (!selectedBlog && !commentary.trim())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                {scheduling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CalendarClock className="w-3.5 h-3.5" />
                )}
                Schedule
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
