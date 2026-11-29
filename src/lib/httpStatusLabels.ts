/**
 * Plain-English synonyms for HTTP status codes so users never have to guess
 * what 200, 202, 403, 404, 429, or 500 mean in the dashboard.
 */

export function getHttpStatusSynonym(status: number | null | undefined): string {
  const code = Number(status || 0);
  if (code === 200) return 'Working / Live';
  if (code === 201) return 'Created';
  if (code === 202) return 'Accepted & Queued';
  if (code === 204) return 'Delivered / OK';
  if (code >= 200 && code < 300) return 'Working / OK';
  if (code === 301 || code === 308) return 'Moved Permanently (Redirect)';
  if (code === 302 || code === 307) return 'Temporary Redirect';
  if (code === 400) return 'Invalid Request';
  if (code === 401) return 'Sign-In Required';
  if (code === 403) return 'Blocked / Access Denied';
  if (code === 404) return 'Page Missing (Not Found)';
  if (code === 410) return 'Deleted Permanently';
  if (code === 429) return 'Too Many Requests (Slow Down)';
  if (code >= 500 && code < 600) return 'Server Error (Temporary)';
  if (code === 0) return 'Unreachable / Timed Out';
  return 'Check Required';
}

export function formatHttpStatus(status: number | null | undefined): string {
  const code = Number(status || 0);
  if (!code) return 'Unreachable (Timed Out)';
  return `${code} — ${getHttpStatusSynonym(code)}`;
}
