import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BlogPost,
  CrowdDistributionKit,
  IndexingRecord,
  IndexingStatus,
  PostStatus,
  SeoAudit,
  SiteProfile,
  TrafficCluster,
} from '../types';
import { createSafeDocId, db, handleFirestoreError, OperationType } from './firebase';
import { normalizeDomain, slugify } from './seoUtils';

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampStringList(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => clampString(item, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function emptyCrowdKit(): CrowdDistributionKit {
  return {
    linkedin: '',
    twitterThread: '',
    shortVideoScript: '',
    newsletterBlurb: '',
    communityAnswer: '',
    discoverTips: '',
  };
}

function sanitizeCrowdKit(raw: Partial<CrowdDistributionKit> | undefined): CrowdDistributionKit {
  return {
    linkedin: clampString(raw?.linkedin, 4000),
    twitterThread: clampString(raw?.twitterThread, 4000),
    shortVideoScript: clampString(raw?.shortVideoScript, 4000),
    newsletterBlurb: clampString(raw?.newsletterBlurb, 4000),
    communityAnswer: clampString(raw?.communityAnswer, 4000),
    discoverTips: clampString(raw?.discoverTips, 2000),
  };
}

// Subscriptions (strictly scoped with ownerId == uid matching firestore.rules)
export function subscribeUserSites(
  uid: string,
  onData: (sites: SiteProfile[]) => void
) {
  const path = 'sites';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SiteProfile, 'id'>) }));
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeUserPosts(
  uid: string,
  onData: (posts: BlogPost[]) => void
) {
  const path = 'posts';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BlogPost, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tb - ta;
        });
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeUserClusters(
  uid: string,
  onData: (clusters: TrafficCluster[]) => void
) {
  const path = 'clusters';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TrafficCluster, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tb - ta;
        });
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeUserAudits(
  uid: string,
  onData: (audits: SeoAudit[]) => void
) {
  const path = 'audits';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SeoAudit, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tb - ta;
        });
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeUserIndexing(
  uid: string,
  onData: (items: IndexingRecord[]) => void
) {
  const path = 'indexingItems';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<IndexingRecord, 'id'>) }))
        .sort((a, b) => {
          const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tb - ta;
        });
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// Mutations with strict blueprint payload clamping
export async function saveSiteProfile(
  uid: string,
  input: Omit<SiteProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const siteId = existingId || createSafeDocId('site');
  const path = `sites/${siteId}`;
  const cleanDomain = clampString(normalizeDomain(input.domain), 255, 'https://www.dreamclerk.com');
  const cleanBrand = clampString(input.brandName, 120, 'Dreamclerk');
  const cleanNiche = clampString(input.niche, 160, 'Online Internship Simulation & Proof-of-Work Career Platform (India)');

  try {
    if (existingId) {
      await updateDoc(doc(db, 'sites', siteId), {
        domain: cleanDomain,
        brandName: cleanBrand,
        niche: cleanNiche,
        targetAudience: clampString(input.targetAudience, 300),
        tone: clampString(input.tone, 80, 'Authoritative & Engaging'),
        ctaHeadline: clampString(input.ctaHeadline, 160),
        ctaUrl: clampString(input.ctaUrl, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'sites', siteId), {
        ownerId: uid,
        domain: cleanDomain,
        brandName: cleanBrand,
        niche: cleanNiche,
        targetAudience: clampString(input.targetAudience, 300),
        tone: clampString(input.tone, 80, 'Authoritative & Engaging'),
        ctaHeadline: clampString(input.ctaHeadline, 160),
        ctaUrl: clampString(input.ctaUrl, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return siteId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveBlogPost(
  uid: string,
  siteId: string,
  input: Omit<BlogPost, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const postId = existingId || createSafeDocId('post');
  const path = `posts/${postId}`;

  const safeTitle = clampString(input.title, 200, 'Untitled SEO Article');
  const safeSlug = slugify(input.slug || safeTitle).slice(0, 180);
  const allowedStatus: PostStatus[] = ['draft', 'scheduled', 'published'];
  const safeStatus: PostStatus = allowedStatus.includes(input.status) ? input.status : 'draft';

  const baseFields = {
    title: safeTitle,
    slug: safeSlug,
    category: clampString(input.category, 80, 'Editorial'),
    status: safeStatus,
    scheduledDate: clampString(input.scheduledDate, 32),
    primaryKeyword: clampString(input.primaryKeyword, 120),
    secondaryKeywords: clampStringList(input.secondaryKeywords, 15, 100),
    metaTitle: clampString(input.metaTitle || safeTitle, 120),
    metaDescription: clampString(input.metaDescription, 320),
    excerpt: clampString(input.excerpt, 500),
    keyTakeaways: clampStringList(input.keyTakeaways, 10, 300),
    contentMarkdown: clampString(input.contentMarkdown, 80000),
    faqs: (Array.isArray(input.faqs) ? input.faqs : [])
      .slice(0, 15)
      .map((f) => ({
        question: clampString(f.question, 300),
        answer: clampString(f.answer, 1200),
      }))
      .filter((f) => f.question),
    internalLinks: (Array.isArray(input.internalLinks) ? input.internalLinks : [])
      .slice(0, 20)
      .map((l) => ({
        anchor: clampString(l.anchor, 160),
        targetPath: clampString(l.targetPath, 240),
        reason: clampString(l.reason, 300),
      }))
      .filter((l) => l.anchor),
    schemaJsonLd: clampString(input.schemaJsonLd, 25000),
    coverImagePrompt: clampString(input.coverImagePrompt, 800),
    coverImageUrl: clampString(input.coverImageUrl, 1200),
    crowdKit: sanitizeCrowdKit(input.crowdKit),
    headlineVariants: (Array.isArray(input.headlineVariants) ? input.headlineVariants : [])
      .slice(0, 8)
      .map((v) => ({
        headline: clampString(v.headline, 200),
        angle: clampString(v.angle, 80),
        metaTitle: clampString(v.metaTitle, 120),
        metaDescription: clampString(v.metaDescription, 320),
        ctrRationale: clampString(v.ctrRationale, 400),
      }))
      .filter((v) => v.headline),
    seoScore: clampNumber(input.seoScore, 0, 100, 0),
    wordCount: clampNumber(input.wordCount, 0, 50000, 0),
    readTimeMinutes: clampNumber(input.readTimeMinutes, 0, 120, 1),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'posts', postId), baseFields);
    } else {
      await setDoc(doc(db, 'posts', postId), {
        ownerId: uid,
        siteId,
        googleDocUrl: clampString(input.googleDocUrl, 400),
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }
    return postId;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updatePostScheduleStatus(
  postId: string,
  status: PostStatus,
  scheduledDate: string
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      status,
      scheduledDate: clampString(scheduledDate, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function attachPostGoogleDocUrl(postId: string, googleDocUrl: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      googleDocUrl: clampString(googleDocUrl, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBlogPost(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveTrafficCluster(
  uid: string,
  siteId: string,
  input: Omit<TrafficCluster, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const clusterId = createSafeDocId('cluster');
  const path = `clusters/${clusterId}`;
  const validIntents = ['Informational', 'Commercial', 'Transactional', 'Navigational'] as const;
  const validPotentials = ['High', 'Breakout', 'Steady'] as const;

  try {
    await setDoc(doc(db, 'clusters', clusterId), {
      ownerId: uid,
      siteId,
      pillarTopic: clampString(input.pillarTopic, 200, 'Traffic Topic Cluster'),
      trendingAngle: clampString(input.trendingAngle, 300),
      searchIntent: validIntents.includes(input.searchIntent) ? input.searchIntent : 'Informational',
      crowdPotential: validPotentials.includes(input.crowdPotential)
        ? input.crowdPotential
        : 'High',
      keywords: (Array.isArray(input.keywords) ? input.keywords : [])
        .slice(0, 20)
        .map((k) => ({
          term: clampString(k.term, 140),
          intent: clampString(k.intent, 60),
          difficulty: clampString(k.difficulty, 40),
          crowdHook: clampString(k.crowdHook, 260),
        }))
        .filter((k) => k.term),
      peopleAlsoAsk: clampStringList(input.peopleAlsoAsk, 15, 240),
      competitorGaps: clampStringList(input.competitorGaps, 15, 280),
      groundingSources: (Array.isArray(input.groundingSources) ? input.groundingSources : [])
        .slice(0, 20)
        .map((s) => ({
          title: clampString(s.title, 200),
          uri: clampString(s.uri, 500),
        }))
        .filter((s) => s.uri),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return clusterId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteTrafficCluster(clusterId: string): Promise<void> {
  const path = `clusters/${clusterId}`;
  try {
    await deleteDoc(doc(db, 'clusters', clusterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveSeoAudit(
  uid: string,
  siteId: string,
  input: Omit<SeoAudit, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const auditId = createSafeDocId('audit');
  const path = `audits/${auditId}`;
  const validSeverities = ['Critical', 'Warning', 'Passed'] as const;

  try {
    await setDoc(doc(db, 'audits', auditId), {
      ownerId: uid,
      siteId,
      targetUrl: clampString(input.targetUrl, 500, 'https://www.dreamclerk.com'),
      summary: clampString(input.summary, 2000),
      scores: {
        overall: clampNumber(input.scores?.overall, 0, 100, 70),
        technical: clampNumber(input.scores?.technical, 0, 100, 70),
        onPage: clampNumber(input.scores?.onPage, 0, 100, 70),
        content: clampNumber(input.scores?.content, 0, 100, 70),
        indexing: clampNumber(input.scores?.indexing, 0, 100, 70),
      },
      issues: (Array.isArray(input.issues) ? input.issues : [])
        .slice(0, 40)
        .map((issue) => ({
          category: clampString(issue.category, 80, 'Technical'),
          severity: validSeverities.includes(issue.severity) ? issue.severity : 'Warning',
          title: clampString(issue.title, 200),
          impact: clampString(issue.impact, 400),
          fix: clampString(issue.fix, 600),
        }))
        .filter((i) => i.title),
      recommendedHeadHtml: clampString(input.recommendedHeadHtml, 12000),
      recommendedSchemaJsonLd: clampString(input.recommendedSchemaJsonLd, 15000),
      groundingSources: (Array.isArray(input.groundingSources) ? input.groundingSources : [])
        .slice(0, 20)
        .map((s) => ({
          title: clampString(s.title, 200),
          uri: clampString(s.uri, 500),
        }))
        .filter((s) => s.uri),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return auditId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveIndexingRecord(
  uid: string,
  siteId: string,
  input: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const itemId = createSafeDocId('idx');
  const path = `indexingItems/${itemId}`;
  const validStatuses: IndexingStatus[] = ['Draft', 'Ready to Submit', 'Submitted', 'Indexed'];

  try {
    await setDoc(doc(db, 'indexingItems', itemId), {
      ownerId: uid,
      siteId,
      url: clampString(input.url, 500, 'https://www.dreamclerk.com'),
      title: clampString(input.title, 200),
      canonicalUrl: clampString(input.canonicalUrl || input.url, 500),
      schemaTypes: clampStringList(input.schemaTypes, 10, 60),
      status: validStatuses.includes(input.status) ? input.status : 'Ready to Submit',
      notes: clampString(input.notes, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateIndexingStatus(
  itemId: string,
  status: IndexingStatus,
  notes: string
): Promise<void> {
  const path = `indexingItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'indexingItems', itemId), {
      status,
      notes: clampString(notes, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteIndexingRecord(itemId: string): Promise<void> {
  const path = `indexingItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'indexingItems', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
