import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../lib/apiClient';

interface AuthGateProps {
  onAuthenticated: (token: string, email: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [allowedEmail, setAllowedEmail] = useState('interlinkmadras@gmail.com');
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);

  const [email, setEmail] = useState('interlinkmadras@gmail.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/auth/status');
        const parsed = await parseJsonSafe<{
          allowedEmail?: string;
          needsFirstRunSetup?: boolean;
          error?: string;
        }>(res);
        if (!active) return;
        if (!parsed.data) {
          setError('Server is warming up. Please wait a second and click Sign In again.');
          return;
        }
        const ownerEmail = String(parsed.data.allowedEmail || 'interlinkmadras@gmail.com');
        setAllowedEmail(ownerEmail);
        setEmail(ownerEmail);
        setNeedsFirstRunSetup(Boolean(parsed.data.needsFirstRunSetup));
      } catch {
        if (!active) return;
        setError('Unable to reach authentication server. Reload the page.');
      } finally {
        if (active) setLoadingStatus(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsFirstRunSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < (needsFirstRunSetup ? 8 : 1)) {
      setError(
        needsFirstRunSetup
          ? 'Use at least 8 characters for your owner password.'
          : 'Enter your password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsFirstRunSetup ? '/api/auth/claim' : '/api/auth/login';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const parsed = await parseJsonSafe<{
        token?: string;
        email?: string;
        error?: string;
      }>(res);
      if (parsed.isHtml || !parsed.data) {
        throw new Error(
          `Server briefly returned a gateway page (HTTP ${parsed.status}). Please click Sign In again in 2 seconds.`
        );
      }
      if (!res.ok || !parsed.data.token) {
        throw new Error(parsed.data.error || 'Authentication failed.');
      }
      onAuthenticated(String(parsed.data.token), String(parsed.data.email || email.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f1ea] text-[#0a0a0a] flex flex-col justify-between px-4 py-10">
      <header className="max-w-md w-full mx-auto flex items-center justify-between">
        <div className="text-xl font-extrabold tracking-tight text-[#0a0a0a]">
          dream<span className="text-[#fc5d15]">clerk</span>
        </div>
        <span className="text-[11px] font-mono uppercase tracking-widest text-neutral-600">
          SEO &amp; Traffic Command
        </span>
      </header>

      <main className="max-w-md w-full mx-auto my-8">
        <div className="bg-white border border-[#0a0a0a]/15 rounded-xl overflow-hidden shadow-sm">
          <div className="px-6 py-5 bg-[#0a0a0a] text-[#f4f1ea]">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#fc5d15] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Single-Owner Access</span>
            </div>
            <h1 className="text-xl font-bold mt-1.5 tracking-tight">
              {loadingStatus
                ? 'Checking workspace access...'
                : needsFirstRunSetup
                  ? 'Set Your Owner Password'
                  : 'Sign In to Dreamclerk SEO OS'}
            </h1>
            <p className="text-xs text-[#a8a49c] mt-1 leading-relaxed">
              {needsFirstRunSetup
                ? `First-run setup for ${allowedEmail}. Create a password to lock this dashboard.`
                : `Restricted strictly to ${allowedEmail}. Enter your password to access live Supabase, GitHub, and Search Console controls.`}
            </p>
          </div>

          <div className="p-6">
            {loadingStatus ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-neutral-600">
                <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                <span>Verifying security configuration...</span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0a0a0a] mb-1.5">
                    Authorized Owner Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="username"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono bg-[#f4f1ea]/60 border border-[#0a0a0a]/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#fc5d15]/30 focus:border-[#fc5d15]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0a0a0a] mb-1.5">
                    {needsFirstRunSetup ? 'Create Owner Password (min 8 chars)' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={needsFirstRunSetup ? 'new-password' : 'current-password'}
                      placeholder="Enter password"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#fc5d15]/30 focus:border-[#fc5d15]"
                    />
                  </div>
                </div>

                {needsFirstRunSetup && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0a0a0a] mb-1.5">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-[#0a0a0a]/20 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#fc5d15]/30 focus:border-[#fc5d15]"
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-[#0a0a0a] bg-[#fc5d15] hover:bg-[#e9510f] rounded-lg transition-colors disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  {submitting
                    ? 'Verifying...'
                    : needsFirstRunSetup
                      ? 'Lock Dashboard & Enter'
                      : 'Sign In'}
                </button>

                {needsFirstRunSetup && (
                  <p className="text-[11px] text-neutral-500 leading-relaxed">
                    Tip: To keep your password permanent across server restarts, also save{' '}
                    <code className="font-mono text-[#0a0a0a]">ADMIN_PASSWORD</code> in AI Studio
                    Settings &gt; Secrets.
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="max-w-md w-full mx-auto text-center text-[11px] font-mono text-neutral-500">
        dreamclerk.com · protected owner console
      </footer>
    </div>
  );
};
