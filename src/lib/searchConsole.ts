import {
  GscDailyPoint,
  GscDashboardData,
  GscMetricRow,
  GscSiteEntry,
  GscSitemapEntry,
  GscUrlInspection,
} from '../types';
import {
  connectGoogleWorkspace,
  FIREBASE_PROJECT_ID,
  getWorkspaceAccessToken,
} from './firebase';
import { downloadTextFile } from './seoUtils';

// Official Google Search Console API base endpoints
const GSC_WEBMASTERS_BASE = 'https://searchconsole.googleapis.com/webmasters/v3';
const GSC_INSPECT_ENDPOINT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';

export const GSC_ENABLE_API_URL = `https://console.cloud.google.com/apis/library/searchconsole.googleapis.com?project=${FIREBASE_PROJECT_ID}`;
export const GSC_OAUTH_TEST_USERS_URL = `https://console.cloud.google.com/apis/credentials/consent?project=${FIREBASE_PROJECT_ID}`;

const COUNTRY_NAMES: Record<string, string> = {
  usa: 'United States',
  ind: 'India',
  gbr: 'United Kingdom',
  can: 'Canada',
  aus: 'Australia',
  deu: 'Germany',
  fra: 'France',
  sgp: 'Singapore',
  are: 'United Arab Emirates',
  nld: 'Netherlands',
  bra: 'Brazil',
  jpn: 'Japan',
  phl: 'Philippines',
  idn: 'Indonesia',
  mys: 'Malaysia',
  pak: 'Pakistan',
  bgd: 'Bangladesh',
  zaf: 'South Africa',
  esp: 'Spain',
  ita: 'Italy',
  mex: 'Mexico',
  irl: 'Ireland',
  nzl: 'New Zealand',
  kor: 'South Korea',
  swe: 'Sweden',
  che: 'Switzerland',
  pol: 'Poland',
  tur: 'Turkey',
  sau: 'Saudi Arabia',
  nga: 'Nigeria',
};

export function formatGscCountry(code: string): string {
  const clean = (code || '').trim().toLowerCase();
  return COUNTRY_NAMES[clean] ? `${COUNTRY_NAMES[clean]} (${clean.toUpperCase()})` : clean.toUpperCase() || '—';
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function extractDomainFromGscSite(siteUrl: string): string {
  if (!siteUrl) return '';
  if (siteUrl.startsWith('sc-domain:')) {
    return `https://${siteUrl.replace(/^sc-domain:/, '').replace(/\/+$/, '')}`;
  }
  return siteUrl.replace(/\/+$/, '');
}

export function extractBrandFromGscSite(siteUrl: string): string {
  const normalized = extractDomainFromGscSite(siteUrl);
  try {
    const host = new URL(normalized).hostname.replace(/^www\./, '');
    const base = host.split('.')[0] || host;
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return siteUrl;
  }
}

/**
 * Always resolves to the user's existing GSC property (preferring selectedGscSite,
 * otherwise the Domain Property `sc-domain:<apex>` like `sc-domain:dreamclerk.com`)
 * so GSC deep links NEVER open a brand-new empty URL-prefix property.
 */
export function resolveCanonicalGscResourceId(selectedGscSite?: string, domain?: string): string {
  if (selectedGscSite && selectedGscSite.trim()) {
    return selectedGscSite.trim();
  }
  const raw = (domain || 'https://www.dreamclerk.com').trim();
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const apex = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (apex) return `sc-domain:${apex}`;
  } catch {
    // ignore
  }
  return 'sc-domain:dreamclerk.com';
}

export class GscApiError extends Error {
  code: 'API_DISABLED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'GENERAL';
  activationUrl?: string;

  constructor(
    message: string,
    code: 'API_DISABLED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'GENERAL' = 'GENERAL',
    activationUrl?: string
  ) {
    super(message);
    this.name = 'GscApiError';
    this.code = code;
    this.activationUrl = activationUrl;
  }
}

