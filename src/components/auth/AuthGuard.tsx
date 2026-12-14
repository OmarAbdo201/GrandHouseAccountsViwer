import React, { useEffect, useState } from 'react';
import { Loader2, LogOut, Shield } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { LoginPage } from '../../pages/LoginPage';

type GuardState = 'checking' | 'signed-out' | 'unauthorized' | 'authorized';

/**
 * Standard Supabase Auth guard.
 *
 * - No session: renders the Login page; no app data is loaded or shown.
 * - Session restored automatically by the Supabase client on refresh.
 * - Signed-in user must exist in public.admin_users, otherwise access
 *   to the dashboard is denied. RLS and is_admin() remain the real
 *   server-side enforcement; this guard only controls the UI.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GuardState>('checking');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      // No backend configured: let the existing config warnings render.
      setState('authorized');
      return;
    }

    let active = true;

    async function evaluateSession() {
      const { data } = await supabase!.auth.getSession();
      const session = data.session;
      if (!active) return;
      if (!session) {
        setState('signed-out');
        return;
      }
      const { data: adminRow, error: adminError } = await supabase!
        .from('admin_users')
        .select('user_id')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (!active) return;
      setState(!adminError && adminRow ? 'authorized' : 'unauthorized');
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

  if (state === 'authorized') {
    return <>{children}</>;
  }

  if (state === 'signed-out') {
    return <LoginPage />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#090B0E] px-4 text-slate-100">
      <div className="w-full max-w-sm rounded-xl border border-[#222834] bg-[#11141A] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="font-display mt-4 text-lg font-semibold">PlayVault</h1>
        </div>

        {state === 'checking' ? (
          <div className="mt-6 flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              This account is not registered as an admin, so it cannot
              access the dashboard. Sign out and use the admin account.
            </p>
            <button
              type="button"
              onClick={() => supabase?.auth.signOut()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
