/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BookOpen,
  Bot,
  CalendarClock,
  Cloud,
  CloudOff,
  FileCheck2,
  GitBranch,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Newspaper,
  Repeat,
  ScrollText,
  Share2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  BlogPost,
  GscDashboardData,
  GscSiteEntry,
  GscUrlInspection,
  IndexingRecord,
  IndexingStatus,
  PostStatus,
  SeoAudit,
  SiteProfile,
  StudioSeedTopic,
  ToastMessage,
  TrafficCluster,
  WorkspaceView,
} from './types';
import { ClerkAssistant } from './components/ClerkAssistant';
import { ClerkWorkspaceView } from './components/ClerkWorkspaceView';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  createSafeDocId,
  getWorkspaceAccessToken,
  signInBasicFirebase,
  signOutWorkspace,
  subscribeToAuth,
  testFirestoreConnection,
} from './lib/firebase';
import {
  attachPostGoogleDocUrl,
  deleteBlogPost,
  deleteIndexingRecord,
  saveBlogPost,
  saveIndexingRecord,
  saveSiteProfile,
  subscribeUserAudits,
  subscribeUserClusters,
  subscribeUserIndexing,
  subscribeUserPosts,
  subscribeUserSites,
  updateIndexingStatus,
  updatePostScheduleStatus,
} from './lib/firestoreStore';
import {
  loadLocalAdminWorkspace,
  LocalAdminWorkspace,
  saveLocalAdminWorkspace,
} from './lib/localAdminStore';
import { exportBlogPostToGoogleDocs } from './lib/workspace';
import {
  extractBrandFromGscSite,
  extractDomainFromGscSite,
  fetchSearchConsoleDashboard,
  inspectUrlInSearchConsole,
  listSearchConsoleSites,
  parseImportedGscCsvFiles,
  selectBestGscProperty,
} from './lib/searchConsole';
import { getAllPostMediaMap, StoredPostMedia } from './lib/mediaStore';
import { apiFetch, setApiBearerToken, setApiUnauthorizedHandler } from './lib/apiClient';
import { AuthGate } from './components/AuthGate';
import { DailyTrafficEngineView } from './components/DailyTrafficEngineView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { BlogHubView } from './components/BlogHubView';
import { IndexingCalendarView } from './components/IndexingCalendarView';
import { IndexedStatusView } from './components/IndexedStatusView';
import { LandingRepoOptimizerView } from './components/LandingRepoOptimizerView';
import { NotifyMeView } from './components/NotifyMeView';
import { SeoSkillsAuditView } from './components/SeoSkillsAuditView';
import { AutomationFaqHubView } from './components/AutomationFaqHubView';
import { JobNewsPlanView } from './components/JobNewsPlanView';
import { LogsView } from './components/LogsView';
import { LinkedInGrowthView } from './components/LinkedInGrowthView';
import { DreamclerkLogo } from './components/DreamclerkLogo';

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', breadcrumb: 'Overview', icon: LayoutDashboard },
  {
    id: 'clerk',
    label: 'Clerk Agent',
    breadcrumb: 'Clerk SEO Director & Automation Control',
    icon: Bot,
  },
  {
    id: 'studio',
    label: 'Daily Traffic Engine',
    breadcrumb: '10-Post Daily Traffic Engine',
    icon: Zap,
  },
  { id: 'hub', label: 'Blog Hub', breadcrumb: 'Dreamclerk Blog Hub', icon: BookOpen },
  {
    id: 'linkedin',
    label: 'LinkedIn Growth',
    breadcrumb: 'LinkedIn Auto-Poster & Blog Traffic Studio',
    icon: Share2,
  },
  {
    id: 'automation',
    label: 'Automation & FAQ',
    breadcrumb: 'Automation OS, Reddit FAQ & Internal Links',
    icon: Repeat,
  },
  {
    id: 'news',
    label: 'Job News & Plan',
    breadcrumb: 'India Hiring News & Dreamclerk Job Plan',
    icon: Newspaper,
  },
  {
    id: 'indexing',
    label: 'Indexing & Sitemap',
    breadcrumb: 'Google Indexing & Sitemap',
    icon: CalendarClock,
  },
  {
    id: 'index-status',
    label: 'Indexed & Not Indexed',
    breadcrumb: 'Indexed vs Not Indexed Pages & Blog Visibility',
    icon: FileCheck2,
  },
  {
    id: 'claude-seo',
    label: 'SEO Skills & Audit',
    breadcrumb: 'Illyism SEO-Skills & Claude-SEO Audit',
    icon: Sparkles,
  },
  { id: 'notify', label: 'Notify Me', breadcrumb: 'Notify Me Signups', icon: Users },
  {
    id: 'logs',
    label: 'Activity Logs',
    breadcrumb: '24/7 Activity Logs & Clerk Autopilot',
    icon: ScrollText,
  },
  {
    id: 'audit',
    label: 'Landing & GSC',
    breadcrumb: 'Landing Repo, SSR Fix & GSC',
    icon: GitBranch,
  },
];