async function parseGscError(res: Response, fallbackContext: string): Promise<GscApiError> {
  let detail = '';
  try {
    const body = await res.json();
    detail = body?.error?.message || JSON.stringify(body);
  } catch {
    detail = await res.text().catch(() => '');
  }

  if (res.status === 401) {
    return new GscApiError(
      'Google Search Console session expired. Click "Sign in with Google" to refresh your access token.',
      'UNAUTHORIZED'
    );
  }
  if (res.status === 403) {
    const lower = detail.toLowerCase();
    if (
      lower.includes('has not been used') ||
      lower.includes('is disabled') ||
      lower.includes('service_disabled') ||
      lower.includes('not been enabled')
    ) {
      return new GscApiError(
        `Google Search Console API (searchconsole.googleapis.com) is currently disabled on Google Cloud project ${FIREBASE_PROJECT_ID}. Click "Enable Search Console API" below, press Enable in Google Cloud Console, wait ~10 seconds, then click "Check & Load Properties".`,
        'API_DISABLED',
        GSC_ENABLE_API_URL
      );
    }
    return new GscApiError(
      `Search Console permission denied (${fallbackContext}): ${detail || 'Ensure your signed-in Google account has verified access to this property.'}`,
      'FORBIDDEN'
    );
  }
  return new GscApiError(
    `${fallbackContext} failed (${res.status}): ${detail || res.statusText}`,
    'GENERAL'
  );
}

export async function listSearchConsoleSites(token: string): Promise<GscSiteEntry[]> {
  const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw await parseGscError(res, 'List verified properties');
  }
  const data = (await res.json()) as {
    siteEntry?: Array<{ siteUrl: string; permissionLevel: string }>;
  };
  return (data.siteEntry || [])
    .filter((entry) => entry.permissionLevel !== 'siteUnverifiedUser')
    .sort((a, b) => a.siteUrl.localeCompare(b.siteUrl));
}

interface RawSearchAnalyticsRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

async function querySearchAnalytics(
  token: string,
  siteUrl: string,
  startDate: string,
  endDate: string,
  dimensions: string[],
  rowLimit: number
): Promise<RawSearchAnalyticsRow[]> {
  const encodedSite = encodeURIComponent(siteUrl);
  const res = await fetch(
    `${GSC_WEBMASTERS_BASE}/sites/${encodedSite}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions,
        rowLimit,
        type: 'web',
        dataState: 'all',
      }),
    }
  );
  if (!res.ok) {
    throw await parseGscError(res, `Search Analytics (${dimensions.join(',')})`);
  }
  const data = (await res.json()) as { rows?: RawSearchAnalyticsRow[] };
  return data.rows || [];
}

async function fetchSitemaps(token: string, siteUrl: string): Promise<GscSitemapEntry[]> {
  try {
    const encodedSite = encodeURIComponent(siteUrl);
    const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites/${encodedSite}/sitemaps`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      sitemap?: Array<{
        path: string;
        lastSubmitted?: string;
        lastDownloaded?: string;
        isPending?: boolean;
        warnings?: string;
        errors?: string;
      }>;
    };
    return (data.sitemap || []).map((s) => ({
      path: s.path,
      lastSubmitted: s.lastSubmitted,
      lastDownloaded: s.lastDownloaded,
      isPending: s.isPending,
      warnings: s.warnings,
      errors: s.errors,
    }));
  } catch {
    return [];
  }
}

export async function selectBestGscProperty(
  token: string,
  sites: GscSiteEntry[],
  domainHint?: string
): Promise<GscSiteEntry> {
  const host = (domainHint || 'dreamclerk.com')
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  const matching = sites.filter((s) => host && s.siteUrl.toLowerCase().includes(host));
  const pool = matching.length > 0 ? matching : sites;
  if (pool.length <= 1) return pool[0];

  const end = new Date();
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(start.getDate() - 27);
  const startDate = formatIsoDate(start);
  const endDate = formatIsoDate(end);

  const scored = await Promise.all(
    pool.slice(0, 6).map(async (site) => {
      try {
        const rows = await querySearchAnalytics(token, site.siteUrl, startDate, endDate, ['date'], 30);
        const clicks = rows.reduce((acc, r) => acc + Number(r.clicks || 0), 0);
        const impressions = rows.reduce((acc, r) => acc + Number(r.impressions || 0), 0);
        return { site, clicks, impressions };
      } catch {
        return { site, clicks: 0, impressions: 0 };
      }
    })
  );

  // Pick existing property with MOST clicks & impressions (tie-break prefers sc-domain: property)
  scored.sort((a, b) => {
    if (b.clicks !== a.clicks) return b.clicks - a.clicks;
    if (b.impressions !== a.impressions) return b.impressions - a.impressions;
    const aDomain = a.site.siteUrl.startsWith('sc-domain:') ? 1 : 0;
    const bDomain = b.site.siteUrl.startsWith('sc-domain:') ? 1 : 0;
    return bDomain - aDomain;
  });

  return scored[0]?.site || pool[0];
}

