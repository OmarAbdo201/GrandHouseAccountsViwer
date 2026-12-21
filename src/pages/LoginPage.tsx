import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, LogIn, Shield } from 'lucide-react';
import { PreferencesToggle } from '../components/layout/PreferencesToggle';
import { usePreferences } from '../context/PreferencesContext';
import { supabase } from '../lib/supabase';

/**
 * Standard Supabase Auth login (email + password).
 * There is intentionally no sign-up: the admin account is created
 * manually in the Supabase Dashboard and registered in admin_users.
 */
export function LoginPage() {
  const { t } = usePreferences();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(
          signInError.message === 'Invalid login credentials'
            ? t('Incorrect email or password.')
            : signInError.message
        );
        return;
      }
      setPassword('');
      // AuthGuard observes the session change, verifies admin_users,
      // and then renders the dashboard.
    } catch {
      setError(t('Could not reach the authentication service. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#090B0E] px-4 text-slate-100">
      <div className="absolute end-4 top-4">
        <PreferencesToggle />
      </div>
      <div className="w-full max-w-sm rounded-xl border border-[#222834] bg-[#11141A] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="font-display mt-4 text-lg font-semibold">Grand House</h1>
          <p className="mt-1 text-xs text-slate-400">
            {t('Sign in with your admin account to continue.')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-slate-300"
            >
              {t('Email')}
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              dir="ltr"
              placeholder="admin@example.com"
              className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              required
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-300"
            >
              {t('Password')}
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t('Enter your password')}
                className="w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 pe-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t('Hide password') : t('Show password')}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 transition-colors hover:text-slate-200"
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
            disabled={isSubmitting || !email || !password}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {t('Login')}
          </button>
        </form>
      </div>
    </div>
  );
}
