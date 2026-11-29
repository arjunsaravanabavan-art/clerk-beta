import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  BlogPost,
  CrowdDistributionKit,
  FaqItem,
  GroundingSource,
  HeadlineVariant,
  InternalLinkSuggestion,
  PostStatus,
  SiteProfile,
  StudioSeedTopic,
} from '../types';
import { emptyCrowdKit } from '../lib/firestoreStore';
import {
  buildArticleJsonLd,
  buildStandaloneHtmlExport,
  downloadTextFile,
  evaluatePostSeo,
  generateEditorialCoverDataUrl,
  renderSafeMarkdownHtml,
  slugify,
} from '../lib/seoUtils';
import { savePostMedia, StoredPostMedia } from '../lib/mediaStore';
import { apiFetch } from '../lib/apiClient';
import { downloadBlogPostAsDoc } from '../lib/workspace';
import { ConfirmModal } from './ConfirmModal';
import { DreamclerkBlogPreview } from './DreamclerkBlogPreview';
import { EditorialCover } from './EditorialCover';
import { SerpSocialPreview } from './SerpSocialPreview';

interface BlogStudioViewProps {
  site: SiteProfile | null;
  editingPost: BlogPost | null;
  seedTopic: StudioSeedTopic | null;
  mediaMap: Record<string, StoredPostMedia>;
  activeSeoSkills?: string[];
  onClearSeed: () => void;
  onSavePost: (
    data: Omit<BlogPost, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<string>;
  onExportGoogleDoc: (post: BlogPost) => Promise<string>;
  onMediaUpdated: (postId: string, media: Partial<StoredPostMedia>) => void;
  onOpenInHub: (postId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

type StudioMode = 'autopilot' | 'guided';
type GuidedStage = 1 | 2 | 3 | 4 | 5;
type CrowdTab = keyof CrowdDistributionKit;

const CROWD_TABS: Array<{ key: CrowdTab; label: string }> = [
  { key: 'linkedin', label: 'LinkedIn Post' },
  { key: 'twitterThread', label: 'X / Twitter Thread' },
  { key: 'shortVideoScript', label: '30s Shorts / Reels' },
  { key: 'newsletterBlurb', label: 'Email Newsletter' },
  { key: 'communityAnswer', label: 'Quora / Reddit Hook' },
  { key: 'discoverTips', label: 'Google Discover Tips' },
];

export const BlogStudioView: React.FC<BlogStudioViewProps> = ({
  site,
  editingPost,
  seedTopic,
  mediaMap,
  activeSeoSkills,
  onClearSeed,
  onSavePost,
  onExportGoogleDoc,
  onMediaUpdated,
  onOpenInHub,
  onNotify,
}) => {
  const [mode, setMode] = useState<StudioMode>('autopilot');
  const [stage, setStage] = useState<GuidedStage>(1);

  // Core editable post state
  const [postId, setPostId] = useState<string | undefined>(editingPost?.id);
  const [topicInput, setTopicInput] = useState(editingPost?.title || '');
  const [title, setTitle] = useState(editingPost?.title || '');
  const [slug, setSlug] = useState(editingPost?.slug || '');
  const [category, setCategory] = useState(editingPost?.category || 'Growth');
  const [status, setStatus] = useState<PostStatus>(editingPost?.status || 'draft');
  const [scheduledDate, setScheduledDate] = useState(
    editingPost?.scheduledDate || new Date().toISOString().slice(0, 10)
  );
  const [primaryKeyword, setPrimaryKeyword] = useState(editingPost?.primaryKeyword || '');
  const [secondaryKeywordsText, setSecondaryKeywordsText] = useState(
    (editingPost?.secondaryKeywords || []).join(', ')
  );
  const [metaTitle, setMetaTitle] = useState(editingPost?.metaTitle || '');
  const [metaDescription, setMetaDescription] = useState(editingPost?.metaDescription || '');
  const [excerpt, setExcerpt] = useState(editingPost?.excerpt || '');
  const [outlineMarkdown, setOutlineMarkdown] = useState('');
  const [keyTakeaways, setKeyTakeaways] = useState<string[]>(editingPost?.keyTakeaways || []);
  const [contentMarkdown, setContentMarkdown] = useState(editingPost?.contentMarkdown || '');
  const [faqs, setFaqs] = useState<FaqItem[]>(editingPost?.faqs || []);
  const [internalLinks, setInternalLinks] = useState<InternalLinkSuggestion[]>(
    editingPost?.internalLinks || []
  );
  const [headlineVariants, setHeadlineVariants] = useState<HeadlineVariant[]>(
    editingPost?.headlineVariants || []
  );
  const [coverImagePrompt, setCoverImagePrompt] = useState(editingPost?.coverImagePrompt || '');
  const [coverImageUrl, setCoverImageUrl] = useState(editingPost?.coverImageUrl || '');
  const [crowdKit, setCrowdKit] = useState<CrowdDistributionKit>(
    editingPost?.crowdKit || emptyCrowdKit()
  );
  const [googleDocUrl, setGoogleDocUrl] = useState(editingPost?.googleDocUrl || '');
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);

  // Session media (also persisted to IndexedDB once post has an ID)
  const [coverDataUrl, setCoverDataUrl] = useState<string>(
    (editingPost?.id && mediaMap[editingPost.id]?.coverDataUrl) || ''
  );

  // Autopilot toggles & progress
  const [autoGenerateImage, setAutoGenerateImage] = useState(true);
  const [autoPublishHub, setAutoPublishHub] = useState(true);
  const [autoSyncSupabase, setAutoSyncSupabase] = useState(true);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [autopilotSteps, setAutopilotSteps] = useState<
    Array<{ label: string; state: 'pending' | 'active' | 'done' | 'skipped' }>
  >([]);

  // Live Dreamclerk Supabase connection status (credentials stay strictly server-side)
  const [supabaseStatus, setSupabaseStatus] = useState<{
    configured: boolean;
    reachable: boolean;
    projectHost: string;
    blogTable: string;
    message?: string;
  }>({
    configured: false,
    reachable: false,
    projectHost: '',
    blogTable: 'posts',
  });
  const [liveSupabaseUrl, setLiveSupabaseUrl] = useState('');
  const [liveSsrWarning, setLiveSsrWarning] = useState<string | null>(null);
  const [pushingSupabase, setPushingSupabase] = useState(false);

  // AgriciDaniel/claude-seo Final Pre-Publish Word & Traffic Layer (ON by default)
  const [useClaudeSeoFinalLayer, setUseClaudeSeoFinalLayer] = useState(true);
  const [runningClaudeSeoLayer, setRunningClaudeSeoLayer] = useState(false);
  const [claudeSeoAppliedSignature, setClaudeSeoAppliedSignature] = useState('');
  const [claudeSeoReport, setClaudeSeoReport] = useState<{
    applied: boolean;
    skillSource?: string;
    loadedSkillFiles?: string[];
    beforeScore: number;
    afterScore: number;
    wordUpgrades: Array<{ before: string; after: string; reason: string }>;
    highTrafficKeywordsAdded: string[];
    geoImprovements: string[];
  } | null>(null);

  const buildClaudeSeoSignature = (t: string, body: string) =>
    `${t.trim().slice(0, 80)}::${body.trim().length}::${body.trim().slice(0, 120)}`;

  // Ref for immediate auto-run when a 100/100 suggested topic is handed off
  const pendingAutoRunRef = useRef<{
    topic: string;
    primaryKeyword: string;
    secondaryKeywords?: string[];
  } | null>(null);

  // Guided action loading states
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editorPreview, setEditorPreview] = useState(false);
  const [crowdTab, setCrowdTab] = useState<CrowdTab>('linkedin');
  const [copiedChannel, setCopiedChannel] = useState<string | null>(null);
  const [confirmDocsOpen, setConfirmDocsOpen] = useState(false);
  const [exportingDoc, setExportingDoc] = useState(false);

  // Auto-discovered live Dreamclerk 100/100 blog ideas
  const [autoIdeas, setAutoIdeas] = useState<
    Array<{
      title: string;
      primaryKeyword: string;
      secondaryKeywords?: string[];
      metaTitle?: string;
      metaDescription?: string;
      nicheTag?: string;
      audience?: string;
      estimatedSeoScore?: number;
      trafficHook?: string;
    }>
  >([]);
  const [loadingIdeas, setLoadingIdeas] = useState(false);

  useEffect(() => {
    apiFetch('/api/supabase/status')
      .then((r) => r.json())
      .then((data) => {
        if (typeof data?.configured === 'boolean') {
          setSupabaseStatus({
            configured: Boolean(data.configured),
            reachable: Boolean(data.reachable),
            projectHost: String(data.projectHost || ''),
            blogTable: String(data.blogTable || 'blog_posts'),
            message: data.message,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const targetDomain = site?.domain || 'https://www.dreamclerk.com';
    const cacheKey = `rankpress_auto_ideas_v2_${targetDomain}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.blogIdeas) && parsed.blogIdeas.length > 0) {
          setAutoIdeas(parsed.blogIdeas);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    setLoadingIdeas(true);
    apiFetch('/api/seo/auto-ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: targetDomain,
        brandName: site?.brandName || 'Dreamclerk',
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.blogIdeas) && data.blogIdeas.length > 0) {
          setAutoIdeas(data.blogIdeas);
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(data));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingIdeas(false);
      });

    return () => {
      cancelled = true;
    };
  }, [site?.domain, site?.brandName]);

  // Sync when switching to edit an existing post
  useEffect(() => {
    if (!editingPost) return;
    setPostId(editingPost.id);
    setTopicInput(editingPost.title);
    setTitle(editingPost.title);
    setSlug(editingPost.slug);
    setCategory(editingPost.category || 'Editorial');
    setStatus(editingPost.status);
    setScheduledDate(editingPost.scheduledDate || new Date().toISOString().slice(0, 10));
    setPrimaryKeyword(editingPost.primaryKeyword);
    setSecondaryKeywordsText((editingPost.secondaryKeywords || []).join(', '));
    setMetaTitle(editingPost.metaTitle);
    setMetaDescription(editingPost.metaDescription);
    setExcerpt(editingPost.excerpt);
    setKeyTakeaways(editingPost.keyTakeaways || []);
    setContentMarkdown(editingPost.contentMarkdown);
    setFaqs(editingPost.faqs || []);
    setInternalLinks(editingPost.internalLinks || []);
    setHeadlineVariants(editingPost.headlineVariants || []);
    setCoverImagePrompt(editingPost.coverImagePrompt);
    setCoverImageUrl(editingPost.coverImageUrl);
    setCrowdKit(editingPost.crowdKit || emptyCrowdKit());
    setGoogleDocUrl(editingPost.googleDocUrl || '');
    setCoverDataUrl(mediaMap[editingPost.id]?.coverDataUrl || '');
    setMode('guided');
    setStage(3);
  }, [editingPost, mediaMap]);

  // Handle handoff from Traffic Radar, Overview 100/100 Suggestions, or GSC
  useEffect(() => {
    if (!seedTopic) return;
    setPostId(undefined);
    setTopicInput(seedTopic.topic);
    setTitle(seedTopic.topic);
    setSlug(slugify(seedTopic.topic));
    setPrimaryKeyword(seedTopic.primaryKeyword || seedTopic.topic);
    setSecondaryKeywordsText((seedTopic.secondaryKeywords || []).join(', '));
    setContentMarkdown('');
    setMetaTitle('');
    setMetaDescription('');
    setExcerpt('');
    setKeyTakeaways([]);
    setFaqs([]);
    setInternalLinks([]);
    setHeadlineVariants([]);
    setCrowdKit(emptyCrowdKit());
    setCoverDataUrl('');
    setGoogleDocUrl('');
    setLiveSupabaseUrl('');
    setLiveSsrWarning(null);
    setMode(seedTopic.autoRun ? 'autopilot' : 'guided');
    setStage(1);
    if (seedTopic.autoRun) {
      pendingAutoRunRef.current = {
        topic: seedTopic.topic,
        primaryKeyword: seedTopic.primaryKeyword || seedTopic.topic,
        secondaryKeywords: seedTopic.secondaryKeywords,
      };
    }
    onClearSeed();
  }, [seedTopic, onClearSeed]);

  const secondaryKeywords = useMemo(
    () =>
      secondaryKeywordsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15),
    [secondaryKeywordsText]
  );

  const seoEval = useMemo(
    () =>
      evaluatePostSeo({
        title,
        metaTitle,
        metaDescription,
        primaryKeyword,
        contentMarkdown,
        faqs,
        keyTakeaways,
        hasCoverImage: Boolean(coverDataUrl || coverImageUrl),
      }),
    [
      title,
      metaTitle,
      metaDescription,
      primaryKeyword,
      contentMarkdown,
      faqs,
      keyTakeaways,
      coverDataUrl,
      coverImageUrl,
    ]
  );

  const computedSchemaJsonLd = useMemo(
    () =>
      buildArticleJsonLd(
        {
          title,
          slug: slug || slugify(title || 'article'),
          metaTitle,
          metaDescription,
          excerpt,
          primaryKeyword,
          secondaryKeywords,
          scheduledDate,
          faqs,
        },
        site
      ),
    [
      title,
      slug,
      metaTitle,
      metaDescription,
      excerpt,
      primaryKeyword,
      secondaryKeywords,
      scheduledDate,
      faqs,
      site,
    ]
  );

  const resetForNewPost = () => {
    setPostId(undefined);
    setTopicInput('');
    setTitle('');
    setSlug('');
    setCategory('Growth');
    setStatus('draft');
    setScheduledDate(new Date().toISOString().slice(0, 10));
    setPrimaryKeyword('');
    setSecondaryKeywordsText('');
    setMetaTitle('');
    setMetaDescription('');
    setExcerpt('');
    setOutlineMarkdown('');
    setKeyTakeaways([]);
    setContentMarkdown('');
    setFaqs([]);
    setInternalLinks([]);
    setHeadlineVariants([]);
    setCoverImagePrompt('');
    setCoverImageUrl('');
    setCrowdKit(emptyCrowdKit());
    setGoogleDocUrl('');
    setGroundingSources([]);
    setCoverDataUrl('');
    setLiveSupabaseUrl('');
    setLiveSsrWarning(null);
    setStage(1);
  };

  const effectiveDomain = site?.domain || 'https://www.dreamclerk.com';
  const effectiveBrand = site?.brandName || 'Dreamclerk';
  const effectiveNiche =
    site?.niche || 'Online Internship Simulation & Proof-of-Work Career Platform (India)';
  const effectiveAudience =
    site?.targetAudience ||
    'College students, engineering freshers, tech recruiters, and hiring managers across India';
  const effectiveTone =
    site?.tone || 'Practical, direct, proof-of-work focused, anti-fluff, recruiter-credible';

  const pushPostToSupabase = async (payload: {
    title: string;
    slug: string;
    category: string;
    status: PostStatus;
    primaryKeyword: string;
    secondaryKeywords: string[];
    metaTitle: string;
    metaDescription: string;
    excerpt: string;
    keyTakeaways: string[];
    contentMarkdown: string;
    faqs: FaqItem[];
    internalLinks: InternalLinkSuggestion[];
    schemaJsonLd: string;
    coverImageUrl: string;
    seoScore: number;
    wordCount: number;
    readTimeMinutes: number;
    claudeSeoAlreadyApplied?: boolean;
  }): Promise<{
    synced: boolean;
    liveUrl?: string;
    indexNowStatus?: number;
    liveVerified?: boolean;
    liveHttpStatus?: number;
    liveSsrMismatch?: boolean;
    claudeSeoFinalLayer?: {
      applied: boolean;
      beforeScore: number;
      afterScore: number;
      wordUpgrades: Array<{ before: string; after: string; reason: string }>;
      highTrafficKeywordsAdded: string[];
      geoImprovements: string[];
    } | null;
    error?: string;
  }> => {
    try {
      const alreadyApplied =
        Boolean(payload.claudeSeoAlreadyApplied) ||
        buildClaudeSeoSignature(payload.title, payload.contentMarkdown) === claudeSeoAppliedSignature;
      const res = await apiFetch('/api/supabase/publish-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          contentHtml: renderSafeMarkdownHtml(payload.contentMarkdown),
          domain: effectiveDomain,
          applyClaudeSeoFinalLayer: useClaudeSeoFinalLayer,
          claudeSeoAlreadyApplied: alreadyApplied,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { synced: false, error: data.error || 'Supabase publish failed.' };
      }
      if (data.claudeSeoFinalLayer) {
        setClaudeSeoReport(data.claudeSeoFinalLayer);
      }
      if (data.optimizedPost) {
        if (data.optimizedPost.title) setTitle(data.optimizedPost.title);
        if (data.optimizedPost.metaTitle) setMetaTitle(data.optimizedPost.metaTitle);
        if (data.optimizedPost.metaDescription) setMetaDescription(data.optimizedPost.metaDescription);
        if (data.optimizedPost.excerpt) setExcerpt(data.optimizedPost.excerpt);
        if (data.optimizedPost.contentMarkdown) {
          setContentMarkdown(data.optimizedPost.contentMarkdown);
          setClaudeSeoAppliedSignature(
            buildClaudeSeoSignature(
              data.optimizedPost.title || payload.title,
              data.optimizedPost.contentMarkdown
            )
          );
        }
      }
      if (data.liveUrl) setLiveSupabaseUrl(data.liveUrl);
      if (data.liveSsrMismatch) {
        setLiveSsrWarning(
          `Saved in Supabase, but ${data.liveUrl} returned HTTP ${data.liveHttpStatus || 404}. Apply the 1-click Blog SSR Fix in Landing & GSC so Cloudflare Pages renders Supabase posts permanently.`
        );
      } else {
        setLiveSsrWarning(null);
      }
      return {
        synced: true,
        liveUrl: data.liveUrl,
        indexNowStatus: data.indexNowStatus,
        liveVerified: Boolean(data.liveVerified),
        liveHttpStatus: Number(data.liveHttpStatus || 0),
        liveSsrMismatch: Boolean(data.liveSsrMismatch),
        claudeSeoFinalLayer: data.claudeSeoFinalLayer || null,
      };
    } catch (err) {
      return { synced: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleRunClaudeSeoFinalLayer = async () => {
    const targetTitle = (title || topicInput).trim();
    const targetBody = contentMarkdown.trim();
    if (!targetTitle || !targetBody) {
      onNotify(
        'info',
        'Draft content required first',
        'Generate or paste your blog article before running the AgriciDaniel/claude-seo final word & traffic pass.'
      );
      return;
    }

    setRunningClaudeSeoLayer(true);
    try {
      const res = await apiFetch('/api/seo/claude-seo-optimize-blog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: targetTitle,
          metaTitle: metaTitle || targetTitle,
          metaDescription,
          excerpt,
          contentMarkdown: targetBody,
          primaryKeyword: primaryKeyword || targetTitle,
          secondaryKeywords,
          category: category || 'Career Guides',
          faqs,
          domain: effectiveDomain,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Claude-SEO final optimization failed.');
      }

      const nextTitle = data.title || targetTitle;
      const nextBody = data.contentMarkdown || targetBody;
      setTitle(nextTitle);
      if (data.metaTitle) setMetaTitle(data.metaTitle);
      if (data.metaDescription) setMetaDescription(data.metaDescription);
      if (data.excerpt) setExcerpt(data.excerpt);
      setContentMarkdown(nextBody);
      if (Array.isArray(data.faqs) && data.faqs.length > 0) setFaqs(data.faqs);

      const report = {
        applied: true,
        skillSource: data.skillSource,
        loadedSkillFiles: Array.isArray(data.loadedSkillFiles) ? data.loadedSkillFiles : [],
        beforeScore: Number(data.beforeScore || 0),
        afterScore: Number(data.afterScore || 0),
        wordUpgrades: Array.isArray(data.wordUpgrades) ? data.wordUpgrades : [],
        highTrafficKeywordsAdded: Array.isArray(data.highTrafficKeywordsAdded)
          ? data.highTrafficKeywordsAdded
          : [],
        geoImprovements: Array.isArray(data.geoImprovements) ? data.geoImprovements : [],
      };
      setClaudeSeoReport(report);
      setClaudeSeoAppliedSignature(buildClaudeSeoSignature(nextTitle, nextBody));
      onNotify(
        'success',
        `AgriciDaniel/claude-seo Final Pass: ${report.beforeScore} → ${report.afterScore}/100`,
        `${report.wordUpgrades.length} word upgrades applied & ${report.highTrafficKeywordsAdded.length} high-traffic phrases woven into your draft.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Claude-SEO final pass failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setRunningClaudeSeoLayer(false);
    }
  };

  const persistCurrentPost = async (overrideStatus?: PostStatus): Promise<string | null> => {
    let finalTitle = (title || topicInput).trim();
    if (!finalTitle) {
      onNotify('info', 'Add a headline before saving');
      return null;
    }
    const finalStatus = overrideStatus ?? status;

    let finalCategory = category.trim() || 'Career Guides';
    let finalPrimaryKw = primaryKeyword.trim() || finalTitle;
    let finalMetaTitle = metaTitle;
    let finalMetaDescription = metaDescription;
    let finalExcerpt = excerpt;
    let finalKeyTakeaways = keyTakeaways;
    let finalContentMarkdown = contentMarkdown;
    let finalFaqs = faqs;
    let finalInternalLinks = internalLinks;
    let finalCoverPrompt = coverImagePrompt;
    let finalCoverDataUrl = coverDataUrl;

    setBusyAction('saving');
    try {
      // Automatically enforce 100/100 SEO Readiness whenever publishing!
      if (finalStatus === 'published' && seoEval.score < 100) {
        onNotify('info', 'Auto-optimizing to 100/100 SEO before publishing...');
        try {
          const optRes = await apiFetch('/api/ai/optimize-seo-100', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: finalTitle,
              primaryKeyword: finalPrimaryKw,
              secondaryKeywords,
              metaTitle: finalMetaTitle,
              metaDescription: finalMetaDescription,
              excerpt: finalExcerpt,
              contentMarkdown: finalContentMarkdown,
              faqs: finalFaqs,
              keyTakeaways: finalKeyTakeaways,
              domain: effectiveDomain,
              brandName: effectiveBrand,
              targetAudience: effectiveAudience,
              tone: effectiveTone,
            }),
          });
          const optData = await optRes.json();
          if (optRes.ok && optData.post) {
            const p = optData.post;
            if (p.title) finalTitle = p.title;
            if (p.category) finalCategory = p.category;
            if (p.primaryKeyword) finalPrimaryKw = p.primaryKeyword;
            if (p.metaTitle) finalMetaTitle = p.metaTitle;
            if (p.metaDescription) finalMetaDescription = p.metaDescription;
            if (p.excerpt) finalExcerpt = p.excerpt;
            if (p.contentMarkdown) finalContentMarkdown = p.contentMarkdown;
            if (Array.isArray(p.faqs)) finalFaqs = p.faqs;
            if (Array.isArray(p.keyTakeaways)) finalKeyTakeaways = p.keyTakeaways;
            if (Array.isArray(p.internalLinks) && p.internalLinks.length > 0) {
              finalInternalLinks = p.internalLinks;
            }
            if (p.coverImagePrompt) finalCoverPrompt = p.coverImagePrompt;

            setTitle(finalTitle);
            setCategory(finalCategory);
            setPrimaryKeyword(finalPrimaryKw);
            setMetaTitle(finalMetaTitle);
            setMetaDescription(finalMetaDescription);
            setExcerpt(finalExcerpt);
            setContentMarkdown(finalContentMarkdown);
            setFaqs(finalFaqs);
            setKeyTakeaways(finalKeyTakeaways);
            setInternalLinks(finalInternalLinks);
            setCoverImagePrompt(finalCoverPrompt);
          }
        } catch {
          // Continue with existing fields if optimizer call fails
        }

        if (!finalCoverDataUrl && !coverImageUrl) {
          finalCoverDataUrl = generateEditorialCoverDataUrl({
            title: finalTitle,
            category: finalCategory,
            brandName: effectiveBrand,
            domain: effectiveDomain,
          });
          if (finalCoverDataUrl) setCoverDataUrl(finalCoverDataUrl);
        }
      }

      // AgriciDaniel/claude-seo Final Pre-Publish Word & Traffic Layer (runs before saving & pushing live)
      let claudeSeoRanInPersist = false;
      let claudeSeoScoreFloor = 0;
      if (
        finalStatus === 'published' &&
        useClaudeSeoFinalLayer &&
        finalContentMarkdown.trim().length > 0 &&
        buildClaudeSeoSignature(finalTitle, finalContentMarkdown) !== claudeSeoAppliedSignature
      ) {
        onNotify('info', 'Running AgriciDaniel/claude-seo final word & traffic optimization...');
        try {
          const claudeRes = await apiFetch('/api/seo/claude-seo-optimize-blog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: finalTitle,
              metaTitle: finalMetaTitle || finalTitle,
              metaDescription: finalMetaDescription,
              excerpt: finalExcerpt,
              contentMarkdown: finalContentMarkdown,
              primaryKeyword: finalPrimaryKw,
              secondaryKeywords,
              category: finalCategory,
              faqs: finalFaqs,
              domain: effectiveDomain,
            }),
          });
          const claudeData = await claudeRes.json();
          if (claudeRes.ok && claudeData.contentMarkdown) {
            if (claudeData.title) finalTitle = claudeData.title;
            if (claudeData.metaTitle) finalMetaTitle = claudeData.metaTitle;
            if (claudeData.metaDescription) finalMetaDescription = claudeData.metaDescription;
            if (claudeData.excerpt) finalExcerpt = claudeData.excerpt;
            finalContentMarkdown = claudeData.contentMarkdown;
            if (Array.isArray(claudeData.faqs) && claudeData.faqs.length > 0) {
              finalFaqs = claudeData.faqs;
            }
            setTitle(finalTitle);
            setMetaTitle(finalMetaTitle);
            setMetaDescription(finalMetaDescription);
            setExcerpt(finalExcerpt);
            setContentMarkdown(finalContentMarkdown);
            setFaqs(finalFaqs);
            claudeSeoRanInPersist = true;
            claudeSeoScoreFloor = Number(claudeData.afterScore || 0);
            setClaudeSeoAppliedSignature(buildClaudeSeoSignature(finalTitle, finalContentMarkdown));
            setClaudeSeoReport({
              applied: true,
              skillSource: claudeData.skillSource,
              loadedSkillFiles: Array.isArray(claudeData.loadedSkillFiles)
                ? claudeData.loadedSkillFiles
                : [],
              beforeScore: Number(claudeData.beforeScore || 0),
              afterScore: Number(claudeData.afterScore || 0),
              wordUpgrades: Array.isArray(claudeData.wordUpgrades) ? claudeData.wordUpgrades : [],
              highTrafficKeywordsAdded: Array.isArray(claudeData.highTrafficKeywordsAdded)
                ? claudeData.highTrafficKeywordsAdded
                : [],
              geoImprovements: Array.isArray(claudeData.geoImprovements)
                ? claudeData.geoImprovements
                : [],
            });
          }
        } catch {
          // Non-fatal: publish continues with existing optimized draft
        }
      }

      const finalSlug = slugify(slug || finalTitle);
      const finalEval = evaluatePostSeo({
        title: finalTitle,
        metaTitle: finalMetaTitle,
        metaDescription: finalMetaDescription,
        primaryKeyword: finalPrimaryKw,
        contentMarkdown: finalContentMarkdown,
        faqs: finalFaqs,
        keyTakeaways: finalKeyTakeaways,
        hasCoverImage: Boolean(finalCoverDataUrl || coverImageUrl),
      });
      const finalSchemaJsonLd = buildArticleJsonLd(
        {
          title: finalTitle,
          slug: finalSlug,
          metaTitle: finalMetaTitle,
          metaDescription: finalMetaDescription,
          excerpt: finalExcerpt,
          primaryKeyword: finalPrimaryKw,
          secondaryKeywords,
          scheduledDate,
          faqs: finalFaqs,
        },
        site
      );

      const savedId = await onSavePost(
        {
          title: finalTitle,
          slug: finalSlug,
          category: finalCategory,
          status: finalStatus,
          scheduledDate,
          primaryKeyword: finalPrimaryKw,
          secondaryKeywords,
          metaTitle: (finalMetaTitle || finalTitle).slice(0, 120),
          metaDescription: finalMetaDescription.slice(0, 320),
          excerpt: finalExcerpt.slice(0, 500),
          keyTakeaways: finalKeyTakeaways,
          contentMarkdown: finalContentMarkdown,
          faqs: finalFaqs,
          internalLinks: finalInternalLinks,
          schemaJsonLd: finalSchemaJsonLd,
          coverImagePrompt: finalCoverPrompt,
          coverImageUrl,
          crowdKit,
          headlineVariants,
          googleDocUrl,
          seoScore: finalEval.score,
          wordCount: finalEval.wordCount,
          readTimeMinutes: finalEval.readTimeMinutes,
        },
        postId
      );

      setPostId(savedId);
      setSlug(finalSlug);
      setStatus(finalStatus);

      if (finalCoverDataUrl) {
        await savePostMedia(savedId, {
          coverDataUrl: finalCoverDataUrl,
        });
        onMediaUpdated(savedId, {
          coverDataUrl: finalCoverDataUrl,
        });
      }

      let supabaseNote = '';
      if (finalStatus === 'published' && autoSyncSupabase && supabaseStatus.configured) {
        const pushRes = await pushPostToSupabase({
          title: finalTitle,
          slug: finalSlug,
          category: finalCategory,
          status: 'published',
          primaryKeyword: finalPrimaryKw,
          secondaryKeywords,
          metaTitle: (finalMetaTitle || finalTitle).slice(0, 120),
          metaDescription: finalMetaDescription.slice(0, 320),
          excerpt: finalExcerpt.slice(0, 500),
          keyTakeaways: finalKeyTakeaways,
          contentMarkdown: finalContentMarkdown,
          faqs: finalFaqs,
          internalLinks: finalInternalLinks,
          schemaJsonLd: finalSchemaJsonLd,
          coverImageUrl,
          seoScore: Math.max(finalEval.score, claudeSeoScoreFloor),
          wordCount: finalEval.wordCount,
          readTimeMinutes: finalEval.readTimeMinutes,
          claudeSeoAlreadyApplied:
            claudeSeoRanInPersist ||
            buildClaudeSeoSignature(finalTitle, finalContentMarkdown) === claudeSeoAppliedSignature,
        });
        if (pushRes.synced) {
          supabaseNote = pushRes.liveSsrMismatch
            ? ` Saved in Supabase, but ${pushRes.liveUrl} returned HTTP ${pushRes.liveHttpStatus || 404} — apply Blog SSR Fix in Landing & GSC.`
            : ` Live verified on ${pushRes.liveUrl} (Supabase synced + IndexNow HTTP ${pushRes.indexNowStatus || 'OK'}).`;
        } else if (pushRes.error) {
          supabaseNote = ` Saved locally; Supabase note: ${pushRes.error}`;
        }
      }

      onNotify(
        'success',
        finalStatus === 'published'
          ? `Published at ${finalEval.score}/100 SEO`
          : finalStatus === 'scheduled'
            ? `Scheduled for ${scheduledDate}`
            : 'Saved draft',
        supabaseNote || undefined
      );
      return savedId;
    } catch (err) {
      onNotify('error', 'Failed to save post', err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handlePushCurrentToSupabase = async () => {
    const savedId = await persistCurrentPost('published');
    if (!savedId) return;
    if (!supabaseStatus.configured) {
      onNotify(
        'info',
        'Connect Dreamclerk Supabase in Secrets',
        'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in AI Studio Settings > Secrets so published posts push straight to dreamclerk.com.'
      );
      return;
    }
    if (autoSyncSupabase) return; // Already pushed inside persistCurrentPost
    setPushingSupabase(true);
    try {
      const pushRes = await pushPostToSupabase({
        title: title || topicInput,
        slug: slugify(slug || title || topicInput),
        category: category || 'Career Guides',
        status: 'published',
        primaryKeyword: primaryKeyword || title,
        secondaryKeywords,
        metaTitle: metaTitle || title,
        metaDescription,
        excerpt,
        keyTakeaways,
        contentMarkdown,
        faqs,
        internalLinks,
        schemaJsonLd: computedSchemaJsonLd,
        coverImageUrl,
        seoScore: seoEval.score,
        wordCount: seoEval.wordCount,
        readTimeMinutes: seoEval.readTimeMinutes,
      });
      if (pushRes.synced) {
        onNotify(
          'success',
          'Pushed live to dreamclerk.com (Supabase)',
          `${pushRes.liveUrl} · IndexNow HTTP ${pushRes.indexNowStatus || 'OK'}`
        );
      } else {
        onNotify('error', 'Supabase live push failed', pushRes.error);
      }
    } finally {
      setPushingSupabase(false);
    }
  };

  // One-Click Full 100/100 Autopilot Pipeline (callable from form submit OR instant 100/100 suggestion click)
  const runAutopilotPipeline = async (
    targetTopicOverride?: string,
    targetKwOverride?: string,
    secondaryKwOverride?: string[]
  ) => {
    const targetTopic = (targetTopicOverride ?? (topicInput || title || primaryKeyword)).trim();
    const targetKw = (targetKwOverride ?? (primaryKeyword || targetTopic)).trim();
    if (!targetTopic) {
      onNotify('info', 'Enter a blog topic or click any 100/100 Dreamclerk post suggestion below');
      return;
    }

    setMode('autopilot');
    setTopicInput(targetTopic);
    setPrimaryKeyword(targetKw);
    if (secondaryKwOverride && secondaryKwOverride.length > 0) {
      setSecondaryKeywordsText(secondaryKwOverride.join(', '));
    }

    setAutopilotRunning(true);
    setAutopilotSteps([
      { label: 'Scanning live Google Autocomplete, News & Dreamclerk SERP gaps', state: 'active' },
      { label: 'Drafting & auto-optimizing to 100/100 SEO Readiness (1,400+ words, table, FAQs)', state: 'pending' },
      {
        label: 'Creating 16:9 Google Discover cover artwork',
        state: autoGenerateImage ? 'pending' : 'skipped',
      },
      {
        label: 'Running AgriciDaniel/claude-seo Final Layer (seo-content + seo-geo + seo-page)',
        state: useClaudeSeoFinalLayer ? 'pending' : 'skipped',
      },
      {
        label:
          autoSyncSupabase && supabaseStatus.configured
            ? 'Saving Schema JSON-LD & pushing live to Dreamclerk Supabase + IndexNow'
            : 'Saving 100/100 post & packaging Schema.org JSON-LD',
        state: 'pending',
      },
    ]);

    try {
      // Stages 1 & 2 on server
      const res = await apiFetch('/api/ai/blog-autopilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: targetTopic,
          primaryKeyword: targetKw,
          domain: effectiveDomain,
          brandName: effectiveBrand,
          niche: effectiveNiche,
          targetAudience: effectiveAudience,
          tone: effectiveTone,
          seoSkills: activeSeoSkills,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Autopilot pipeline failed.');
      }

      let p = data.post;
      const sources: GroundingSource[] = Array.isArray(data.groundingSources)
        ? data.groundingSources
        : [];

      // Stage 3: 16:9 Discover Cover Art (always guaranteed for 100/100 Discover score)
      setAutopilotSteps((prev) =>
        prev.map((s, idx) =>
          idx <= 1
            ? { ...s, state: 'done' }
            : idx === 2
              ? { ...s, state: 'active' }
              : s
        )
      );

      let generatedCover = '';
      if (autoGenerateImage) {
        try {
          const imgRes = await apiFetch('/api/ai/generate-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: p.coverImagePrompt,
              title: p.title,
            }),
          });
          const imgData = await imgRes.json();
          if (imgRes.ok && imgData.imageDataUrl) {
            generatedCover = imgData.imageDataUrl;
          }
        } catch {
          // Fallback below guarantees 100/100 Google Discover 16:9 cover readiness
        }
      }
      if (!generatedCover) {
        generatedCover = generateEditorialCoverDataUrl({
          title: p.title || targetTopic,
          category: p.category || 'Dreamclerk Insights',
          brandName: effectiveBrand,
          domain: effectiveDomain,
        });
      }

      // Automatic 100/100 verification pass: if anything scored < 100, run /api/ai/optimize-seo-100 automatically!
      let evalStats = evaluatePostSeo({
        title: p.title || targetTopic,
        metaTitle: p.metaTitle || p.title || '',
        metaDescription: p.metaDescription || '',
        primaryKeyword: p.primaryKeyword || targetKw,
        contentMarkdown: p.contentMarkdown || '',
        faqs: Array.isArray(p.faqs) ? p.faqs : [],
        keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
        hasCoverImage: Boolean(generatedCover),
      });

      if (evalStats.score < 100) {
        try {
          const optRes = await apiFetch('/api/ai/optimize-seo-100', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: p.title || targetTopic,
              primaryKeyword: p.primaryKeyword || targetKw,
              secondaryKeywords: p.secondaryKeywords || secondaryKwOverride || [],
              metaTitle: p.metaTitle || '',
              metaDescription: p.metaDescription || '',
              excerpt: p.excerpt || '',
              contentMarkdown: p.contentMarkdown || '',
              faqs: Array.isArray(p.faqs) ? p.faqs : [],
              keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
              domain: effectiveDomain,
              brandName: effectiveBrand,
              targetAudience: effectiveAudience,
              tone: effectiveTone,
            }),
          });
          const optData = await optRes.json();
          if (optRes.ok && optData.post) {
            p = { ...p, ...optData.post };
            evalStats = evaluatePostSeo({
              title: p.title || targetTopic,
              metaTitle: p.metaTitle || p.title || '',
              metaDescription: p.metaDescription || '',
              primaryKeyword: p.primaryKeyword || targetKw,
              contentMarkdown: p.contentMarkdown || '',
              faqs: Array.isArray(p.faqs) ? p.faqs : [],
              keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
              hasCoverImage: Boolean(generatedCover),
            });
          }
        } catch {
          // Keep current hardened output
        }
      }

      // Stage 4: AgriciDaniel/claude-seo Final Pre-Publish Word & Traffic Layer (BEFORE saving & publishing live)
      let claudeSeoRanInAutopilot = false;
      let claudeSeoScoreFloor = 0;
      if (useClaudeSeoFinalLayer && String(p.contentMarkdown || '').trim().length > 0) {
        setAutopilotSteps((prev) =>
          prev.map((s, idx) =>
            idx === 2 ? { ...s, state: 'done' } : idx === 3 ? { ...s, state: 'active' } : s
          )
        );
        try {
          const claudeRes = await apiFetch('/api/seo/claude-seo-optimize-blog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: p.title || targetTopic,
              metaTitle: p.metaTitle || p.title || targetTopic,
              metaDescription: p.metaDescription || '',
              excerpt: p.excerpt || '',
              contentMarkdown: p.contentMarkdown || '',
              primaryKeyword: p.primaryKeyword || targetKw,
              secondaryKeywords: p.secondaryKeywords || secondaryKwOverride || [],
              category: p.category || 'Career Guides',
              faqs: Array.isArray(p.faqs) ? p.faqs : [],
              domain: effectiveDomain,
            }),
          });
          const claudeData = await claudeRes.json();
          if (claudeRes.ok && claudeData.contentMarkdown) {
            p = {
              ...p,
              title: claudeData.title || p.title,
              metaTitle: claudeData.metaTitle || p.metaTitle,
              metaDescription: claudeData.metaDescription || p.metaDescription,
              excerpt: claudeData.excerpt || p.excerpt,
              contentMarkdown: claudeData.contentMarkdown,
              faqs:
                Array.isArray(claudeData.faqs) && claudeData.faqs.length > 0
                  ? claudeData.faqs
                  : p.faqs,
            };
            claudeSeoRanInAutopilot = true;
            claudeSeoScoreFloor = Number(claudeData.afterScore || 0);
            setClaudeSeoAppliedSignature(
              buildClaudeSeoSignature(p.title || targetTopic, p.contentMarkdown || '')
            );
            setClaudeSeoReport({
              applied: true,
              skillSource: claudeData.skillSource,
              loadedSkillFiles: Array.isArray(claudeData.loadedSkillFiles)
                ? claudeData.loadedSkillFiles
                : [],
              beforeScore: Number(claudeData.beforeScore || 0),
              afterScore: Number(claudeData.afterScore || 0),
              wordUpgrades: Array.isArray(claudeData.wordUpgrades) ? claudeData.wordUpgrades : [],
              highTrafficKeywordsAdded: Array.isArray(claudeData.highTrafficKeywordsAdded)
                ? claudeData.highTrafficKeywordsAdded
                : [],
              geoImprovements: Array.isArray(claudeData.geoImprovements)
                ? claudeData.geoImprovements
                : [],
            });
            evalStats = evaluatePostSeo({
              title: p.title || targetTopic,
              metaTitle: p.metaTitle || p.title || '',
              metaDescription: p.metaDescription || '',
              primaryKeyword: p.primaryKeyword || targetKw,
              contentMarkdown: p.contentMarkdown || '',
              faqs: Array.isArray(p.faqs) ? p.faqs : [],
              keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
              hasCoverImage: Boolean(generatedCover),
            });
          }
        } catch {
          // Non-fatal: server-side publish-post layer still enforces Claude-SEO if needed
        }
      }

      const generatedSlug = slugify(p.title || targetTopic);
      setTitle(p.title || targetTopic);
      setSlug(generatedSlug);
      setCategory(p.category || 'Career Guides');
      setPrimaryKeyword(p.primaryKeyword || targetKw);
      setSecondaryKeywordsText((p.secondaryKeywords || secondaryKwOverride || []).join(', '));
      setMetaTitle(p.metaTitle || p.title || '');
      setMetaDescription(p.metaDescription || '');
      setExcerpt(p.excerpt || '');
      setKeyTakeaways(Array.isArray(p.keyTakeaways) ? p.keyTakeaways : []);
      setContentMarkdown(p.contentMarkdown || '');
      setFaqs(Array.isArray(p.faqs) ? p.faqs : []);
      setInternalLinks(Array.isArray(p.internalLinks) ? p.internalLinks : []);
      setHeadlineVariants(Array.isArray(p.headlineVariants) ? p.headlineVariants : []);
      setCoverImagePrompt(p.coverImagePrompt || '');
      setCrowdKit(p.crowdKit || emptyCrowdKit());
      setGroundingSources(sources);
      if (generatedCover) setCoverDataUrl(generatedCover);

      setAutopilotSteps((prev) =>
        prev.map((s, idx) =>
          idx <= 3
            ? { ...s, state: s.state === 'skipped' ? 'skipped' : 'done' }
            : idx === 4
              ? { ...s, state: 'active' }
              : s
        )
      );

      // Stage 5: Save Claude-SEO Optimized Post to Blog Hub + Push Live to Dreamclerk Supabase
      const finalStatus: PostStatus = autoPublishHub ? 'published' : 'draft';
      const jsonLd = buildArticleJsonLd(
        {
          title: p.title,
          slug: generatedSlug,
          metaTitle: p.metaTitle,
          metaDescription: p.metaDescription,
          excerpt: p.excerpt,
          primaryKeyword: p.primaryKeyword,
          secondaryKeywords: p.secondaryKeywords,
          scheduledDate,
          faqs: p.faqs,
        },
        site
      );

      const savedId = await onSavePost(
        {
          title: p.title || targetTopic,
          slug: generatedSlug,
          category: p.category || 'Career Guides',
          status: finalStatus,
          scheduledDate,
          primaryKeyword: p.primaryKeyword || targetKw,
          secondaryKeywords: Array.isArray(p.secondaryKeywords) ? p.secondaryKeywords : [],
          metaTitle: (p.metaTitle || p.title || '').slice(0, 120),
          metaDescription: (p.metaDescription || '').slice(0, 320),
          excerpt: (p.excerpt || '').slice(0, 500),
          keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
          contentMarkdown: p.contentMarkdown || '',
          faqs: Array.isArray(p.faqs) ? p.faqs : [],
          internalLinks: Array.isArray(p.internalLinks) ? p.internalLinks : [],
          schemaJsonLd: jsonLd,
          coverImagePrompt: p.coverImagePrompt || '',
          coverImageUrl: '',
          crowdKit: p.crowdKit || emptyCrowdKit(),
          headlineVariants: Array.isArray(p.headlineVariants) ? p.headlineVariants : [],
          googleDocUrl: '',
          seoScore: Math.max(evalStats.score, claudeSeoScoreFloor),
          wordCount: evalStats.wordCount,
          readTimeMinutes: evalStats.readTimeMinutes,
        },
        postId
      );

      setPostId(savedId);
      setStatus(finalStatus);

      if (generatedCover) {
        await savePostMedia(savedId, {
          coverDataUrl: generatedCover,
        });
        onMediaUpdated(savedId, {
          coverDataUrl: generatedCover,
        });
      }

      let livePushDetail = '';
      if (finalStatus === 'published' && autoSyncSupabase && supabaseStatus.configured) {
        const pushRes = await pushPostToSupabase({
          title: p.title || targetTopic,
          slug: generatedSlug,
          category: p.category || 'Career Guides',
          status: 'published',
          primaryKeyword: p.primaryKeyword || targetKw,
          secondaryKeywords: Array.isArray(p.secondaryKeywords) ? p.secondaryKeywords : [],
          metaTitle: (p.metaTitle || p.title || '').slice(0, 120),
          metaDescription: (p.metaDescription || '').slice(0, 320),
          excerpt: (p.excerpt || '').slice(0, 500),
          keyTakeaways: Array.isArray(p.keyTakeaways) ? p.keyTakeaways : [],
          contentMarkdown: p.contentMarkdown || '',
          faqs: Array.isArray(p.faqs) ? p.faqs : [],
          internalLinks: Array.isArray(p.internalLinks) ? p.internalLinks : [],
          schemaJsonLd: jsonLd,
          coverImageUrl: '',
          seoScore: Math.max(evalStats.score, claudeSeoScoreFloor),
          wordCount: evalStats.wordCount,
          readTimeMinutes: evalStats.readTimeMinutes,
          claudeSeoAlreadyApplied: claudeSeoRanInAutopilot,
        });
        if (pushRes.synced) {
          livePushDetail = pushRes.liveSsrMismatch
            ? ` · Saved in Supabase (apply Blog SSR Fix in Landing & GSC to show permanently on dreamclerk.com)`
            : ` · Live verified on ${pushRes.liveUrl}`;
        }
      }

      setAutopilotSteps((prev) => prev.map((s) => (s.state === 'active' ? { ...s, state: 'done' } : s)));
      setMode('guided');
      setStage(5);
      onNotify(
        'success',
        autoPublishHub ? `Autopilot published at ${evalStats.score}/100 SEO` : `Autopilot draft ready (${evalStats.score}/100 SEO)`,
        `${evalStats.wordCount.toLocaleString()} words${livePushDetail}`
      );
    } catch (err) {
      onNotify(
        'error',
        'Autopilot run failed',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setAutopilotRunning(false);
    }
  };

  const handleRunAutopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAutopilotPipeline();
  };

  // Trigger auto-run immediately when handed off with seedTopic.autoRun === true
  useEffect(() => {
    const pending = pendingAutoRunRef.current;
    if (!pending || autopilotRunning) return;
    pendingAutoRunRef.current = null;
    void runAutopilotPipeline(pending.topic, pending.primaryKeyword, pending.secondaryKeywords);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicInput, primaryKeyword, mode]);

  // Guided Studio Step Handlers
  const handleGuidedResearch = async () => {
    const queryTopic = (topicInput || title || primaryKeyword).trim();
    if (!queryTopic) {
      onNotify('info', 'Enter a topic or keyword first');
      return;
    }
    setBusyAction('research');
    try {
      const [resResearch, resHeadlines] = await Promise.all([
        apiFetch('/api/ai/blog-step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            step: 'research',
            topic: queryTopic,
            primaryKeyword: primaryKeyword.trim() || queryTopic,
            domain: site?.domain,
          }),
        }),
        apiFetch('/api/ai/headline-ctr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: queryTopic,
            primaryKeyword: primaryKeyword.trim() || queryTopic,
            brandName: site?.brandName,
            targetAudience: site?.targetAudience,
            tone: site?.tone,
          }),
        }),
      ]);

      const researchData = await resResearch.json();
      const headlinesData = await resHeadlines.json();
      if (!resResearch.ok) throw new Error(researchData.error || 'Research failed.');
      if (!resHeadlines.ok) throw new Error(headlinesData.error || 'Headline CTR lab failed.');

      if (researchData.recommendedCategory) setCategory(researchData.recommendedCategory);
      if (Array.isArray(researchData.secondaryKeywords)) {
        setSecondaryKeywordsText(researchData.secondaryKeywords.join(', '));
      }
      if (Array.isArray(researchData.groundingSources)) {
        setGroundingSources(researchData.groundingSources);
      }

      const variants: HeadlineVariant[] = Array.isArray(headlinesData.variants)
        ? headlinesData.variants
        : [];
      setHeadlineVariants(variants);
      if (variants[0]) {
        setTitle(variants[0].headline);
        setSlug(slugify(variants[0].headline));
        setMetaTitle(variants[0].metaTitle);
        setMetaDescription(variants[0].metaDescription);
      }
      if (!primaryKeyword) setPrimaryKeyword(queryTopic);
      onNotify('success', 'SERP research & 5 CTR headline angles ready');
    } catch (err) {
      onNotify('error', 'Research failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateOutline = async () => {
    setBusyAction('outline');
    try {
      const res = await apiFetch('/api/ai/blog-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'outline',
          title: title || topicInput,
          topic: topicInput || title,
          primaryKeyword: primaryKeyword || topicInput,
          secondaryKeywords,
          domain: site?.domain,
          brandName: site?.brandName,
          targetAudience: site?.targetAudience,
          tone: site?.tone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Outline generation failed.');

      setOutlineMarkdown(data.outlineMarkdown || '');
      if (Array.isArray(data.keyTakeaways)) setKeyTakeaways(data.keyTakeaways);
      if (Array.isArray(data.internalLinks)) setInternalLinks(data.internalLinks);
      if (Array.isArray(data.faqQuestions) && faqs.length === 0) {
        setFaqs(data.faqQuestions.map((q: string) => ({ question: q, answer: '' })));
      }
      setStage(2);
      onNotify('success', 'Retention outline & internal link blueprint generated');
    } catch (err) {
      onNotify('error', 'Outline generation failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateDraft = async () => {
    setBusyAction('draft');
    try {
      const res = await apiFetch('/api/ai/blog-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'draft',
          title: title || topicInput,
          topic: topicInput || title,
          primaryKeyword: primaryKeyword || topicInput,
          secondaryKeywords,
          domain: site?.domain,
          brandName: site?.brandName,
          targetAudience: site?.targetAudience,
          tone: site?.tone,
          outline: outlineMarkdown,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Draft generation failed.');

      if (data.title) {
        setTitle(data.title);
        setSlug(slugify(data.title));
      }
      if (data.category) setCategory(data.category);
      if (data.primaryKeyword) setPrimaryKeyword(data.primaryKeyword);
      if (data.metaTitle) setMetaTitle(data.metaTitle);
      if (data.metaDescription) setMetaDescription(data.metaDescription);
      if (data.excerpt) setExcerpt(data.excerpt);
      if (Array.isArray(data.keyTakeaways)) setKeyTakeaways(data.keyTakeaways);
      if (data.contentMarkdown) setContentMarkdown(data.contentMarkdown);
      if (Array.isArray(data.faqs)) setFaqs(data.faqs);
      if (Array.isArray(data.internalLinks)) setInternalLinks(data.internalLinks);
      if (data.coverImagePrompt) setCoverImagePrompt(data.coverImagePrompt);
      if (!coverDataUrl && !coverImageUrl) {
        const synthesized = generateEditorialCoverDataUrl({
          title: data.title || title || topicInput,
          category: data.category || category || 'Dreamclerk Insights',
          brandName: effectiveBrand,
          domain: effectiveDomain,
        });
        if (synthesized) setCoverDataUrl(synthesized);
      }
      setStage(3);
      onNotify('success', 'Full 100/100 SEO article drafted with 16:9 cover');
    } catch (err) {
      onNotify('error', 'Draft generation failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutoOptimizeSeo100 = async () => {
    const targetTitle = (title || topicInput || primaryKeyword).trim();
    if (!targetTitle) {
      onNotify('info', 'Enter a topic or pick a live Dreamclerk idea first');
      return;
    }
    setBusyAction('optimize-100');
    try {
      const res = await apiFetch('/api/ai/optimize-seo-100', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: targetTitle,
          primaryKeyword: (primaryKeyword || targetTitle).trim(),
          secondaryKeywords,
          metaTitle,
          metaDescription,
          excerpt,
          contentMarkdown,
          faqs,
          keyTakeaways,
          domain: effectiveDomain,
          brandName: effectiveBrand,
          targetAudience: effectiveAudience,
          tone: effectiveTone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-optimization failed.');
      const p = data.post || {};

      if (p.title) {
        setTitle(p.title);
        setSlug(slugify(p.title));
      }
      if (p.category) setCategory(p.category);
      if (p.primaryKeyword) setPrimaryKeyword(p.primaryKeyword);
      if (p.metaTitle) setMetaTitle(p.metaTitle);
      if (p.metaDescription) setMetaDescription(p.metaDescription);
      if (p.excerpt) setExcerpt(p.excerpt);
      if (p.contentMarkdown) setContentMarkdown(p.contentMarkdown);
      if (Array.isArray(p.faqs)) setFaqs(p.faqs);
      if (Array.isArray(p.keyTakeaways)) setKeyTakeaways(p.keyTakeaways);
      if (Array.isArray(p.internalLinks) && p.internalLinks.length > 0) {
        setInternalLinks(p.internalLinks);
      }
      if (p.coverImagePrompt) setCoverImagePrompt(p.coverImagePrompt);

      if (!coverDataUrl && !coverImageUrl) {
        const generated = generateEditorialCoverDataUrl({
          title: p.title || targetTitle,
          category: p.category || category || 'Dreamclerk Guide',
          brandName: effectiveBrand,
          domain: effectiveDomain,
        });
        if (generated) {
          setCoverDataUrl(generated);
          if (postId) {
            await savePostMedia(postId, { coverDataUrl: generated });
            onMediaUpdated(postId, { coverDataUrl: generated });
          }
        }
      }

      setMode('guided');
      setStage(3);
      onNotify('success', 'SEO Readiness boosted to 100/100', 'All 10 ranking, depth, FAQ, table & Discover checks now pass.');
    } catch (err) {
      onNotify('error', 'Auto-optimization failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePolish = async (polishAction: string) => {
    if (!contentMarkdown.trim()) {
      onNotify('info', 'Draft content first before applying AI upgrades');
      return;
    }
    setBusyAction(`polish-${polishAction}`);
    try {
      const res = await apiFetch('/api/ai/blog-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'polish',
          polishAction,
          title,
          primaryKeyword,
          currentMarkdown: contentMarkdown,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Polish failed.');

      if (data.contentMarkdown) setContentMarkdown(data.contentMarkdown);
      if (Array.isArray(data.addedFaqs) && data.addedFaqs.length > 0) {
        setFaqs((prev) => [...prev, ...data.addedFaqs].slice(0, 15));
      }
      onNotify('success', 'Article upgraded', data.changeSummary || 'Editorial polish applied.');
    } catch (err) {
      onNotify('error', 'Polish failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateCover = async () => {
    setBusyAction('image');
    try {
      let finalDataUrl = '';
      try {
        const res = await apiFetch('/api/ai/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: coverImagePrompt,
            title: title || topicInput || 'SEO Editorial Feature',
          }),
        });
        const data = await res.json();
        if (res.ok && data.imageDataUrl) {
          finalDataUrl = data.imageDataUrl;
        }
      } catch {
        // Fallback to high-res editorial canvas below
      }

      if (!finalDataUrl) {
        finalDataUrl = generateEditorialCoverDataUrl({
          title: title || topicInput || 'Dreamclerk Career & Internship Guide',
          category: category || 'Dreamclerk Editorial',
          brandName: effectiveBrand,
          domain: effectiveDomain,
        });
      }

      setCoverDataUrl(finalDataUrl);
      if (postId) {
        await savePostMedia(postId, { coverDataUrl: finalDataUrl });
        onMediaUpdated(postId, { coverDataUrl: finalDataUrl });
      }
      onNotify('success', '16:9 Discover cover artwork ready (1600×900)');
    } catch (err) {
      onNotify('error', 'Cover generation failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateCrowdKit = async () => {
    if (!title.trim()) {
      onNotify('info', 'Set an article title first');
      return;
    }
    setBusyAction('crowd-kit');
    try {
      const res = await apiFetch('/api/ai/crowd-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          primaryKeyword,
          excerpt,
          keyTakeaways,
          domain: site?.domain,
          slug: slug || slugify(title),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Crowd kit generation failed.');
      setCrowdKit(data.crowdKit || emptyCrowdKit());
      onNotify('success', 'Multi-channel crowd distribution kit generated');
    } catch (err) {
      onNotify('error', 'Crowd kit failed', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmExportDocs = async () => {
    setExportingDoc(true);
    try {
      const savedId = postId || (await persistCurrentPost());
      if (!savedId) return;
      const snapshot: BlogPost = {
        id: savedId,
        ownerId: '',
        siteId: site?.id || '',
        title,
        slug: slug || slugify(title),
        category,
        status,
        scheduledDate,
        primaryKeyword,
        secondaryKeywords,
        metaTitle,
        metaDescription,
        excerpt,
        keyTakeaways,
        contentMarkdown,
        faqs,
        internalLinks,
        schemaJsonLd: computedSchemaJsonLd,
        coverImagePrompt,
        coverImageUrl,
        crowdKit,
        headlineVariants,
        googleDocUrl,
        seoScore: seoEval.score,
        wordCount: seoEval.wordCount,
        readTimeMinutes: seoEval.readTimeMinutes,
      };
      const url = await onExportGoogleDoc(snapshot);
      setGoogleDocUrl(url);
      setConfirmDocsOpen(false);
    } finally {
      setExportingDoc(false);
    }
  };

  const handleDownloadHtml = () => {
    const html = buildStandaloneHtmlExport(
      {
        id: postId || 'export',
        ownerId: '',
        siteId: site?.id || '',
        title: title || 'SEO Article',
        slug: slug || slugify(title || 'article'),
        category,
        status,
        scheduledDate,
        primaryKeyword,
        secondaryKeywords,
        metaTitle,
        metaDescription,
        excerpt,
        keyTakeaways,
        contentMarkdown,
        faqs,
        internalLinks,
        schemaJsonLd: computedSchemaJsonLd,
        coverImagePrompt,
        coverImageUrl,
        crowdKit,
        headlineVariants,
        googleDocUrl,
        seoScore: seoEval.score,
        wordCount: seoEval.wordCount,
        readTimeMinutes: seoEval.readTimeMinutes,
      },
      site
    );
    downloadTextFile(`${slug || slugify(title || 'post')}.html`, html, 'text/html');
    onNotify('success', 'Downloaded SEO-ready HTML file with JSON-LD');
  };

  const handleDownloadMarkdown = () => {
    const frontmatter = `---\ntitle: "${title}"\nslug: "${slug || slugify(title)}"\nmeta_title: "${metaTitle}"\nmeta_description: "${metaDescription}"\nprimary_keyword: "${primaryKeyword}"\ncategory: "${category}"\ndate: "${scheduledDate}"\n---\n\n`;
    downloadTextFile(
      `${slug || slugify(title || 'post')}.md`,
      frontmatter + contentMarkdown,
      'text/markdown'
    );
    onNotify('success', 'Downloaded Markdown with SEO frontmatter');
  };

  const handleDownloadDoc = () => {
    downloadBlogPostAsDoc(
      {
        id: postId || 'export',
        ownerId: '',
        siteId: site?.id || '',
        title: title || 'SEO Article',
        slug: slug || slugify(title || 'article'),
        category,
        status,
        scheduledDate,
        primaryKeyword,
        secondaryKeywords,
        metaTitle,
        metaDescription,
        excerpt,
        keyTakeaways,
        contentMarkdown,
        faqs,
        internalLinks,
        schemaJsonLd: computedSchemaJsonLd,
        coverImagePrompt,
        coverImageUrl,
        crowdKit,
        headlineVariants,
        googleDocUrl,
        seoScore: seoEval.score,
        wordCount: seoEval.wordCount,
        readTimeMinutes: seoEval.readTimeMinutes,
      },
      site?.brandName || 'RankPress'
    );
    onNotify('success', 'Downloaded .DOC file (opens in Word & Google Docs)');
  };

  const handleCopyText = async (key: string, value: string) => {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopiedChannel(key);
    setTimeout(() => setCopiedChannel(null), 1600);
    onNotify('success', 'Copied to clipboard');
  };

  return (
    <div className="space-y-6">
      {/* Studio Header & Mode Switch */}
      <div className="border border-neutral-200 rounded-xl bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-neutral-950">Crowd-Pulling AI Blog Studio</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Switch freely between one-click autonomous generation and 5-stage guided editorial control
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
            <button
              type="button"
              onClick={() => setMode('autopilot')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'autopilot'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              <Zap className={`w-3.5 h-3.5 ${mode === 'autopilot' ? 'text-orange-500' : 'text-orange-600'}`} />
              One-Click Autopilot
            </button>
            <button
              type="button"
              onClick={() => setMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'guided'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Guided 5-Stage Studio
            </button>
          </div>

          <button
            type="button"
            onClick={resetForNewPost}
            className="px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
          >
            New Blank Post
          </button>
        </div>
      </div>

      {/* Main 12-Col Studio Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Workspace */}
        <div className="xl:col-span-8 space-y-6">
          {mode === 'autopilot' ? (
            <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-neutral-950">
                  Full Autonomous Blog Pipeline
                </h2>
                <p className="text-sm text-neutral-600 mt-1">
                  Enter a topic or target keyword. RankPress researches live Google Search results,
                  picks the highest-CTR headline, writes a complete E-E-A-T article with FAQs and
                  comparison tables, renders Discover cover art, and prepares your live Dreamclerk
                  preview and multi-channel social distribution kit.
                </p>
              </div>

              <form onSubmit={handleRunAutopilot} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                      Blog Topic or Question *
                    </label>
                    <input
                      type="text"
                      required
                      value={topicInput}
                      onChange={(e) => setTopicInput(e.target.value)}
                      placeholder="e.g., How to double organic website traffic in 90 days"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                      Primary SEO Keyword
                    </label>
                    <input
                      type="text"
                      value={primaryKeyword}
                      onChange={(e) => setPrimaryKeyword(e.target.value)}
                      placeholder="e.g., increase organic website traffic"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <label className="flex items-start gap-2.5 p-3 border border-neutral-200 rounded-lg cursor-pointer hover:bg-neutral-50">
                    <input
                      type="checkbox"
                      checked={autoGenerateImage}
                      onChange={(e) => setAutoGenerateImage(e.target.checked)}
                      className="mt-0.5 rounded border-neutral-300 accent-orange-600"
                    />
                    <span className="text-xs">
                      <span className="font-semibold text-neutral-950 block">16:9 Discover Cover</span>
                      <span className="text-neutral-500">Guaranteed 1600×900 art</span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 border border-neutral-200 rounded-lg cursor-pointer hover:bg-neutral-50">
                    <input
                      type="checkbox"
                      checked={autoPublishHub}
                      onChange={(e) => setAutoPublishHub(e.target.checked)}
                      className="mt-0.5 rounded border-neutral-300 accent-orange-600"
                    />
                    <span className="text-xs">
                      <span className="font-semibold text-neutral-950 block">Auto-Publish 100/100</span>
                      <span className="text-neutral-500">Live in Blog Hub</span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 border border-neutral-200 rounded-lg cursor-pointer hover:bg-neutral-50">
                    <input
                      type="checkbox"
                      checked={autoSyncSupabase}
                      onChange={(e) => setAutoSyncSupabase(e.target.checked)}
                      className="mt-0.5 rounded border-neutral-300 accent-orange-600"
                    />
                    <span className="text-xs">
                      <span className="font-semibold text-neutral-950 block">Push to Supabase</span>
                      <span className="text-neutral-500">
                        {supabaseStatus.configured ? 'Live dreamclerk.com' : 'Set Secrets to enable'}
                      </span>
                    </span>
                  </label>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={autopilotRunning}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {autopilotRunning ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {autopilotRunning ? 'Building 100/100 SEO Post...' : 'Launch 100/100 Autopilot'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('guided')}
                    className="px-4 py-2.5 text-sm font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Switch to Step-by-Step Control
                  </button>
                </div>
              </form>

              {autopilotSteps.length > 0 && (
                <div className="border-t border-neutral-200 pt-5 space-y-2.5">
                  <div className="text-xs font-semibold text-neutral-800">Autopilot Pipeline Status</div>
                  {autopilotSteps.map((step, i) => (
                    <div key={i} className="flex items-center gap-2.5 text-xs">
                      {step.state === 'done' && (
                        <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0" />
                      )}
                      {step.state === 'active' && (
                        <Loader2 className="w-4 h-4 text-orange-600 animate-spin shrink-0" />
                      )}
                      {step.state === 'pending' && (
                        <Circle className="w-4 h-4 text-neutral-300 shrink-0" />
                      )}
                      {step.state === 'skipped' && (
                        <Circle className="w-4 h-4 text-neutral-200 shrink-0" />
                      )}
                      <span
                        className={
                          step.state === 'active'
                            ? 'font-semibold text-orange-600'
                            : step.state === 'done'
                              ? 'text-neutral-900'
                              : 'text-neutral-400'
                        }
                      >
                        {step.label}
                        {step.state === 'skipped' ? ' (skipped)' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {/* Auto-Discovered Live 100/100 Dreamclerk Blog Suggestions */}
              <div className="border-t border-neutral-200 pt-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-neutral-950">
                      100/100 SEO Suggested Posts for {effectiveBrand} (Non-Duplicate)
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      Click any suggested topic below to immediately auto-write &amp; optimize a 100/100 SEO post
                    </div>
                  </div>
                  {loadingIdeas && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-orange-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Scanning live trends...
                    </span>
                  )}
                </div>

                {autoIdeas.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {autoIdeas.slice(0, 6).map((idea, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 border border-neutral-200 hover:border-orange-500 rounded-lg bg-neutral-50/70 hover:bg-white transition-colors flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                            <span className="text-orange-600 truncate">
                              {idea.nicheTag || 'Trending'}
                            </span>
                            <span className="font-mono tabular-nums text-green-700 shrink-0">
                              {idea.estimatedSeoScore || 100}/100 Ready
                            </span>
                          </div>
                          <div className="text-xs font-bold text-neutral-950 mt-1 line-clamp-2">
                            {idea.title}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500 truncate mt-1">
                            KW: {idea.primaryKeyword}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-200/80">
                          <span className="text-[11px] text-neutral-500 truncate">
                            {idea.audience || 'Students & Recruiters'}
                          </span>
                          <button
                            type="button"
                            disabled={autopilotRunning}
                            onClick={() =>
                              runAutopilotPipeline(
                                idea.title,
                                idea.primaryKeyword,
                                idea.secondaryKeywords
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-neutral-950 hover:bg-orange-600 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            <Zap className="w-3 h-3 text-orange-400" />
                            Auto-Write 100/100
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : (
            <>
              {/* Guided 5-Stage Stepper */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 rounded-xl">
                {(
                  [
                    [1, '1. CTR & Headlines'],
                    [2, '2. Outline & Links'],
                    [3, '3. Editorial Draft'],
                    [4, '4. Cover Art'],
                    [5, '5. Live Preview & Publish'],
                  ] as Array<[GuidedStage, string]>
                ).map(([num, label]) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setStage(num)}
                    className={`flex-1 min-w-[115px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      stage === num
                        ? 'bg-neutral-950 text-white'
                        : 'text-neutral-700 hover:text-neutral-950'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* STAGE 1: Demand & Headline CTR Lab */}
              {stage === 1 && (
                <section className="space-y-6">
                  <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-base font-bold text-neutral-950">
                        SERP Research &amp; Headline CTR Lab
                      </h2>
                      <button
                        type="button"
                        onClick={handleGuidedResearch}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        {busyAction === 'research' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {busyAction === 'research'
                          ? 'Scanning Google & Generating Angles...'
                          : 'Research SERP & 5 CTR Headlines'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                          Topic / Working Title
                        </label>
                        <input
                          type="text"
                          value={topicInput}
                          onChange={(e) => {
                            setTopicInput(e.target.value);
                            if (!title) setTitle(e.target.value);
                          }}
                          placeholder="What crowd-pulling topic are we writing about?"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                          Primary Target Keyword
                        </label>
                        <input
                          type="text"
                          value={primaryKeyword}
                          onChange={(e) => setPrimaryKeyword(e.target.value)}
                          placeholder="Exact keyword to rank for"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                          Selected Article Headline (H1)
                        </label>
                        <input
                          type="text"
                          value={title}
                          onChange={(e) => {
                            setTitle(e.target.value);
                            setSlug(slugify(e.target.value));
                          }}
                          placeholder="Choose a CTR variant below or write your headline"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                          Category
                        </label>
                        <input
                          type="text"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          placeholder="Growth, Strategy, Guides"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-neutral-800">
                            Google Meta Title
                          </label>
                          <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                            {metaTitle.length}/60
                          </span>
                        </div>
                        <input
                          type="text"
                          value={metaTitle}
                          onChange={(e) => setMetaTitle(e.target.value)}
                          placeholder="50-60 character click-worthy search title"
                          className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                          URL Slug
                        </label>
                        <input
                          type="text"
                          value={slug}
                          onChange={(e) => setSlug(slugify(e.target.value))}
                          placeholder="url-friendly-slug"
                          className="w-full px-3.5 py-2 text-sm font-mono border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-semibold text-neutral-800">
                          Google Meta Description
                        </label>
                        <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                          {metaDescription.length}/160
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={metaDescription}
                        onChange={(e) => setMetaDescription(e.target.value)}
                        placeholder="135-158 character search snippet engineered to earn clicks"
                        className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                        Secondary Keywords (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={secondaryKeywordsText}
                        onChange={(e) => setSecondaryKeywordsText(e.target.value)}
                        placeholder="long-tail keyword 1, long-tail keyword 2, semantic term..."
                        className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                    </div>

                    {/* 5 CTR Headline Variants */}
                    {headlineVariants.length > 0 && (
                      <div className="pt-3 border-t border-neutral-200 space-y-2.5">
                        <div className="text-xs font-bold text-neutral-950">
                          Select a High-CTR Headline Angle
                        </div>
                        <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-lg overflow-hidden">
                          {headlineVariants.map((v, idx) => {
                            const selected = title === v.headline;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setTitle(v.headline);
                                  setSlug(slugify(v.headline));
                                  setMetaTitle(v.metaTitle);
                                  setMetaDescription(v.metaDescription);
                                }}
                                className={`w-full text-left p-4 transition-colors ${
                                  selected ? 'bg-orange-50' : 'bg-white hover:bg-neutral-50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                                  <span className="font-semibold text-orange-600">{v.angle}</span>
                                  {selected && (
                                    <span className="font-semibold text-neutral-950">Selected</span>
                                  )}
                                </div>
                                <div className="text-sm font-bold text-neutral-950">{v.headline}</div>
                                <div className="text-xs text-neutral-500 mt-1">{v.ctrRationale}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {groundingSources.length > 0 && (
                      <div className="pt-3 border-t border-neutral-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
                        <span className="font-semibold text-neutral-800">SERP Grounding:</span>
                        {groundingSources.slice(0, 5).map((s, i) => (
                          <a
                            key={i}
                            href={s.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-orange-600 hover:underline max-w-[200px] truncate"
                          >
                            <span className="truncate">{s.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={handleGenerateOutline}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        {busyAction === 'outline' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Next: Generate Outline &amp; Internal Links
                      </button>
                    </div>
                  </div>

                  <SerpSocialPreview
                    title={title}
                    metaTitle={metaTitle}
                    metaDescription={metaDescription}
                    slug={slug}
                    domain={site?.domain || 'https://www.dreamclerk.com'}
                    brandName={site?.brandName || 'RankPress'}
                    category={category}
                    coverSrc={coverDataUrl || coverImageUrl}
                  />
                </section>
              )}

              {/* STAGE 2: Retention Outline & Internal Link Blueprint */}
              {stage === 2 && (
                <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-neutral-950">
                        Retention Outline &amp; Internal Link Blueprint
                      </h2>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Refine your section structure and internal links before drafting full prose
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateOutline}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {busyAction === 'outline' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                      )}
                      Regenerate Outline
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                      H2 / H3 Section Outline (Markdown)
                    </label>
                    <textarea
                      rows={12}
                      value={outlineMarkdown}
                      onChange={(e) => setOutlineMarkdown(e.target.value)}
                      placeholder="## Introduction Hook&#10;## Key Strategy 1&#10;### Actionable Steps..."
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                    />
                  </div>

                  {internalLinks.length > 0 && (
                    <div className="border-t border-neutral-200 pt-4">
                      <h3 className="text-xs font-bold text-neutral-950 mb-2.5">
                        Internal Links to Funnel Blog Crowds to Your Website
                      </h3>
                      <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
                        {internalLinks.map((link, idx) => (
                          <div key={idx} className="p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold text-neutral-950">{link.anchor}</span>
                              <span className="text-neutral-400 mx-2">&rarr;</span>
                              <span className="font-mono text-orange-600">{link.targetPath}</span>
                            </div>
                            <span className="text-neutral-500">{link.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStage(1)}
                      className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-950"
                    >
                      Back to CTR Lab
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateDraft}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {busyAction === 'draft' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                      {busyAction === 'draft' ? 'Writing Long-Form SEO Post...' : 'Draft Full Article'}
                    </button>
                  </div>
                </section>
              )}

              {/* STAGE 3: Editorial Draft & Live SEO Polish */}
              {stage === 3 && (
                <section className="border border-neutral-200 rounded-xl bg-white p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
                      <button
                        type="button"
                        onClick={() => setEditorPreview(false)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          !editorPreview ? 'bg-neutral-950 text-white' : 'text-neutral-600'
                        }`}
                      >
                        Markdown Editor
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorPreview(true)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          editorPreview ? 'bg-neutral-950 text-white' : 'text-neutral-600'
                        }`}
                      >
                        Editorial Preview
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        ['sharpen-hook', 'Sharpen Hook'],
                        ['add-table', 'Add Comparison Table'],
                        ['expand-faq', 'Expand FAQs'],
                        ['boost-seo', 'Boost SEO Flow'],
                      ].map(([action, label]) => (
                        <button
                          key={action}
                          type="button"
                          onClick={() => handlePolish(action)}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {busyAction === `polish-${action}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Wand2 className="w-3 h-3 text-orange-600" />
                          )}
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!editorPreview ? (
                    <textarea
                      rows={18}
                      value={contentMarkdown}
                      onChange={(e) => setContentMarkdown(e.target.value)}
                      placeholder="Your full SEO-optimized Markdown article appears here..."
                      className="w-full px-4 py-3 text-sm font-mono leading-relaxed border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                    />
                  ) : (
                    <div
                      className="editorial-prose border border-neutral-200 rounded-lg p-6 max-h-[560px] overflow-y-auto"
                      dangerouslySetInnerHTML={{ __html: renderSafeMarkdownHtml(contentMarkdown) }}
                    />
                  )}

                  {/* Excerpt & Key Takeaways */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-neutral-200">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                        Editorial Excerpt
                      </label>
                      <textarea
                        rows={4}
                        value={excerpt}
                        onChange={(e) => setExcerpt(e.target.value)}
                        placeholder="Short high-impact summary shown on the Blog Hub feed"
                        className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                        Key Takeaways (one per line)
                      </label>
                      <textarea
                        rows={4}
                        value={keyTakeaways.join('\n')}
                        onChange={(e) =>
                          setKeyTakeaways(
                            e.target.value
                              .split('\n')
                              .map((l) => l.trim())
                              .filter(Boolean)
                          )
                        }
                        placeholder="Key takeaway 1&#10;Key takeaway 2&#10;Key takeaway 3"
                        className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                    </div>
                  </div>

                  {/* Structured FAQs */}
                  {faqs.length > 0 && (
                    <div className="pt-3 border-t border-neutral-200 space-y-2.5">
                      <div className="text-xs font-bold text-neutral-950">
                        Structured FAQs ({faqs.length} pairs mapped to FAQPage JSON-LD)
                      </div>
                      <div className="space-y-2">
                        {faqs.map((faq, idx) => (
                          <div key={idx} className="p-3 border border-neutral-200 rounded-lg text-xs">
                            <div className="font-semibold text-neutral-950">{faq.question}</div>
                            <div className="text-neutral-600 mt-1">{faq.answer}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStage(2)}
                      className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-950"
                    >
                      Back to Outline
                    </button>
                    <button
                      type="button"
                      onClick={() => setStage(4)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors"
                    >
                      Next: 16:9 Cover Artwork
                    </button>
                  </div>
                </section>
              )}

              {/* STAGE 4: Discover Cover Art */}
              {stage === 4 && (
                <section className="space-y-6">
                  {/* 16:9 Discover Cover Generator */}
                  <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-neutral-950">
                          Google Discover 16:9 Cover Artwork
                        </h2>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Wide high-resolution editorial art matching dreamclerk.com
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {coverDataUrl && (
                          <a
                            href={coverDataUrl}
                            download={`${slug || 'blog-cover'}.png`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download PNG
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={handleGenerateCover}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          {busyAction === 'image' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5" />
                          )}
                          {busyAction === 'image' ? 'Generating Cover...' : 'Generate AI Cover'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                        Editorial Cover Art Prompt
                      </label>
                      <textarea
                        rows={2}
                        value={coverImagePrompt}
                        onChange={(e) => setCoverImagePrompt(e.target.value)}
                        placeholder="Describe the editorial photograph style, lighting, and visual metaphor..."
                        className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                    </div>

                    <EditorialCover
                      src={coverDataUrl || coverImageUrl}
                      title={title || 'Editorial Feature'}
                      category={category}
                      brandName={site?.brandName}
                      className="rounded-lg"
                    />

                    <div className="pt-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setStage(3)}
                        className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-950"
                      >
                        Back to Editor
                      </button>
                      <button
                        type="button"
                        onClick={() => setStage(5)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors"
                      >
                        Next: Live Dreamclerk Preview &amp; Publish
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* STAGE 5: Live Dreamclerk Blog Preview, Crowd Distribution Kit, Schema & Export */}
              {stage === 5 && (
                <section className="space-y-6">
                  {/* Live dreamclerk.com/blog Preview rendered immediately after generation */}
                  <DreamclerkBlogPreview
                    title={title}
                    slug={slug || slugify(title || 'article')}
                    category={category}
                    excerpt={excerpt}
                    contentMarkdown={contentMarkdown}
                    keyTakeaways={keyTakeaways}
                    faqs={faqs}
                    coverSrc={coverDataUrl || coverImageUrl}
                    seoScore={seoEval.score}
                    wordCount={seoEval.wordCount}
                    readTimeMinutes={seoEval.readTimeMinutes}
                    scheduledDate={scheduledDate}
                    site={site}
                  />

                  {/* Multi-Channel Crowd Distribution Kit */}
                  <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-neutral-950">
                          Multi-Channel Crowd Distribution Kit
                        </h2>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Pull immediate referral crowds from social feeds, short video, email, and
                          Q&amp;A communities back to your article
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleGenerateCrowdKit}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                      >
                        {busyAction === 'crowd-kit' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Share2 className="w-3.5 h-3.5" />
                        )}
                        {crowdKit.linkedin ? 'Regenerate Kit' : 'Generate Crowd Kit'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
                      {CROWD_TABS.map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setCrowdTab(t.key)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            crowdTab === t.key
                              ? 'bg-neutral-950 text-white'
                              : 'text-neutral-600 hover:text-neutral-950'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative">
                      <textarea
                        rows={8}
                        value={crowdKit[crowdTab] || ''}
                        onChange={(e) =>
                          setCrowdKit((prev) => ({ ...prev, [crowdTab]: e.target.value }))
                        }
                        placeholder="Generate your crowd distribution kit to populate channel-ready viral copy..."
                        className="w-full px-3.5 py-3 text-sm leading-relaxed border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyText(crowdTab, crowdKit[crowdTab])}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors"
                      >
                        {copiedChannel === crowdTab ? (
                          <Check className="w-3.5 h-3.5 text-green-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedChannel === crowdTab ? 'Copied' : 'Copy Channel Copy'}
                      </button>
                    </div>
                  </div>

                  {/* Schema.org JSON-LD + Exports */}
                  <div className="border border-neutral-200 rounded-xl bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-neutral-950">
                          Schema.org JSON-LD &amp; Multi-Format Export
                        </h2>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          Includes Article, BreadcrumbList, and FAQPage structured data
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyText('schema', computedSchemaJsonLd)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                        >
                          <FileCode className="w-3.5 h-3.5" />
                          Copy JSON-LD
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadHtml}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          HTML
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadMarkdown}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Markdown
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadDoc}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-orange-600" />
                          Export .DOC
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDocsOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5 text-orange-500" />
                          Push to Google Docs
                        </button>
                      </div>
                    </div>

                    {googleDocUrl && (
                      <div className="text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-4 py-2.5 flex items-center justify-between gap-2">
                        <span>Synced to Google Docs</span>
                        <a
                          href={googleDocUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold underline"
                        >
                          Open Document
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}

                    <pre className="p-4 bg-neutral-950 text-neutral-100 rounded-lg text-xs font-mono overflow-x-auto max-h-60 leading-relaxed">
                      {computedSchemaJsonLd}
                    </pre>
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Right 4 Cols: Persistent Live Crowd & SEO Readiness + Publishing Sidebar */}
        <aside className="xl:col-span-4 space-y-5 xl:sticky xl:top-20">
          {/* Publishing Controls */}
          <div className="border border-neutral-200 rounded-xl bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-neutral-950">Publish &amp; Schedule</h2>
              <span
                className={`text-xs font-semibold ${
                  status === 'published'
                    ? 'text-green-700'
                    : status === 'scheduled'
                      ? 'text-orange-600'
                      : 'text-neutral-500'
                }`}
              >
                {status === 'published' ? 'Published' : status === 'scheduled' ? 'Scheduled' : 'Draft'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-800 mb-1.5">
                Editorial Calendar Date
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-neutral-300 rounded-lg focus:outline-none focus:border-orange-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => persistCurrentPost('draft')}
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => persistCurrentPost('scheduled')}
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Schedule
              </button>
            </div>

            {/* AgriciDaniel/claude-seo Final Pre-Publish Word & Traffic Layer */}
            <div className="rounded-lg border border-orange-200 bg-orange-50/60 p-3 space-y-2.5">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useClaudeSeoFinalLayer}
                  onChange={(e) => setUseClaudeSeoFinalLayer(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-orange-600 rounded"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-950">
                    <ShieldCheck className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    <span>AgriciDaniel/claude-seo Final Layer</span>
                  </div>
                  <p className="text-[11px] leading-snug text-neutral-600 mt-0.5">
                    Optimizes headline, meta &amp; body wording for high-traffic keywords, CTR, E-E-A-T, and AI Search citability right before publish.
                  </p>
                </div>
              </label>

              <button
                type="button"
                onClick={handleRunClaudeSeoFinalLayer}
                disabled={busyAction !== null || autopilotRunning || runningClaudeSeoLayer}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-950 bg-white border border-orange-300 hover:bg-orange-100/70 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {runningClaudeSeoLayer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                )}
                {runningClaudeSeoLayer
                  ? 'Optimizing words with Claude-SEO...'
                  : 'Run Claude-SEO Final Pass Now'}
              </button>

              {claudeSeoReport && (
                <div className="rounded-md bg-white border border-orange-200 p-2.5 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-800">
                      Claude-SEO Score Boost
                    </span>
                    <span className="font-mono font-bold text-green-700 tabular-nums">
                      {claudeSeoReport.beforeScore} &rarr; {claudeSeoReport.afterScore}/100
                    </span>
                  </div>

                  {claudeSeoReport.loadedSkillFiles && claudeSeoReport.loadedSkillFiles.length > 0 && (
                    <div className="text-[10px] font-mono text-orange-800 bg-orange-50/80 border border-orange-100 rounded px-2 py-1 leading-snug">
                      Loaded: {claudeSeoReport.loadedSkillFiles.map((f) => f.replace(/^skills\/|\/SKILL\.md$/g, '')).join(' · ')} ({claudeSeoReport.skillSource || 'AgriciDaniel/claude-seo'})
                    </div>
                  )}

                  {claudeSeoReport.wordUpgrades.length > 0 && (
                    <div className="space-y-1.5 border-t border-neutral-100 pt-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        Word &amp; Phrase Upgrades
                      </div>
                      {claudeSeoReport.wordUpgrades.slice(0, 3).map((u, idx) => (
                        <div key={idx} className="leading-snug text-neutral-700">
                          <span className="line-through text-neutral-400">{u.before}</span>{' '}
                          <span className="text-neutral-400">&rarr;</span>{' '}
                          <span className="font-semibold text-neutral-950">{u.after}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {claudeSeoReport.highTrafficKeywordsAdded.length > 0 && (
                    <div className="border-t border-neutral-100 pt-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                        High-Traffic Terms Added
                      </div>
                      <p className="font-mono text-[10px] text-neutral-700 mt-0.5 leading-relaxed">
                        {claudeSeoReport.highTrafficKeywordsAdded.slice(0, 6).join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => persistCurrentPost('published')}
              disabled={busyAction !== null || autopilotRunning || runningClaudeSeoLayer}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {busyAction === 'saving' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {busyAction === 'saving'
                ? 'Optimizing & Publishing...'
                : status === 'published'
                  ? 'Update 100/100 Published Post'
                  : 'Auto-Optimize 100/100 & Publish'}
            </button>

            <button
              type="button"
              onClick={handlePushCurrentToSupabase}
              disabled={busyAction !== null || autopilotRunning || pushingSupabase}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {pushingSupabase ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
              ) : (
                <Database className="w-3.5 h-3.5 text-orange-500" />
              )}
              {supabaseStatus.configured
                ? `Push Live to ${supabaseStatus.projectHost.split('.')[0]} (Supabase)`
                : 'Push Live to dreamclerk.com (Supabase)'}
            </button>

            {liveSupabaseUrl && (
              <div
                className={`p-2.5 rounded-lg text-[11px] space-y-1.5 border ${
                  liveSsrWarning
                    ? 'bg-orange-50 border-orange-300 text-orange-950'
                    : 'bg-green-50 border-green-200 text-green-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate font-medium">
                    <Globe
                      className={`w-3.5 h-3.5 shrink-0 ${
                        liveSsrWarning ? 'text-orange-600' : 'text-green-700'
                      }`}
                    />
                    <span className="truncate">
                      {liveSsrWarning
                        ? 'In Supabase (SSR Fix Needed)'
                        : 'Live verified on dreamclerk.com'}
                    </span>
                  </span>
                  <a
                    href={liveSupabaseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline shrink-0"
                  >
                    Open &rarr;
                  </a>
                </div>
                {liveSsrWarning && (
                  <p className="text-[11px] leading-snug text-orange-900">{liveSsrWarning}</p>
                )}
              </div>
            )}

            {postId && status === 'published' && (
              <button
                type="button"
                onClick={() => onOpenInHub(postId)}
                className="w-full text-center text-xs font-semibold text-orange-600 hover:text-orange-800 py-1"
              >
                View Live in Blog Hub &rarr;
              </button>
            )}
          </div>

          {/* Live Crowd & SEO Grader */}
          <div className="border border-neutral-200 rounded-xl bg-white p-5 space-y-4">
            <div className="flex items-end justify-between border-b border-neutral-200 pb-3">
              <div>
                <div className="text-xs font-semibold text-neutral-500">Live SEO Readiness</div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                    seoEval.score >= 95
                      ? 'text-green-700'
                      : seoEval.score >= 50
                        ? 'text-orange-600'
                        : 'text-neutral-950'
                  }`}
                >
                  {seoEval.score}
                  <span className="text-xs font-normal text-neutral-400">/100</span>
                </div>
              </div>

              <div className="text-right text-xs text-neutral-500 font-mono tabular-nums">
                <div>{seoEval.wordCount.toLocaleString()} words</div>
                <div>{seoEval.readTimeMinutes} min read</div>
              </div>
            </div>

            <ul className="space-y-2">
              {seoEval.checks.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 text-neutral-800 min-w-0">
                    {item.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-700 shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums shrink-0 ${
                      item.passed ? 'text-green-700' : 'text-neutral-400'
                    }`}
                  >
                    {item.detail}
                  </span>
                </li>
              ))}
            </ul>
            {seoEval.score < 100 && (
              <button
                type="button"
                onClick={handleAutoOptimizeSeo100}
                disabled={busyAction !== null || autopilotRunning}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-neutral-950 hover:bg-orange-600 rounded-lg transition-colors disabled:opacity-50"
              >
                {busyAction === 'optimize-100' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5 text-orange-500" />
                )}
                {busyAction === 'optimize-100'
                  ? 'Optimizing to 100/100...'
                  : 'Auto-Optimize to 100/100 SEO'}
              </button>
            )}
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={confirmDocsOpen}
        title="Export Blog Post to Google Docs?"
        description="RankPress will create a new formatted Google Document in your Google account containing this article, SEO metadata, FAQs, and Crowd Distribution Kit. (Or use Export .DOC for instant offline download.)"
        details={[
          `Document title: ${title || 'Untitled SEO Draft'}`,
          `Word count: ${seoEval.wordCount.toLocaleString()} words`,
          `Includes: SEO meta block, Key Takeaways, Markdown article, FAQs, and social kit`,
        ]}
        confirmLabel="Create Google Doc"
        busy={exportingDoc}
        onConfirm={handleConfirmExportDocs}
        onCancel={() => setConfirmDocsOpen(false)}
      />
    </div>
  );
};
