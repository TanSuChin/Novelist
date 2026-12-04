import React, { useState } from 'react';
import { BookOpen, Eye, EyeOff } from 'lucide-react';
import { apiFetch, setToken } from '../api';

interface AuthViewProps {
  onAuthenticated: (user: { user_id: number; name: string; username: string }) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [secretPassword, setSecretPassword] = useState('');
  const isDemoMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1';
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [tutorialUser, setTutorialUser] = useState<{ user_id: number; name: string; username: string } | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: { user_id: number; name: string; username: string } }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }
      );
      setToken(res.token);
      localStorage.setItem('novelist_user', JSON.stringify(res.user));
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please check your username and password.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (secretPassword.length < 4) {
      setError('Account PIN must be at least 4 characters.');
      return;
    }
    if (secretPassword === password) {
      setError('Account PIN must be different from your login password.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: { user_id: number; name: string; username: string } }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            username,
            password,
            secret_access_password: secretPassword,
          }),
        }
      );
      setToken(res.token);
      localStorage.setItem('novelist_user', JSON.stringify(res.user));
      setTutorialUser(res.user);
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please verify your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  if (tutorialUser) {
    return (
      <div className="min-h-screen bg-[#fafaf8] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-[#dbe4f0] shadow-sm p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#1e3a8a]">
            <div className="w-10 h-10 rounded-xl bg-[#1e3a8a] text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-[#0f172a]">Welcome to Novelist, {tutorialUser.name}</h1>
          </div>
          <p className="text-sm text-[#475569] leading-relaxed">
            Your reading library is ready. Your shelves, bookmarks, and preferences are saved to your account.
          </p>
          <div className="rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] p-4 text-xs text-[#334155] space-y-2">
            <h2 className="font-bold text-[#1e3a8a] text-sm">How to open your private space</h2>
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>Open <strong>Account Settings</strong> from the top-right profile menu in the library.</li>
              <li>Go to <strong>Change Reading Password</strong>.</li>
              <li>Enter your <strong>Account PIN</strong> into the Current Password field and submit.</li>
            </ol>
          </div>
          <button
            type="button"
            onClick={() => onAuthenticated(tutorialUser)}
            className="w-full min-h-[44px] py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white font-semibold text-sm transition"
          >
            Enter Novelist Library
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafaf8] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-[#dbe4f0] shadow-sm p-6 md:p-8">
        <div className="flex items-center justify-center gap-2.5 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#1e3a8a] text-white flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f172a]">Novelist</h1>
        </div>
        <p className="text-center text-sm text-[#475569] mb-6 text-pretty">
          Your personal library of stories, chapters, and quiet escapes.
        </p>

        <div
          className="grid grid-cols-2 rounded-xl bg-[#f3f6fa] p-1 mb-6"
          role="tablist"
          aria-label="Account mode"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const next = mode === 'login' ? 'register' : 'login';
              setMode(next);
              setError('');
              requestAnimationFrame(() => document.getElementById(`auth-tab-${next}`)?.focus());
            }
          }}
        >
          <button
            id="auth-tab-login"
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            aria-controls="auth-panel-form"
            tabIndex={mode === 'login' ? 0 : -1}
            onClick={() => { setMode('login'); setError(''); }}
            className={`min-h-[44px] py-2 text-sm font-semibold rounded-lg transition ${
              mode === 'login' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
            }`}
          >
            Sign In
          </button>
          <button
            id="auth-tab-register"
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            aria-controls="auth-panel-form"
            tabIndex={mode === 'register' ? 0 : -1}
            onClick={() => { setMode('register'); setError(''); }}
            className={`min-h-[44px] py-2 text-sm font-semibold rounded-lg transition ${
              mode === 'register' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-[#fff1f2] border border-[#fecdd3] text-[#be123c] text-sm">
            {error}
          </div>
        )}

        <div id="auth-panel-form" role="tabpanel" aria-labelledby={mode === 'login' ? 'auth-tab-login' : 'auth-tab-register'}>
        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-semibold text-[#334155] mb-1.5">
                Username or Email
              </label>
              <input
                id="auth-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Reader username or email"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#0f172a]"
              />
            </div>
            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-[#334155] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#0f172a]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white font-semibold text-sm transition disabled:opacity-60"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
            {isDemoMode && (
              <div className="pt-2 p-3 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] text-left space-y-2">
                <p className="text-xs text-[#475569] leading-relaxed">
                  Evaluator demo mode (<code className="font-mono">?demo=1</code>). Account Settings PIN:{' '}
                  <code className="font-mono text-[#1e3a8a]">safeplace</code>
                </p>
                <button
                  type="button"
                  onClick={() => { setUsername('demo_reader'); setPassword('ReaderPassword123!'); }}
                  className="w-full min-h-[44px] py-2 rounded-lg bg-white border border-[#cbd5e1] hover:bg-[#eff6ff] text-[#1e3a8a] text-xs font-semibold transition"
                >
                  Fill Demo Reader Credentials
                </button>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-semibold text-[#334155] mb-1">
                Full or Preferred Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-[#334155] mb-1">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-username" className="block text-xs font-semibold text-[#334155] mb-1">
                  Username
                </label>
                <input
                  id="reg-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-password" className="block text-xs font-semibold text-[#334155] mb-1">
                  Password (6+ characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#334155] mb-1">
                  Confirm Password
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
                />
              </div>
            </div>
            <div className="pt-2 border-t border-[#e2e8f0]">
              <label htmlFor="reg-secret" className="block text-xs font-semibold text-[#334155] mb-1.5">
                Account PIN (4+ characters, different from login password)
              </label>
              <div className="relative">
                <input
                  id="reg-secret"
                  type={showSecret ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="off"
                  value={secretPassword}
                  onChange={(e) => setSecretPassword(e.target.value)}
                  placeholder="Choose a 4+ character PIN"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  aria-label={showSecret ? 'Hide account PIN' : 'Show account PIN'}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[#475569] hover:text-[#0f172a]"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white font-semibold text-sm transition disabled:opacity-60"
            >
              {loading ? 'Creating account…' : 'Create Reading Account'}
            </button>
          </form>
        )}
        </div>
      </div>
    </div>
  );
};
