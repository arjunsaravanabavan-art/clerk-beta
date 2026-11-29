import {
  BlogPost,
  IndexingRecord,
  SeoAudit,
  SiteProfile,
  TrafficCluster,
} from '../types';

const STORAGE_KEY = 'rankpress_admin_workspace_v1';

export interface LocalAdminWorkspace {
  sites: SiteProfile[];
  posts: BlogPost[];
  clusters: TrafficCluster[];
  audits: SeoAudit[];
  indexingItems: IndexingRecord[];
}

const DEFAULT_STATE: LocalAdminWorkspace = {
  sites: [],
  posts: [],
  clusters: [],
  audits: [],
  indexingItems: [],
};

export function loadLocalAdminWorkspace(): LocalAdminWorkspace {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<LocalAdminWorkspace>;
    return {
      sites: Array.isArray(parsed.sites) ? parsed.sites : [],
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      clusters: Array.isArray(parsed.clusters) ? parsed.clusters : [],
      audits: Array.isArray(parsed.audits) ? parsed.audits : [],
      indexingItems: Array.isArray(parsed.indexingItems) ? parsed.indexingItems : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveLocalAdminWorkspace(state: LocalAdminWorkspace): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to persist local admin workspace:', err);
  }
}
