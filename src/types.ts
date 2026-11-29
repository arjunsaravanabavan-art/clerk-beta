export type WorkspaceView =
  | 'overview'
  | 'clerk'
  | 'claude-seo'
  | 'gsc'
  | 'news'
  | 'traffic'
  | 'studio'
  | 'hub'
  | 'linkedin'
  | 'audit'
  | 'indexing'
  | 'index-status'
  | 'automation'
  | 'logs'
  | 'notify';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SiteProfile {
  id: string;
  ownerId: string;
  domain: string;
  brandName: string;
  niche: string;
  targetAudience: string;
  tone: string;
  ctaHeadline: string;
  ctaUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HeadlineVariant {
  headline: string;
  angle: string;
  metaTitle: string;
  metaDescription: string;
  ctrRationale: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface InternalLinkSuggestion {
  anchor: string;
  targetPath: string;
  reason: string;
}

export interface CrowdDistributionKit {
  linkedin: string;
  twitterThread: string;
  shortVideoScript: string;
  newsletterBlurb: string;
  communityAnswer: string;
  discoverTips: string;
}

export type PostStatus = 'draft' | 'scheduled' | 'published';

export interface BlogPost {
  id: string;
  ownerId: string;
  siteId: string;
  title: string;
  slug: string;
  category: string;
  status: PostStatus;
  scheduledDate: string;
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
  coverImagePrompt: string;
  coverImageUrl: string;
  crowdKit: CrowdDistributionKit;
  headlineVariants: HeadlineVariant[];
  googleDocUrl: string;
  seoScore: number;
  wordCount: number;
  readTimeMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KeywordOpportunity {
  term: string;
  intent: string;
  difficulty: string;
  crowdHook: string;
}

export interface TrafficCluster {
  id: string;
  ownerId: string;
  siteId: string;
  pillarTopic: string;
  trendingAngle: string;
  searchIntent: 'Informational' | 'Commercial' | 'Transactional' | 'Navigational';
  crowdPotential: 'High' | 'Breakout' | 'Steady';
  keywords: KeywordOpportunity[];
  peopleAlsoAsk: string[];
  competitorGaps: string[];
  groundingSources: GroundingSource[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditScores {
  overall: number;
  technical: number;
  onPage: number;
  content: number;
  indexing: number;
}

export interface AuditIssue {
  category: string;
  severity: 'Critical' | 'Warning' | 'Passed';
  title: string;
  impact: string;
  fix: string;
}

export interface SeoAudit {
  id: string;
  ownerId: string;
  siteId: string;
  targetUrl: string;
  summary: string;
  scores: AuditScores;
  issues: AuditIssue[];
  recommendedHeadHtml: string;
  recommendedSchemaJsonLd: string;
  groundingSources: GroundingSource[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type IndexingStatus = 'Draft' | 'Ready to Submit' | 'Submitted' | 'Indexed';

export interface IndexingRecord {
  id: string;
  ownerId: string;
  siteId: string;
  url: string;
  title: string;
  canonicalUrl: string;
  schemaTypes: string[];
  status: IndexingStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudioSeedTopic {
  topic: string;
  primaryKeyword: string;
  secondaryKeywords?: string[];
  trendingAngle?: string;
  autoRun?: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

// Google Search Console live analytics types
export interface GscSiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

export interface GscMetricRow {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number; // 0-1 ratio
  position: number;
}

export interface GscDailyPoint {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscSitemapEntry {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  warnings?: string;
  errors?: string;
}

export interface GscUrlInspection {
  inspectionUrl: string;
  verdict: string;
  coverageState: string;
  indexingState: string;
  pageFetchState: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
  robotsTxtState?: string;
}

export interface GscDashboardData {
  siteUrl: string;
  days: number;
  startDate: string;
  endDate: string;
  totals: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  };
  daily: GscDailyPoint[];
  keywords: GscMetricRow[];
  pages: GscMetricRow[];
  devices: GscMetricRow[];
  countries: GscMetricRow[];
  sitemaps: GscSitemapEntry[];
  fetchedAt: number;
}
