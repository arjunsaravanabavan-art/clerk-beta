import { getWorkspaceAccessToken } from './firebase';

/**
 * Authenticated same-origin API fetch helper.
 * Keeps the owner Bearer token strictly in memory without mutating window.fetch.
 */

let activeBearerToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiBearerToken(token: string | null) {
  activeBearerToken = token;
}

export function setApiUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function fetchWithGatewayRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await globalThis.fetch(input, init);
    lastRes = res;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isTransientHtmlGateway =
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      ct.includes('text/html');
    if (!isTransientHtmlGateway || attempt === maxRetries) {
      return res;
    }
    await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
  }
  return lastRes as Response;
}

export async function parseJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<{ ok: boolean; status: number; data: T | null; isHtml: boolean; rawSnippet: string }> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trim();
  const looksHtml =
    ct.includes('text/html') ||
    /^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(trimmed);
  if (looksHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtml: true,
      rawSnippet:
        'The backend server was reloading and returned an HTML page instead of JSON. Please click Refresh or try again in a moment.',
    };
  }
  if (!trimmed) {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtml: false,
      rawSnippet: `Empty server response (HTTP ${res.status}). Please try again.`,
    };
  }
  try {
    return {
      ok: res.ok,
      status: res.status,
      data: JSON.parse(trimmed) as T,
      isHtml: false,
      rawSnippet: '',
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtml: false,
      rawSnippet: trimmed.startsWith('<')
        ? 'Unexpected HTML response from server. Please refresh and try again.'
        : trimmed.slice(0, 140),
    };
  }
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const isSameOriginApi =
    rawUrl.startsWith('/api/') ||
    (typeof window !== 'undefined' && rawUrl.startsWith(`${window.location.origin}/api/`));
  const isAuthRoute = rawUrl.includes('/api/auth/');

  if (isSameOriginApi) {
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (!isAuthRoute && activeBearerToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${activeBearerToken}`);
    }
    if (!isAuthRoute && !headers.has('X-GSC-Token')) {
      const gscToken = getWorkspaceAccessToken();
      if (gscToken) {
        headers.set('X-GSC-Token', gscToken);
      }
    }
    const response = await fetchWithGatewayRetry(
      input,
      { ...init, cache: 'no-store', headers },
      2
    );
    if (!isAuthRoute && response.status === 401 && activeBearerToken && unauthorizedHandler) {
      activeBearerToken = null;
      unauthorizedHandler();
    }
    return response;
  }

  return globalThis.fetch(input, init);
}