function createDefaultAdminSite(): SiteProfile {
  return {
    id: 'site_dreamclerk_primary',
    ownerId: 'local_admin',
    domain: 'https://www.dreamclerk.com',
    brandName: 'Dreamclerk',
    niche: 'Online Internship Simulation & Proof-of-Work Career Platform (India)',
    targetAudience:
      'College students, engineering freshers, tech recruiters, and hiring managers across India',
    tone: 'Practical, direct, proof-of-work focused, anti-fluff, recruiter-credible',
    ctaHeadline:
      "Explore Dreamclerk's 8-week online internship tracks and build verifiable proof of work",
    ctaUrl: 'https://www.dreamclerk.com/internship-tracks',
  };
}

const DREAMCLERK_DEFAULT_SITE: SiteProfile = createDefaultAdminSite();

function isPlaceholderDomain(domain?: string): boolean {
  const d = (domain || '').trim().toLowerCase();
  return !d || d.includes('yourwebsite.com') || d.includes('example.com');
}

function hydrateInitialLocalWorkspace(): LocalAdminWorkspace {
  const loaded = loadLocalAdminWorkspace();
  if (loaded.sites.length === 0) {
    const seeded: LocalAdminWorkspace = {
      ...loaded,
      sites: [createDefaultAdminSite()],
    };
    saveLocalAdminWorkspace(seeded);
    return seeded;
  }

  // Auto-upgrade any legacy placeholder domain directly to Dreamclerk
  const needsMigration = loaded.sites.some((s) => isPlaceholderDomain(s.domain));
  if (needsMigration) {
    const migrated: LocalAdminWorkspace = {
      ...loaded,
      sites: loaded.sites.map((s) =>
        isPlaceholderDomain(s.domain)
          ? {
              ...createDefaultAdminSite(),
              id: s.id || 'site_dreamclerk_primary',
              ownerId: s.ownerId || 'local_admin',
            }
          : s
      ),
    };
    saveLocalAdminWorkspace(migrated);
    return migrated;
  }

  return loaded;
}

