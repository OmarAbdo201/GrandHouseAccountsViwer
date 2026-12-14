import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, Shield } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

type GateState = 'checking' | 'locked' | 'unauthorized' | 'unlocked';

/**
 * Private single-owner access gate.
 *
 * The password is verified server-side by the `private-access` Edge
 * Function, which returns a real Supabase Auth session for the owner.
 * The password itself is never stored in the browser; only the Supabase
 * session tokens are persisted by the Supabase client (localStorage),
 * so the owner does not re-enter the password on every visit.
 * Access additionally requires the session user to exist in
 * `admin_users`; RLS and is_admin() checks remain the real enforcement.
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>('checking');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      // No backend configured: let the existing config warnings render.
      setState('unlocked');
      return;
    }

    let active = true;

    async function evaluateSession() {
      const { data } = await supabase!.auth.getSession();
      const session = data.session;
      if (!active) return;
      if (!session) {
        setState('locked');
        return;
      }
      const { data: adminRow, error: adminError } = await supabase!
        .from('admin_users')
        .select('user_id')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (!active) return;
      setState(!adminError && adminRow ? 'unlocked' : 'unauthorized');
    }

    evaluateSession();
    const { data: subscription } = supabase.auth.onAuthStateChange(() => {
      evaluateSession();
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !password || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<{
        access_token: string;
        refresh_token: string;
      }>('private-access', { body: { password } });

      if (invokeError || !data?.access_token || !data?.refresh_token) {
        let message = 'Incorrect password.';
        const context = (invokeError as { context?: Response } | null)?.context;
        if (context) {
          try {
            const payload = (await context.clone().json()) as { error?: string };
            if (payload?.error) message = payload.error;
          } catch {
            // Keep the generic message
          }
        }
        setError(message);
        return;
      }

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (sessionError) {
        setError('Could not start a session. Please try again.');
        return;
      }
      setPassword('');
      // onAuthStateChange re-evaluates and unlocks the dashboard
    } catch {
      setError('Could not reach the access service. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLock() {
    await supabase?.auth.signOut();
    setState('locked');
  }

  if (state === 'unlocked') {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090B0E] px-4 text-slate-100">
      <div className="w-full max-w-sm rounded-xl border border-[#222834] bg-[#11141A] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="font-display mt-4 text-lg font-semibold">PlayVault</h1>
          <p className="mt-1 text-xs text-slate-400">
            Private dashboard. Enter the access password to continue.
          </p>
        </div>

        {state === 'checking' ? (
          <div className="mt-6 flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : state === 'unauthorized' ? (
          <div className="mt-6 space-y-4">
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              This session is not registered as an admin. Lock the dashboard
              and sign in with the owner access password.
            </p>
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
            >
              <Lock className="h-4 w-4" />
              Lock
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="private-access-password"
                className="block text-xs font-medium text-slate-300"
              >
                Access Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="private-access-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter private password"
                  className="w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 transition-colors hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting || !password}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              Unlock
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