export async function submitSitemapToSearchConsole(
  token: string,
  siteUrl: string,
  sitemapUrl: string
): Promise<{ ok: boolean; status: number; sitemaps: GscSitemapEntry[] }> {
  const encodedSite = encodeURIComponent(siteUrl);
  const encodedSitemap = encodeURIComponent(sitemapUrl);
  const res = await fetch(`${GSC_WEBMASTERS_BASE}/sites/${encodedSite}/sitemaps/${encodedSitemap}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok && res.status !== 204) {
    throw await parseGscError(res, `Submit sitemap (${siteUrl})`);
  }
  const sitemaps = await fetchSitemaps(token, siteUrl);
  return { ok: true, status: res.status, sitemaps };
}

function mapMetricRows(rows: RawSearchAnalyticsRow[]): GscMetricRow[] {
  return rows.map((r) => ({
    key: r.keys?.[0] || '(unknown)',
    clicks: Number(r.clicks || 0),
    impressions: Number(r.impressions || 0),
    ctr: Number(r.ctr || 0),
    position: Number(r.position || 0),
  }));
}

export async function fetchSearchConsoleDashboard(
  token: string,
  siteUrl: string,
  days: number = 28
): Promise<GscDashboardData> {
  // Use dataState: 'all' through yesterday so fresh keywords & clicks are included
  const end = new Date();
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));

  const startDate = formatIsoDate(start);
  const endDate = formatIsoDate(end);

  const [dailyRaw, keywordsRaw, pagesRaw, devicesRaw, countriesRaw, sitemaps] = await Promise.all([
    querySearchAnalytics(token, siteUrl, startDate, endDate, ['date'], 180),
    querySearchAnalytics(token, siteUrl, startDate, endDate, ['query'], 1000),
    querySearchAnalytics(token, siteUrl, startDate, endDate, ['page'], 250),
    querySearchAnalytics(token, siteUrl, startDate, endDate, ['device'], 10),
    querySearchAnalytics(token, siteUrl, startDate, endDate, ['country'], 50),
    fetchSitemaps(token, siteUrl),
  ]);

  const daily: GscDailyPoint[] = dailyRaw
    .map((r) => ({
      date: r.keys?.[0] || '',
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      ctr: Number(r.ctr || 0),
      position: Number(r.position || 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalClicks = daily.reduce((acc, d) => acc + d.clicks, 0);
  const totalImpressions = daily.reduce((acc, d) => acc + d.impressions, 0);
  const avgCtr = totalImpressions > 0 ? totalClicks / totalImpressions : 0;
  const weightedPosSum = daily.reduce((acc, d) => acc + d.position * Math.max(d.impressions, 1), 0);
  const totalWeight = daily.reduce((acc, d) => acc + Math.max(d.impressions, 1), 0);
  const avgPosition = daily.length > 0 && totalWeight > 0 ? weightedPosSum / totalWeight : 0;

  return {
    siteUrl,
    days,
    startDate,
    endDate,
    totals: {
      clicks: totalClicks,
      impressions: totalImpressions,
      ctr: avgCtr,
      position: avgPosition,
    },
    daily,
    keywords: mapMetricRows(keywordsRaw),
    pages: mapMetricRows(pagesRaw),
    devices: mapMetricRows(devicesRaw),
    countries: mapMetricRows(countriesRaw),
    sitemaps,
    fetchedAt: Date.now(),
  };
}

export async function inspectUrlInSearchConsole(
  token: string,
  siteUrl: string,
  inspectionUrl: string
): Promise<GscUrlInspection> {
  const res = await fetch(GSC_INSPECT_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      inspectionUrl: inspectionUrl.trim(),
      siteUrl,
      languageCode: 'en-US',
    }),
  });

  if (!res.ok) {
    throw await parseGscError(res, 'URL Inspection');
  }

  const data = (await res.json()) as {
    inspectionResult?: {
      indexStatusResult?: {
        verdict?: string;
        coverageState?: string;
        indexingState?: string;
        pageFetchState?: string;
        lastCrawlTime?: string;
        googleCanonical?: string;
        userCanonical?: string;
        robotsTxtState?: string;
      };
    };
  };

  const idx = data.inspectionResult?.indexStatusResult;
  return {
    inspectionUrl: inspectionUrl.trim(),
    verdict: idx?.verdict || 'VERDICT_UNSPECIFIED',
    coverageState: idx?.coverageState || 'Unknown coverage state',
    indexingState: idx?.indexingState || 'INDEXING_STATE_UNSPECIFIED',
    pageFetchState: idx?.pageFetchState || 'PAGE_FETCH_STATE_UNSPECIFIED',
    lastCrawlTime: idx?.lastCrawlTime,
    googleCanonical: idx?.googleCanonical,
    userCanonical: idx?.userCanonical,
    robotsTxtState: idx?.robotsTxtState,
  };
}

// Parse official Google Search Console exported CSV files (Queries.csv, Pages.csv, Chart.csv, Devices.csv, Countries.csv)
function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  return rows;
}

function parseNumeric(val: string | undefined): number {
  if (!val) return 0;
  const cleaned = val.replace(/[%,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export async function parseImportedGscCsvFiles(
  files: FileList | File[],
  fallbackSiteUrl: string,
  existing: GscDashboardData | null
): Promise<GscDashboardData> {
  const next: GscDashboardData = existing
    ? {
        ...existing,
        keywords: [...existing.keywords],
        pages: [...existing.pages],
        daily: [...existing.daily],
        devices: [...existing.devices],
        countries: [...existing.countries],
        fetchedAt: Date.now(),
      }
    : {
        siteUrl: fallbackSiteUrl || 'Imported GSC Property',
        days: 28,
        startDate: formatIsoDate(new Date(Date.now() - 28 * 86400000)),
        endDate: formatIsoDate(new Date()),
        totals: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
        daily: [],
        keywords: [],
        pages: [],
        devices: [],
        countries: [],
        sitemaps: [],
        fetchedAt: Date.now(),
      };

  const fileList = Array.from(files);
  for (const file of fileList) {
    const text = await file.text();
    const rows = parseCsvLines(text);
    if (rows.length < 2) continue;

    const header = rows[0].map((h) => h.toLowerCase().replace(/^\ufeff/, '').trim());
    const firstCol = header[0] || '';
    const clicksIdx = header.findIndex((h) => h.includes('click'));
    const imprIdx = header.findIndex((h) => h.includes('impression'));
    const ctrIdx = header.findIndex((h) => h.includes('ctr'));
    const posIdx = header.findIndex((h) => h.includes('position'));

    if (clicksIdx === -1 || imprIdx === -1) continue;

    const toMetricRows = (): GscMetricRow[] =>
      rows.slice(1).map((r) => {
        const clicks = parseNumeric(r[clicksIdx]);
        const impressions = parseNumeric(r[imprIdx]);
        const rawCtr = ctrIdx !== -1 ? r[ctrIdx] || '' : '';
        const ctr = rawCtr.includes('%')
          ? parseNumeric(rawCtr) / 100
          : impressions > 0
            ? clicks / impressions
            : 0;
        const position = posIdx !== -1 ? parseNumeric(r[posIdx]) : 0;
        return {
          key: r[0] || '(unknown)',
          clicks,
          impressions,
          ctr,
          position,
        };
      });

    const fname = file.name.toLowerCase();
    if (firstCol.includes('date') || fname.includes('chart') || fname.includes('date')) {
      next.daily = rows
        .slice(1)
        .map((r) => {
          const clicks = parseNumeric(r[clicksIdx]);
          const impressions = parseNumeric(r[imprIdx]);
          const rawCtr = ctrIdx !== -1 ? r[ctrIdx] || '' : '';
          const ctr = rawCtr.includes('%')
            ? parseNumeric(rawCtr) / 100
            : impressions > 0
              ? clicks / impressions
              : 0;
          return {
            date: r[0] || '',
            clicks,
            impressions,
            ctr,
            position: posIdx !== -1 ? parseNumeric(r[posIdx]) : 0,
          };
        })
        .filter((d) => Boolean(d.date))
        .sort((a, b) => a.date.localeCompare(b.date));
      if (next.daily.length > 0) {
        next.startDate = next.daily[0].date;
        next.endDate = next.daily[next.daily.length - 1].date;
        next.days = next.daily.length;
      }
    } else if (firstCol.includes('page') || fname.includes('page')) {
      next.pages = toMetricRows();
    } else if (firstCol.includes('device') || fname.includes('device')) {
      next.devices = toMetricRows();
    } else if (firstCol.includes('country') || fname.includes('countr')) {
      next.countries = toMetricRows();
    } else {
      // Queries.csv / Top queries / Keyword CSV
      next.keywords = toMetricRows();
    }
  }

  // Recompute summary totals from daily -> keywords -> pages
  const sourceRows =
    next.daily.length > 0
      ? next.daily
      : next.keywords.length > 0
        ? next.keywords
        : next.pages;

  if (sourceRows.length > 0) {
    const totalClicks = sourceRows.reduce((a, r) => a + r.clicks, 0);
    const totalImpressions = sourceRows.reduce((a, r) => a + r.impressions, 0);
    const weightedPos = sourceRows.reduce(
      (a, r) => a + r.position * Math.max(r.impressions, 1),
      0
    );
    const weightSum = sourceRows.reduce((a, r) => a + Math.max(r.impressions, 1), 0);
    next.totals = {
      clicks: totalClicks,
      impressions: totalImpressions,
      ctr: totalImpressions > 0 ? totalClicks / totalImpressions : 0,
      position: weightSum > 0 ? weightedPos / weightSum : 0,
    };
  }

  return next;
}

function csvCell(val: string | number): string {
  const escaped = String(val ?? '').replace(/"/g, '""');
  return `"${escaped}"`;
}

export function downloadGscKeywordsAsCsv(keywords: GscMetricRow[], siteUrl: string) {
  const header = ['Keyword', 'Clicks', 'Impressions', 'CTR (%)', 'Avg Position'];
  const rows = [
    header.map(csvCell).join(','),
    ...keywords.map((k) =>
      [
        k.key,
        k.clicks,
        k.impressions,
        (k.ctr * 100).toFixed(2),
        k.position.toFixed(1),
      ]
        .map(csvCell)
        .join(',')
    ),
  ];
  const slug = extractBrandFromGscSite(siteUrl).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadTextFile(`gsc-keywords-${slug}-${Date.now().toString(36)}.csv`, rows.join('\n'), 'text/csv');
}

export async function exportGscKeywordsToGoogleSheets(
  data: GscDashboardData
): Promise<{ spreadsheetId: string; url: string }> {
  let accessToken = getWorkspaceAccessToken();
  if (!accessToken) {
    const res = await connectGoogleWorkspace();
    accessToken = res.accessToken;
  }
  if (!accessToken) {
    throw new Error('Google Sheets authorization token is unavailable. Reconnect Google Search Console.');
  }

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `RankPress GSC Report — ${data.siteUrl} (${data.startDate} to ${data.endDate})`,
      },
      sheets: [
        { properties: { title: 'Keywords' } },
        { properties: { title: 'Top Pages' } },
        { properties: { title: 'Daily Traffic' } },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Sheets create failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  const keywordRows = [
    ['Keyword', 'Clicks', 'Impressions', 'CTR (%)', 'Avg Position'],
    ...data.keywords.map((k) => [
      k.key,
      String(k.clicks),
      String(k.impressions),
      `${(k.ctr * 100).toFixed(2)}%`,
      k.position.toFixed(1),
    ]),
  ];

  const pageRows = [
    ['Page URL', 'Clicks', 'Impressions', 'CTR (%)', 'Avg Position'],
    ...data.pages.map((p) => [
      p.key,
      String(p.clicks),
      String(p.impressions),
      `${(p.ctr * 100).toFixed(2)}%`,
      p.position.toFixed(1),
    ]),
  ];

  const dailyRows = [
    ['Date', 'Clicks', 'Impressions', 'CTR (%)', 'Avg Position'],
    ...data.daily.map((d) => [
      d.date,
      String(d.clicks),
      String(d.impressions),
      `${(d.ctr * 100).toFixed(2)}%`,
      d.position.toFixed(1),
    ]),
  ];

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Keywords'!A1", values: keywordRows },
          { range: "'Top Pages'!A1", values: pageRows },
          { range: "'Daily Traffic'!A1", values: dailyRows },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Google Sheets write failed (${batchRes.status}): ${errText}`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
  };
}