function RankPressAdminDashboard() {
  // Single-owner authentication state (Bearer token kept strictly in memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string>('');

  const [user, setUser] = useState<User | null>(null);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Local Admin Workspace (secondary draft cache)
  const [localWorkspace, setLocalWorkspace] = useState<LocalAdminWorkspace>(() =>
    hydrateInitialLocalWorkspace()
  );

  // Optional Firebase Cloud Sync state (active when signed in)
  const [cloudSites, setCloudSites] = useState<SiteProfile[]>([]);
  const [cloudSitesLoaded, setCloudSitesLoaded] = useState(false);
  const autoSeededUidRef = useRef<string | null>(null);
  const [cloudPosts, setCloudPosts] = useState<BlogPost[]>([]);
  const [cloudClusters, setCloudClusters] = useState<TrafficCluster[]>([]);
  const [cloudAudits, setCloudAudits] = useState<SeoAudit[]>([]);
  const [cloudIndexingItems, setCloudIndexingItems] = useState<IndexingRecord[]>([]);

  const [mediaMap, setMediaMap] = useState<Record<string, StoredPostMedia>>({});

  // Cross-view selection state
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [seedTopic, setSeedTopic] = useState<StudioSeedTopic | null>(null);
  const [hubPostId, setHubPostId] = useState<string | null>(null);

  // Live Google Search Console state (always-on service account OR persisted OAuth session)
  const GSC_CACHE_KEY = 'dreamclerk_gsc_cache_v1';
  const readInitialGscCache = () => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(GSC_CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as {
        selectedGscSite?: string;
        gscSites?: GscSiteEntry[];
        gscData?: GscDashboardData | null;
      };
    } catch {
      return null;
    }
  };
  const initialGscCache = readInitialGscCache();
  const hasSavedGscToken = Boolean(getWorkspaceAccessToken());

  const [gscConnected, setGscConnected] = useState(hasSavedGscToken);
  const [gscAlwaysOn, setGscAlwaysOn] = useState(false);
  const [gscConnecting, setGscConnecting] = useState(false);
  const [gscSites, setGscSites] = useState<GscSiteEntry[]>(initialGscCache?.gscSites || []);
  const [selectedGscSite, setSelectedGscSite] = useState(
    initialGscCache?.selectedGscSite || 'sc-domain:dreamclerk.com'
  );
  const [gscDays, setGscDays] = useState<number>(28);
  const [gscData, setGscData] = useState<GscDashboardData | null>(initialGscCache?.gscData || null);
  const [gscLoading, setGscLoading] = useState(false);
  const [gscError, setGscError] = useState<string | null>(null);

  const persistGscCache = useCallback(
    (nextSite: string, nextSites: GscSiteEntry[], nextData: GscDashboardData | null) => {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(
          GSC_CACHE_KEY,
          JSON.stringify({
            selectedGscSite: nextSite,
            gscSites: nextSites,
            gscData: nextData,
            savedAt: Date.now(),
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  // Non-blocking toast queue
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const navigateView = useCallback((view: WorkspaceView) => {
    if (view === 'traffic') {
      setActiveView('studio');
      return;
    }
    if (view === 'gsc') {
      setActiveView('audit');
      return;
    }
    setActiveView(view);
  }, []);

  const handleAuthenticated = useCallback((token: string, email: string) => {
    setApiBearerToken(token);
    setAuthToken(token);
    setAuthEmail(email);
  }, []);

  const handleOwnerSignOut = useCallback(async () => {
    const token = authToken;
    setApiBearerToken(null);
    setAuthToken(null);
    setAuthEmail('');
    setGscAlwaysOn(false);
    if (token) {
      globalThis.fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, [authToken]);

  useEffect(() => {
    setApiUnauthorizedHandler(() => {
      setAuthToken(null);
      setAuthEmail('');
    });
    return () => {
      setApiUnauthorizedHandler(null);
    };
  }, []);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', title: string, detail?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5200);
    },
    []
  );

  const updateLocalWorkspace = useCallback(
    (updater: (prev: LocalAdminWorkspace) => LocalAdminWorkspace) => {
      setLocalWorkspace((prev) => {
        const next = updater(prev);
        saveLocalAdminWorkspace(next);
        return next;
      });
    },
    []
  );

  useEffect(() => {
    testFirestoreConnection();
    getAllPostMediaMap().then(setMediaMap);

    const unsub = subscribeToAuth((nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  // Attach user-scoped Firestore listeners only when optional Cloud Sync is connected
  useEffect(() => {
    if (!user) {
      setCloudSites([]);
      setCloudSitesLoaded(false);
      autoSeededUidRef.current = null;
      setCloudPosts([]);
      setCloudClusters([]);
      setCloudAudits([]);
      setCloudIndexingItems([]);
      return;
    }

    setCloudSitesLoaded(false);
    const unsubs = [
      subscribeUserSites(user.uid, (nextSites) => {
        setCloudSites(nextSites);
        setCloudSitesLoaded(true);
      }),
      subscribeUserPosts(user.uid, setCloudPosts),
      subscribeUserClusters(user.uid, setCloudClusters),
      subscribeUserAudits(user.uid, setCloudAudits),
      subscribeUserIndexing(user.uid, setCloudIndexingItems),
    ];

    return () => {
      for (const fn of unsubs) fn();
    };
  }, [user]);

  // Auto-seed or upgrade Dreamclerk profile in Firestore so Cloud Sync never has an empty or placeholder site
  useEffect(() => {
    if (!user || !cloudSitesLoaded) return;
    if (autoSeededUidRef.current === user.uid) return;

    if (cloudSites.length === 0) {
      autoSeededUidRef.current = user.uid;
      const seed = localWorkspace.sites[0] && !isPlaceholderDomain(localWorkspace.sites[0].domain)
        ? localWorkspace.sites[0]
        : DREAMCLERK_DEFAULT_SITE;
      saveSiteProfile(user.uid, {
        domain: seed.domain,
        brandName: seed.brandName,
        niche: seed.niche,
        targetAudience: seed.targetAudience,
        tone: seed.tone,
        ctaHeadline: seed.ctaHeadline,
        ctaUrl: seed.ctaUrl,
      }).catch(() => {
        autoSeededUidRef.current = null;
      });
    } else if (isPlaceholderDomain(cloudSites[0].domain)) {
      autoSeededUidRef.current = user.uid;
      saveSiteProfile(
        user.uid,
        {
          domain: DREAMCLERK_DEFAULT_SITE.domain,
          brandName: DREAMCLERK_DEFAULT_SITE.brandName,
          niche: DREAMCLERK_DEFAULT_SITE.niche,
          targetAudience: DREAMCLERK_DEFAULT_SITE.targetAudience,
          tone: DREAMCLERK_DEFAULT_SITE.tone,
          ctaHeadline: DREAMCLERK_DEFAULT_SITE.ctaHeadline,
          ctaUrl: DREAMCLERK_DEFAULT_SITE.ctaUrl,
        },
        cloudSites[0].id
      ).catch(() => {
        autoSeededUidRef.current = null;
      });
    }
  }, [user, cloudSitesLoaded, cloudSites, localWorkspace.sites]);

  const isCloudMode = Boolean(user);
  const sites = isCloudMode && cloudSites.length > 0 ? cloudSites : localWorkspace.sites;
  const posts = isCloudMode ? cloudPosts : localWorkspace.posts;
  const clusters = isCloudMode ? cloudClusters : localWorkspace.clusters;
  const audits = isCloudMode ? cloudAudits : localWorkspace.audits;
  const indexingItems = isCloudMode ? cloudIndexingItems : localWorkspace.indexingItems;
  const activeSite: SiteProfile =
    sites[0] || localWorkspace.sites[0] || DREAMCLERK_DEFAULT_SITE;

  const ensureCloudSiteId = useCallback(async (): Promise<string> => {
    if (!user) return activeSite.id;
    if (cloudSites[0]?.id) return cloudSites[0].id;
    const createdId = await saveSiteProfile(user.uid, {
      domain: activeSite.domain || DREAMCLERK_DEFAULT_SITE.domain,
      brandName: activeSite.brandName || DREAMCLERK_DEFAULT_SITE.brandName,
      niche: activeSite.niche || DREAMCLERK_DEFAULT_SITE.niche,
      targetAudience: activeSite.targetAudience || DREAMCLERK_DEFAULT_SITE.targetAudience,
      tone: activeSite.tone || DREAMCLERK_DEFAULT_SITE.tone,
      ctaHeadline: activeSite.ctaHeadline || DREAMCLERK_DEFAULT_SITE.ctaHeadline,
      ctaUrl: activeSite.ctaUrl || DREAMCLERK_DEFAULT_SITE.ctaUrl,
    });
    return createdId;
  }, [user, cloudSites, activeSite]);

  const handleConnectCloudSync = async () => {
    setSyncingCloud(true);
    try {
      await signInBasicFirebase();
      notify('success', 'Firebase Cloud Sync connected', 'Admin records now sync to Firestore.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify('error', 'Cloud Sync sign-in failed', msg);
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleDisconnectCloudSync = async () => {
    await signOutWorkspace();
    clearWorkspaceAccessToken();
    try {
      window.localStorage.removeItem(GSC_CACHE_KEY);
    } catch {
      // ignore
    }
    setGscConnected(false);
    setGscAlwaysOn(false);
    setGscSites([]);
    setSelectedGscSite('sc-domain:dreamclerk.com');
    setGscData(null);
    setGscError(null);
    notify('info', 'Switched to Local Admin Storage', 'Your local admin workspace remains active.');
  };

  const loadAlwaysOnGsc = useCallback(
    async (days: number): Promise<boolean> => {
      try {
        const res = await apiFetch(`/api/gsc/live?days=${days}`);
        if (!res.ok) return false;
        const payload = await res.json();
        if (payload?.configured && payload?.connected && payload?.data) {
          const isServiceAccount = payload.mode !== 'oauth-session';
          setGscAlwaysOn(isServiceAccount);
          setGscConnected(true);
          const propertyUrl = String(payload.siteUrl || 'sc-domain:dreamclerk.com');
          const sitesList: GscSiteEntry[] =
            Array.isArray(payload.sites) && payload.sites.length > 0
              ? payload.sites
              : [{ siteUrl: propertyUrl, permissionLevel: isServiceAccount ? 'serviceAccount' : 'siteOwner' }];
          setSelectedGscSite(propertyUrl);
          setGscSites(sitesList);
          setGscData(payload.data);
          setGscError(null);
          persistGscCache(propertyUrl, sitesList, payload.data);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [persistGscCache]
  );

  const loadGscAnalytics = useCallback(
    async (siteUrl: string, days: number, tokenOverride?: string, silent = false) => {
      if (gscAlwaysOn) {
        setGscLoading(true);
        try {
          await loadAlwaysOnGsc(days);
        } finally {
          setGscLoading(false);
        }
        return;
      }
      const token = tokenOverride || getWorkspaceAccessToken();
      if (!token) {
        const serverOk = await loadAlwaysOnGsc(days);
        if (serverOk) return;
        setGscConnected(false);
        if (!silent) {
          setGscError('Google session expired after 1 hour. Click "Connect Google" for instant 1-click reconnect.');
        }
        return;
      }
      if (!siteUrl) return;
      setGscLoading(true);
      setGscError(null);
      try {
        const dashboard = await fetchSearchConsoleDashboard(token, siteUrl, days);
        setGscData(dashboard);
        setGscConnected(true);
        persistGscCache(siteUrl, gscSites.length > 0 ? gscSites : [{ siteUrl, permissionLevel: 'siteOwner' }], dashboard);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/401|expired|invalid credentials/i.test(msg)) {
          clearWorkspaceAccessToken();
          setGscConnected(false);
        }
        setGscError(msg);
        if (!silent) {
          notify('error', 'Search Console data load failed', msg);
        }
      } finally {
        setGscLoading(false);
      }
    },
    [gscAlwaysOn, gscSites, loadAlwaysOnGsc, notify, persistGscCache]
  );

  const loadVerifiedGscProperties = useCallback(
    async (accessToken: string, silent = false) => {
      const verifiedSites = await listSearchConsoleSites(accessToken);
      setGscConnected(true);
      setGscSites(verifiedSites);

      if (verifiedSites.length > 0) {
        const matched = await selectBestGscProperty(
          accessToken,
          verifiedSites,
          activeSite?.domain || 'dreamclerk.com'
        );

        setSelectedGscSite(matched.siteUrl);
        await loadGscAnalytics(matched.siteUrl, gscDays, accessToken, silent);
        if (!silent) {
          notify(
            'success',
            'Google Search Console connected',
            `Always-connected on ${matched.siteUrl} (${verifiedSites.length} verified). Stays synced across refreshes.`
          );
        }
      } else {
        setSelectedGscSite('');
        setGscData(null);
        if (!silent) {
          notify(
            'info',
            'Connected Google account',
            'No verified Search Console properties were found on this account.'
          );
        }
      }
    },
    [activeSite?.domain, gscDays, loadGscAnalytics, notify]
  );

  // Auto-restore Always-On Service Account OR saved Google Search Console session immediately on login/reload
  useEffect(() => {
    if (!authToken) return;
    let cancelled = false;
    (async () => {
      const serverActive = await loadAlwaysOnGsc(gscDays);
      if (cancelled || serverActive) return;
      const savedToken = getWorkspaceAccessToken();
      if (savedToken) {
        try {
          await loadVerifiedGscProperties(savedToken, true);
        } catch {
          clearWorkspaceAccessToken();
          if (!cancelled) setGscConnected(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  // Background keep-alive refresh every 10 minutes while GSC is connected
  useEffect(() => {
    if (!authToken || !gscConnected) return;
    const interval = window.setInterval(() => {
      if (gscAlwaysOn) {
        void loadAlwaysOnGsc(gscDays);
      } else if (selectedGscSite && getWorkspaceAccessToken()) {
        void loadGscAnalytics(selectedGscSite, gscDays, undefined, true);
      }
    }, 10 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [authToken, gscConnected, gscAlwaysOn, gscDays, selectedGscSite, loadAlwaysOnGsc, loadGscAnalytics]);

  const handleConnectGsc = useCallback(async () => {
    setGscConnecting(true);
    setGscError(null);
    try {
      const { accessToken } = await connectGoogleWorkspace();
      if (!accessToken) {
        throw new Error('Google did not return an OAuth access token for Search Console.');
      }
      await loadVerifiedGscProperties(accessToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGscError(msg);
      notify('error', 'Search Console connection failed', msg);
    } finally {
      setGscConnecting(false);
    }
  }, [loadVerifiedGscProperties, notify]);

  const handleRetryGscSites = useCallback(async () => {
    setGscConnecting(true);
    setGscError(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        const res = await connectGoogleWorkspace();
        token = res.accessToken;
      }
      if (!token) {
        throw new Error('Google OAuth token not available. Sign in with Google to continue.');
      }
      await loadVerifiedGscProperties(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGscError(msg);
      notify('error', 'Search Console check failed', msg);
    } finally {
      setGscConnecting(false);
    }
  }, [loadVerifiedGscProperties, notify]);

  const handleImportGscCsv = useCallback(
    async (files: FileList) => {
      try {
        const imported = await parseImportedGscCsvFiles(
          files,
          selectedGscSite || activeSite?.domain || 'Imported GSC Property',
          gscData
        );
        setGscData(imported);
        setGscError(null);
        notify(
          'success',
          'Imported Google Search Console CSV',
          `Loaded ${imported.keywords.length} keywords and ${imported.pages.length} pages.`
        );
      } catch (err) {
        notify(
          'error',
          'CSV import failed',
          err instanceof Error ? err.message : String(err)
        );
      }
    },
    [activeSite?.domain, gscData, notify, selectedGscSite]
  );

  const handleSelectGscSite = useCallback(
    (siteUrl: string) => {
      setSelectedGscSite(siteUrl);
      if (siteUrl) {
        loadGscAnalytics(siteUrl, gscDays);
      }
    },
    [gscDays, loadGscAnalytics]
  );

  const handleChangeGscDays = useCallback(
    (days: number) => {
      setGscDays(days);
      if (selectedGscSite) {
        loadGscAnalytics(selectedGscSite, days);
      }
    },
    [selectedGscSite, loadGscAnalytics]
  );

  const handleInspectGscUrl = useCallback(
    async (inspectionUrl: string): Promise<GscUrlInspection> => {
      let token = getWorkspaceAccessToken();
      if (!token) {
        const res = await connectGoogleWorkspace();
        token = res.accessToken;
      }
      if (!token) {
        throw new Error('Reconnect Google Search Console before running URL Inspection.');
      }
      if (!selectedGscSite) {
        throw new Error('Select a verified Google Search Console property first.');
      }
      return inspectUrlInSearchConsole(token, selectedGscSite, inspectionUrl);
    },
    [selectedGscSite]
  );

  const handleSaveSite = async (
    data: Omit<SiteProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (user) {
      const targetCloudId = existingId && cloudSites.some((s) => s.id === existingId)
        ? existingId
        : cloudSites[0]?.id;
      await saveSiteProfile(user.uid, data, targetCloudId);
    } else {
      const targetId = existingId || activeSite.id || createSafeDocId('site');
      const nextSite: SiteProfile = {
        ...data,
        id: targetId,
        ownerId: 'local_admin',
        updatedAt: Date.now(),
      };
      updateLocalWorkspace((prev) => {
        const exists = prev.sites.some((s) => s.id === targetId);
        return {
          ...prev,
          sites: exists
            ? prev.sites.map((s) => (s.id === targetId ? nextSite : s))
            : [nextSite, ...prev.sites],
        };
      });
    }
    notify('success', existingId ? 'Website profile updated' : 'Website profile saved');
  };

  const handleSyncGscSiteToProfile = async (gscSiteUrl: string) => {
    const cleanDomain = extractDomainFromGscSite(gscSiteUrl);
    const inferredBrand = extractBrandFromGscSite(gscSiteUrl);
    await handleSaveSite(
      {
        domain: cleanDomain,
        brandName:
          activeSite.brandName && activeSite.brandName !== 'Admin Site'
            ? activeSite.brandName
            : inferredBrand,
        niche: activeSite.niche || DREAMCLERK_DEFAULT_SITE.niche,
        targetAudience: activeSite.targetAudience || DREAMCLERK_DEFAULT_SITE.targetAudience,
        tone: activeSite.tone || DREAMCLERK_DEFAULT_SITE.tone,
        ctaHeadline: activeSite.ctaHeadline || `Explore ${inferredBrand}`,
        ctaUrl: cleanDomain,
      },
      activeSite.id
    );
  };

  const handleAddIndexingRecord = async (
    item: Omit<IndexingRecord, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (user) {
      const siteId = await ensureCloudSiteId();
      await saveIndexingRecord(user.uid, siteId, item);
    } else {
      const siteId = activeSite.id || 'site_dreamclerk_primary';
      const now = Date.now();
      const record: IndexingRecord = {
        ...item,
        id: createSafeDocId('idx'),
        ownerId: 'local_admin',
        siteId,
        createdAt: now,
        updatedAt: now,
      };
      updateLocalWorkspace((prev) => ({
        ...prev,
        indexingItems: [record, ...prev.indexingItems],
      }));
    }
  };

  const handleSavePost = async (
    data: Omit<BlogPost, 'id' | 'ownerId' | 'siteId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ): Promise<string> => {
    if (user) {
      const siteId = await ensureCloudSiteId();
      return saveBlogPost(user.uid, siteId, data, existingId);
    }

    const siteId = activeSite.id || 'site_dreamclerk_primary';
    const targetId = existingId || createSafeDocId('post');
    const now = Date.now();
    const record: BlogPost = {
      ...data,
      id: targetId,
      ownerId: 'local_admin',
      siteId,
      updatedAt: now,
    };
    updateLocalWorkspace((prev) => {
      const exists = prev.posts.some((p) => p.id === targetId);
      return {
        ...prev,
        posts: exists
          ? prev.posts.map((p) => (p.id === targetId ? { ...p, ...record } : p))
          : [record, ...prev.posts],
      };
    });
    return targetId;
  };

  const handleExportPostToDocs = async (post: BlogPost): Promise<string> => {
    try {
      const result = await exportBlogPostToGoogleDocs(post, activeSite?.brandName || 'RankPress');
      if (post.id) {
        if (user) {
          await attachPostGoogleDocUrl(post.id, result.url);
        } else {
          updateLocalWorkspace((prev) => ({
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === post.id ? { ...p, googleDocUrl: result.url } : p
            ),
          }));
        }
      }
      notify('success', 'Exported blog post to Google Docs', 'Document saved in your Google Drive.');
      return result.url;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify('error', 'Google Docs export unavailable', msg);
      throw err;
    }
  };

  const handleMediaUpdated = useCallback(
    (postId: string, partial: Partial<StoredPostMedia>) => {
      setMediaMap((prev) => ({
        ...prev,
        [postId]: {
          postId,
          coverDataUrl: partial.coverDataUrl ?? prev[postId]?.coverDataUrl,
          audioDataUrl: partial.audioDataUrl ?? prev[postId]?.audioDataUrl,
          voiceName: partial.voiceName ?? prev[postId]?.voiceName,
          updatedAt: Date.now(),
        },
      }));
    },
    []
  );

  if (!authToken) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#f4f1ea] text-[#0a0a0a] flex">
      {/* Desktop Matte-Black Left Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0a0a0a] text-[#f4f1ea] border-r border-[#1c1c1c] sticky top-0 h-screen">
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#1c1c1c]">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="inline-flex items-center hover:opacity-90 transition-opacity"
            aria-label="Dreamclerk Home"
          >
            <DreamclerkLogo variant="full" theme="dark" height={26} />
          </button>
          <span className="text-[10px] font-mono font-semibold tracking-widest uppercase text-[#a8a49c]">
            SEO OS
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Admin navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  if (item.id !== 'hub') setHubPostId(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#fc5d15] text-[#0a0a0a] font-bold'
                    : 'text-[#a8a49c] hover:bg-[#141414] hover:text-[#f4f1ea] font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-neutral-800 space-y-3">
          {activeSite && (
            <div className="text-xs">
              <div className="font-semibold text-white truncate">{activeSite.brandName}</div>
              <div className="text-neutral-400 font-mono truncate mt-0.5">{activeSite.domain}</div>
            </div>
          )}

          <div className="pt-2 border-t border-neutral-800 space-y-2">
            {gscConnected ? (
              <button
                type="button"
                onClick={() => navigateView('audit')}
                className="w-full text-left px-2.5 py-2 rounded-lg bg-neutral-900 border border-orange-500/40 hover:border-orange-500 transition-colors"
              >
                <div className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
                  <LineChart className="w-3.5 h-3.5 shrink-0" />
                  <span>{gscAlwaysOn ? 'GSC Always-On' : 'GSC Live Connected'}</span>
                </div>
                <div className="text-[11px] text-neutral-400 font-mono truncate mt-0.5">
                  {selectedGscSite || 'dreamclerk.com'}
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectGsc}
                disabled={gscConnecting}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-950 bg-orange-500 hover:bg-orange-400 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <LineChart className="w-3.5 h-3.5" />
                {gscConnecting ? 'Connecting GSC...' : 'Connect Search Console'}
              </button>
            )}
          </div>

          {user ? (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-800">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span>Cloud Sync On</span>
                </div>
                <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                  {user.email || user.displayName}
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnectCloudSync}
                className="p-1.5 text-neutral-400 hover:text-white rounded-md transition-colors shrink-0"
                title="Disconnect Cloud Sync"
                aria-label="Disconnect Cloud Sync"
              >
                <CloudOff className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="pt-2 border-t border-neutral-800">
              <button
                type="button"
                onClick={handleConnectCloudSync}
                disabled={syncingCloud}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-neutral-300 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Cloud className="w-3.5 h-3.5 text-orange-500" />
                {syncingCloud ? 'Connecting...' : 'Optional Cloud Sync'}
              </button>
            </div>
          )}

          {/* Owner Auth Session Footer */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-800">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Owner Verified</span>
              </div>
              <div className="text-[11px] text-neutral-400 font-mono truncate mt-0.5">
                {authEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={handleOwnerSignOut}
              className="p-1.5 text-neutral-400 hover:text-[#fc5d15] rounded-md transition-colors shrink-0"
              title="Lock & Sign Out"
              aria-label="Lock and Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0a0a0a] text-[#f4f1ea] h-full border-r border-[#1c1c1c] flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1c1c1c]">
              <DreamclerkLogo variant="full" theme="dark" height={24} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-[#a8a49c] hover:text-[#f4f1ea]"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg ${
                      active
                        ? 'bg-[#fc5d15] text-[#0a0a0a] font-bold'
                        : 'text-[#a8a49c] hover:bg-[#141414] hover:text-[#f4f1ea] font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-neutral-800 space-y-2">
              <div className="text-[11px] font-mono text-neutral-400 truncate">{authEmail}</div>
              <button
                type="button"
                onClick={handleOwnerSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-neutral-900 border border-neutral-700 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5 text-[#fc5d15]" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb Left + 1 Primary Orange CTA Right */}
        <header className="h-16 bg-[#f4f1ea]/95 backdrop-blur border-b border-[#0a0a0a]/12 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-[#0a0a0a] hover:bg-[#ece8de] rounded-lg border border-[#0a0a0a]/15"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-neutral-600 flex items-center gap-2 truncate">
              <span className="font-mono text-xs font-semibold text-neutral-500 hidden sm:inline">
                dreamclerk.com · SEO &amp; Traffic Command
              </span>
              <span className="text-neutral-400 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-bold text-[#0a0a0a] truncate">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setActiveView('studio');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            Autopilot 100/100 Post
          </button>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-8">
          {activeView === 'overview' && (
            <OverviewView
              site={activeSite}
              posts={posts}
              clusters={clusters}
              audits={audits}
              indexingItems={indexingItems}
              gscConnected={gscConnected}
              gscConnecting={gscConnecting}
              gscAlwaysOn={gscAlwaysOn}
              gscData={gscData}
              onConnectGsc={handleConnectGsc}
              onSaveSite={handleSaveSite}
              onNavigate={navigateView}
              onEditPost={(post) => {
                setEditingPost(post);
                setActiveView('studio');
              }}
              onOpenHubPost={(post) => {
                setHubPostId(post.id);
                setActiveView('hub');
              }}
              onStartAutopilot={(topic, primaryKeyword, secondaryKeywords) => {
                setEditingPost(null);
                setSeedTopic({
                  topic,
                  primaryKeyword: primaryKeyword || topic,
                  secondaryKeywords,
                  autoRun: true,
                });
                setActiveView('studio');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'notify' && (
            <NotifyMeView onNavigate={navigateView} onNotify={notify} />
          )}

          {activeView === 'studio' && (
            <DailyTrafficEngineView
              site={activeSite}
              editingPost={editingPost}
              seedTopic={seedTopic}
              mediaMap={mediaMap}
              onClearSeed={() => setSeedTopic(null)}
              onSavePost={handleSavePost}
              onExportGoogleDoc={handleExportPostToDocs}
              onMediaUpdated={handleMediaUpdated}
              onOpenInHub={(id) => {
                setHubPostId(id);
                setActiveView('hub');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'hub' && (
            <BlogHubView
              site={activeSite}
              posts={posts}
              selectedPostId={hubPostId}
              mediaMap={mediaMap}
              onSelectPost={setHubPostId}
              onEditPost={(post) => {
                setEditingPost(post);
                setActiveView('studio');
              }}
              onDeletePost={async (post) => {
                if (user) {
                  await deleteBlogPost(post.id);
                } else {
                  updateLocalWorkspace((prev) => ({
                    ...prev,
                    posts: prev.posts.filter((p) => p.id !== post.id),
                  }));
                }
                if (hubPostId === post.id) setHubPostId(null);
                if (editingPost?.id === post.id) setEditingPost(null);
              }}
              onCreatePost={() => {
                setEditingPost(null);
                setActiveView('studio');
              }}
              onExportGoogleDoc={handleExportPostToDocs}
              onMediaUpdated={handleMediaUpdated}
              onNotify={notify}
            />
          )}

          {activeView === 'automation' && (
            <AutomationFaqHubView site={activeSite} onNotify={notify} />
          )}

          {activeView === 'news' && (
            <JobNewsPlanView
              site={activeSite}
              onSendToEngine={(seed) => {
                setEditingPost(null);
                setSeedTopic(seed);
                setActiveView('studio');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'claude-seo' && (
            <SeoSkillsAuditView
              site={activeSite}
              onSendToEngine={(seed) => {
                setEditingPost(null);
                setSeedTopic(seed);
                setActiveView('studio');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'audit' && (
            <LandingRepoOptimizerView
              site={activeSite}
              gscConnected={gscConnected}
              gscConnecting={gscConnecting}
              gscSites={gscSites}
              selectedGscSite={selectedGscSite}
              gscData={gscData}
              gscDays={gscDays}
              gscLoading={gscLoading}
              gscError={gscError}
              gscAlwaysOn={gscAlwaysOn}
              onConnectGsc={handleConnectGsc}
              onRetryGscSites={handleRetryGscSites}
              onImportGscCsv={handleImportGscCsv}
              onSelectGscSite={handleSelectGscSite}
              onChangeGscDays={handleChangeGscDays}
              onRefreshGsc={() => loadGscAnalytics(selectedGscSite, gscDays)}
              onSyncGscSiteToProfile={handleSyncGscSiteToProfile}
              onInspectGscUrl={handleInspectGscUrl}
              onSaveInspectionToTracker={handleAddIndexingRecord}
              onSendToEngine={(seed) => {
                setEditingPost(null);
                setSeedTopic(seed);
                setActiveView('studio');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'indexing' && (
            <IndexingCalendarView
              site={activeSite}
              posts={posts}
              indexingItems={indexingItems}
              gscConnected={gscConnected}
              selectedGscSite={selectedGscSite}
              onInspectGscUrl={handleInspectGscUrl}
              onAddIndexingItem={handleAddIndexingRecord}
              onUpdateIndexingStatus={async (id, status: IndexingStatus, notes: string) => {
                if (user) {
                  await updateIndexingStatus(id, status, notes);
                } else {
                  updateLocalWorkspace((prev) => ({
                    ...prev,
                    indexingItems: prev.indexingItems.map((it) =>
                      it.id === id ? { ...it, status, notes, updatedAt: Date.now() } : it
                    ),
                  }));
                }
                notify('success', `Indexing status updated to ${status}`);
              }}
              onDeleteIndexingItem={async (id) => {
                if (user) {
                  await deleteIndexingRecord(id);
                } else {
                  updateLocalWorkspace((prev) => ({
                    ...prev,
                    indexingItems: prev.indexingItems.filter((it) => it.id !== id),
                  }));
                }
                notify('info', 'Removed tracked URL');
              }}
              onUpdatePostSchedule={async (
                postId: string,
                status: PostStatus,
                scheduledDate: string
              ) => {
                if (user) {
                  await updatePostScheduleStatus(postId, status, scheduledDate);
                } else {
                  updateLocalWorkspace((prev) => ({
                    ...prev,
                    posts: prev.posts.map((p) =>
                      p.id === postId
                        ? { ...p, status, scheduledDate, updatedAt: Date.now() }
                        : p
                    ),
                  }));
                }
                notify('success', 'Editorial calendar updated');
              }}
              onEditPost={(post) => {
                setEditingPost(post);
                setActiveView('studio');
              }}
              onNavigate={setActiveView}
              onNotify={notify}
            />
          )}

          {activeView === 'index-status' && (
            <IndexedStatusView
              site={activeSite}
              posts={posts}
              indexingItems={indexingItems}
              gscConnected={gscConnected}
              selectedGscSite={selectedGscSite}
              gscData={gscData}
              onConnectGsc={handleConnectGsc}
              onInspectGscUrl={handleInspectGscUrl}
              onAddIndexingItem={handleAddIndexingRecord}
              onUpdateIndexingStatus={async (id, status: IndexingStatus, notes: string) => {
                if (user) {
                  await updateIndexingStatus(id, status, notes);
                } else {
                  updateLocalWorkspace((prev) => ({
                    ...prev,
                    indexingItems: prev.indexingItems.map((it) =>
                      it.id === id ? { ...it, status, notes, updatedAt: Date.now() } : it
                    ),
                  }));
                }
                notify('success', `Indexing status updated to ${status}`);
              }}
              onNavigate={setActiveView}
              onNotify={notify}
            />
          )}

          {activeView === 'clerk' && (
            <ClerkWorkspaceView
              gscConnected={gscConnected}
              selectedGscSite={selectedGscSite}
              gscData={gscData}
              postsCount={posts.length}
              indexingItemsCount={indexingItems.length}
              onConnectGsc={handleConnectGsc}
              onNavigate={setActiveView}
              onNotify={notify}
            />
          )}

          {activeView === 'linkedin' && <LinkedInGrowthView onNotify={notify} />}

          {activeView === 'logs' && <LogsView onNotify={notify} />}
        </main>
      </div>

      {/* Persistent AI SEO Agent Assistant — Clerk */}
      <ClerkAssistant
        activeView={activeView}
        gscConnected={gscConnected}
        selectedGscSite={selectedGscSite}
        gscData={gscData}
        postsCount={posts.length}
        indexingItemsCount={indexingItems.length}
        onConnectGsc={handleConnectGsc}
        onOpenLogs={() => setActiveView('logs')}
        onOpenClerkTab={() => setActiveView('clerk')}
        onNotify={notify}
      />

      {/* Non-Blocking Toast Stack */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-24 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto border rounded-xl px-4 py-3 shadow-lg text-xs ${
                toast.type === 'error'
                  ? 'bg-neutral-950 border-red-500/60 text-white'
                  : toast.type === 'success'
                    ? 'bg-neutral-950 border-orange-500 text-white'
                    : 'bg-white border-neutral-300 text-neutral-950'
              }`}
            >
              <div
                className={`font-semibold ${
                  toast.type === 'error'
                    ? 'text-red-400'
                    : toast.type === 'success'
                      ? 'text-orange-400'
                      : 'text-neutral-950'
                }`}
              >
                {toast.title}
              </div>
              {toast.detail && (
                <div
                  className={`mt-0.5 break-words ${
                    toast.type === 'info' ? 'text-neutral-600' : 'text-neutral-300'
                  }`}
                >
                  {toast.detail}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RankPressAdminDashboard />
    </ErrorBoundary>
  );
}
