import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Database,
  Download,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { WorkspaceView } from '../types';
import { downloadTextFile } from '../lib/seoUtils';
import { apiFetch } from '../lib/apiClient';

interface NotifyLeadRow {
  id: string;
  email: string;
  name?: string;
  source?: string;
  marketing_consent?: boolean;
  created_at?: string;
}

interface SubscriberRow {
  id: string;
  email: string;
  created_at?: string;
}

interface NotifyLeadsPayload {
  configured: boolean;
  projectHost?: string;
  notifyTable: string;
  subscribersTable: string;
  message?: string;
  stats: {
    totalNotifySignups: number;
    todayCount: number;
    last7DaysCount: number;
    last30DaysCount: number;
    marketingConsentCount: number;
    totalSubscribers: number;
  };
  sourceBreakdown: Array<{ source: string; count: number }>;
  dailySeries: Array<{ date: string; count: number }>;
  leads: NotifyLeadRow[];
  subscribers: SubscriberRow[];
}

interface NotifyMeViewProps {
  onNavigate: (view: WorkspaceView) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const NotifyMeView: React.FC<NotifyMeViewProps> = ({ onNavigate, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<NotifyLeadsPayload | null>(null);
  const [activeTab, setActiveTab] = useState<'notify' | 'subscribers'>('notify');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/supabase/notify-leads');
      const json = (await res.json()) as NotifyLeadsPayload;
      if (!res.ok) {
        throw new Error((json as unknown as { error?: string }).error || 'Failed to load Notify Me signups.');
      }
      setData(json);
    } catch (err) {
      onNotify(
        'error',
        'Failed to load Notify Me leads',
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  const filteredLeads = useMemo(() => {
    const rows = data?.leads || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        (r.email || '').toLowerCase().includes(q) ||
        (r.name || '').toLowerCase().includes(q) ||
        (r.source || '').toLowerCase().includes(q)
    );
  }, [data?.leads, searchQuery]);

  const filteredSubscribers = useMemo(() => {
    const rows = data?.subscribers || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => (r.email || '').toLowerCase().includes(q));
  }, [data?.subscribers, searchQuery]);

  const maxDailyCount = useMemo(() => {
    const counts = (data?.dailySeries || []).map((d) => d.count);
    return Math.max(1, ...counts);
  }, [data?.dailySeries]);

  const handleDownloadCsv = () => {
    if (activeTab === 'notify') {
      const header = ['Name', 'Email', 'Source', 'Marketing Consent', 'Signed Up'];
      const lines = [
        header.join(','),
        ...filteredLeads.map((r) =>
          [
            escapeCsvCell(r.name || ''),
            escapeCsvCell(r.email || ''),
            escapeCsvCell(r.source || 'landing'),
            escapeCsvCell(r.marketing_consent ? 'Yes' : 'No'),
            escapeCsvCell(r.created_at || ''),
          ].join(',')
        ),
      ];
      downloadTextFile('dreamclerk-notify-me-signups.csv', lines.join('\n'), 'text/csv');
      onNotify('success', `Exported ${filteredLeads.length} Notify Me signups to CSV`);
    } else {
      const header = ['Email', 'Subscribed At'];
      const lines = [
        header.join(','),
        ...filteredSubscribers.map((r) =>
          [escapeCsvCell(r.email || ''), escapeCsvCell(r.created_at || '')].join(',')
        ),
      ];
      downloadTextFile('dreamclerk-blog-subscribers.csv', lines.join('\n'), 'text/csv');
      onNotify('success', `Exported ${filteredSubscribers.length} blog subscribers to CSV`);
    }
  };

  const stats = data?.stats || {
    totalNotifySignups: 0,
    todayCount: 0,
    last7DaysCount: 0,
    last30DaysCount: 0,
    marketingConsentCount: 0,
    totalSubscribers: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#b8430d] font-semibold">
            Live Landing Page Leads · dreamclerk.com Supabase
          </div>
          <h1 className="text-2xl font-bold text-[#0a0a0a] mt-0.5 tracking-tight">
            Notify Me Signups &amp; Blog Subscribers
          </h1>
          <p className="text-xs text-neutral-600 mt-1">
            Real-time waitlist &amp; subscriber conversions pulled directly from{' '}
            <code className="font-mono font-semibold text-[#0a0a0a]">
              {data?.notifyTable || 'notify_signups'}
            </code>{' '}
            and{' '}
            <code className="font-mono font-semibold text-[#0a0a0a]">
              {data?.subscribersTable || 'subscribers'}
            </code>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLeads()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0a0a0a] bg-white border border-[#0a0a0a]/20 hover:bg-[#ece8de] rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#fc5d15] ${loading ? 'animate-spin' : ''}`} />
            Refresh Live Data
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={!data?.configured}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#0a0a0a]/12 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#0a0a0a]/10">
        <div className="p-5">
          <div className="text-xs font-medium text-neutral-500">Total Notify Me Signups</div>
          <div className="mt-1.5 text-3xl font-extrabold text-[#0a0a0a] font-mono tabular-nums">
            {stats.totalNotifySignups.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-neutral-500 font-mono tabular-nums">
            {stats.last30DaysCount.toLocaleString()} in last 30 days
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-neutral-500">Last 7 Days Signups</div>
          <div className="mt-1.5 text-3xl font-extrabold text-[#fc5d15] font-mono tabular-nums">
            {stats.last7DaysCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-neutral-500 font-mono tabular-nums">
            +{stats.todayCount.toLocaleString()} today
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-neutral-500">Marketing Opt-In</div>
          <div className="mt-1.5 text-3xl font-extrabold text-[#0a0a0a] font-mono tabular-nums">
            {stats.marketingConsentCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-neutral-500 font-mono tabular-nums">
            {stats.totalNotifySignups > 0
              ? `${Math.round((stats.marketingConsentCount / stats.totalNotifySignups) * 100)}% consent rate`
              : 'Waiting for live rows'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-neutral-500">Blog Subscribers</div>
          <div className="mt-1.5 text-3xl font-extrabold text-[#0a0a0a] font-mono tabular-nums">
            {stats.totalSubscribers.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            From live <span className="font-mono">subscribers</span> table
          </div>
        </div>
      </section>

      {/* Matte-Black Supabase Connection Guide when Secrets are not yet configured */}
      {!loading && data && !data.configured && (
        <section className="rounded-xl bg-[#0a0a0a] text-[#f4f1ea] border border-[#1c1c1c] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3 max-w-2xl">
              <div className="p-2.5 rounded-lg bg-[#141414] border border-[#2a2a2a] text-[#fc5d15] shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
                  Connect Dreamclerk Landing Page Supabase
                </div>
                <h2 className="text-base font-bold text-[#f4f1ea] mt-0.5">
                  Add your Supabase Project URL &amp; Service Role Key in AI Studio Settings &gt;
                  Secrets
                </h2>
                <p className="text-xs text-[#a8a49c] mt-1.5 leading-relaxed">
                  For security, database credentials are never entered inside the browser UI. Add
                  the two server-side secrets below in <strong>AI Studio Settings &gt; Secrets</strong>
                  , then click <strong>Refresh Live Data</strong> — this dashboard auto-connects to
                  your live Dreamclerk tables with zero schema changes required.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="px-3.5 py-2 text-xs font-semibold text-[#f4f1ea] bg-[#1c1c1c] hover:bg-[#2a2a2a] border border-[#333] rounded-lg whitespace-nowrap"
            >
              View SQL Bridge on Overview
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#1c1c1c] text-xs font-mono">
            <div className="p-3 rounded-lg bg-[#141414] border border-[#242424]">
              <div className="text-[#fc5d15] font-bold">SUPABASE_URL</div>
              <div className="text-[#a8a49c] text-[11px] mt-1">
                https://your-project.supabase.co
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#141414] border border-[#242424]">
              <div className="text-[#fc5d15] font-bold">SUPABASE_SERVICE_ROLE_KEY</div>
              <div className="text-[#a8a49c] text-[11px] mt-1">
                Supabase Dashboard &gt; Project Settings &gt; API
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#141414] border border-[#242424]">
              <div className="text-[#f4f1ea] font-bold">Auto-Detected Tables</div>
              <div className="text-[#a8a49c] text-[11px] mt-1">
                notify_signups · subscribers · posts
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#141414] border border-[#242424]">
              <div className="text-[#f4f1ea] font-bold">SEO Overrides Table</div>
              <div className="text-[#a8a49c] text-[11px] mt-1">site_seo_overrides (live head)</div>
            </div>
          </div>
        </section>
      )}

      {/* 14-Day Signup Trend + Source Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 border border-[#0a0a0a]/12 rounded-xl bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0a0a0a]">14-Day Notify Me Signup Velocity</h2>
            <span className="text-[11px] font-mono text-neutral-500">
              {data?.projectHost || 'Live Supabase feed'}
            </span>
          </div>

          <div className="grid grid-cols-14 gap-1.5 items-end h-36 pt-4">
            {(data?.dailySeries || []).map((point) => {
              const pct = Math.max(6, Math.round((point.count / maxDailyCount) * 100));
              return (
                <div key={point.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] font-mono tabular-nums text-neutral-500">
                    {point.count > 0 ? point.count : ''}
                  </span>
                  <div
                    className={`w-full rounded-t-sm transition-all ${
                      point.count > 0 ? 'bg-[#fc5d15]' : 'bg-[#ece8de]'
                    }`}
                    style={{ height: `${point.count > 0 ? pct : 6}%` }}
                    title={`${point.date}: ${point.count} signups`}
                  />
                  <span className="text-[9px] font-mono text-neutral-500">
                    {point.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 border border-[#0a0a0a]/12 rounded-xl bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0a0a0a]">Traffic Source Breakdown</h2>
          {data?.sourceBreakdown && data.sourceBreakdown.length > 0 ? (
            <div className="divide-y divide-neutral-100 text-xs">
              {data.sourceBreakdown.map((item) => (
                <div key={item.source} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[#0a0a0a] truncate">{item.source}</span>
                  <span className="font-mono tabular-nums font-bold text-[#b8430d]">
                    {item.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-500 leading-relaxed">
              Source attribution (<code className="font-mono">hero</code>,{' '}
              <code className="font-mono">blog</code>,{' '}
              <code className="font-mono">internship-tracks</code>, etc.) populates automatically
              once Supabase secrets are connected.
            </p>
          )}
        </div>
      </section>

      {/* Live Searchable Leads Table */}
      <section className="border border-[#0a0a0a]/12 rounded-xl bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-[#0a0a0a]/10 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[#ece8de] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('notify')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'notify'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Notify Me ({stats.totalNotifySignups})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('subscribers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'subscribers'
                  ? 'bg-[#0a0a0a] text-[#f4f1ea]'
                  : 'text-neutral-700 hover:text-[#0a0a0a]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Blog Subscribers ({stats.totalSubscribers})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by email, name, or source..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#f4f1ea]/60 border border-[#0a0a0a]/15 rounded-lg focus:outline-none focus:border-[#fc5d15]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
            Loading live rows from Supabase...
          </div>
        ) : activeTab === 'notify' ? (
          filteredLeads.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">
              {data?.configured
                ? 'No Notify Me signups match your search filter.'
                : 'Connect SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in AI Studio Settings > Secrets to inspect live Notify Me entries.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#f4f1ea]/70 font-semibold text-neutral-600">
                    <th className="py-2.5 px-6">Name</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-4">Consent</th>
                    <th className="py-2.5 px-6 text-right">Signed Up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredLeads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-[#f4f1ea]/50">
                      <td className="py-2.5 px-6 font-semibold text-[#0a0a0a]">
                        {lead.name || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#0a0a0a]">{lead.email}</td>
                      <td className="py-2.5 px-4 font-mono text-[#b8430d]">
                        {lead.source || 'landing'}
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        {lead.marketing_consent ? (
                          <span className="text-emerald-700 font-semibold">Yes</span>
                        ) : (
                          <span className="text-neutral-500">No</span>
                        )}
                      </td>
                      <td className="py-2.5 px-6 text-right font-mono tabular-nums text-neutral-600 whitespace-nowrap">
                        {lead.created_at ? new Date(lead.created_at).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredSubscribers.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            {data?.configured
              ? 'No blog subscribers match your search filter.'
              : 'Connect Supabase secrets to view live blog subscribers.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-[#f4f1ea]/70 font-semibold text-neutral-600">
                  <th className="py-2.5 px-6">Subscriber Email</th>
                  <th className="py-2.5 px-6 text-right">Subscribed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredSubscribers.map((sub) => (
                  <tr key={sub.id} className="hover:bg-[#f4f1ea]/50">
                    <td className="py-2.5 px-6 font-mono font-semibold text-[#0a0a0a]">
                      {sub.email}
                    </td>
                    <td className="py-2.5 px-6 text-right font-mono tabular-nums text-neutral-600">
                      {sub.created_at ? new Date(sub.created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
