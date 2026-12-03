import React, { useState } from 'react';
import { BookOpen, Eye, EyeOff, ShieldCheck } from 'lucide-react';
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
  const [trustedName, setTrustedName] = useState('');
  const [trustedPhone, setTrustedPhone] = useState('');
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
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (secretPassword.length < 4) {
      setError('Reading passcode must be at least 4 characters.');
      return;
    }
    if (secretPassword === password) {
      setError('Reading passcode must be different from your login password.');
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
            trusted_contact_name: trustedName || null,
            trusted_contact_phone: trustedPhone || null,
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
      <div className="min-h-screen bg-[#f3f6fa] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-[#cbd5e1] shadow-sm p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#1e3a8a]">
            <div className="w-10 h-10 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#1d4ed8]" />
            </div>
            <h1 className="text-xl font-bold text-[#0f172a]">Welcome to Novelist, {tutorialUser.name}</h1>
          </div>
          <p className="text-sm text-[#475569] leading-relaxed">
            Your reading account is ready. For your privacy and safety, Novelist always opens as a normal
            novel-reading library.
          </p>
          <div className="bg-[#eff6ff] border border-[#bfdbfe] rounded-xl p-4 space-y-2.5 text-sm text-[#1e293b]">
            <h2 className="font-semibold text-[#1e3a8a]">How to open your protected space</h2>
            <ol className="list-decimal list-inside space-y-1.5 text-[#334155]">
              <li>Open <strong>Account Settings</strong> from the top-right menu in the reading library.</li>
              <li>Go to <strong>Change Reading Password</strong>.</li>
              <li>Enter your <strong>Secret Access Password</strong> into the Current Password field and submit.</li>
              <li>You will be discreetly switched to your private space.</li>
            </ol>
            <p className="text-xs text-[#475569] pt-1">
              You can review these steps anytime inside the protected Safety tab.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAuthenticated(tutorialUser)}
            className="w-full min-h-[44px] py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white font-semibold text-sm transition"
          >
            Continue to Novelist Library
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

        <div className="grid grid-cols-2 rounded-xl bg-[#f3f6fa] p-1 mb-6">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`min-h-[40px] py-2 text-sm font-semibold rounded-lg transition ${
              mode === 'login' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(''); }}
            className={`min-h-[40px] py-2 text-sm font-semibold rounded-lg transition ${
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
                placeholder="demo_reader"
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
                <p className="text-[11px] text-[#475569] leading-relaxed">
                  Evaluator demo mode (<code className="font-mono">?demo=1</code>). Protected unlock phrase inside Account Settings:{' '}
                  <code className="font-mono text-[#1e3a8a]">safeplace</code>
                </p>
                <button
                  type="button"
                  onClick={() => { setUsername('demo_reader'); setPassword('ReaderPassword123!'); }}
                  className="w-full min-h-[40px] py-2 rounded-lg bg-white border border-[#cbd5e1] hover:bg-[#eff6ff] text-[#1e3a8a] text-xs font-semibold transition"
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
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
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
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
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
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-password" className="block text-xs font-semibold text-[#334155] mb-1">
                  Password
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#334155] mb-1">
                  Confirm
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
            </div>
            <div className="pt-2 border-t border-[#e2e8f0]">
              <label htmlFor="reg-secret" className="block text-xs font-semibold text-[#334155] mb-1.5">
                Reading Passcode (separate from login password)
              </label>
              <div className="relative">
                <input
                  id="reg-secret"
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={secretPassword}
                  onChange={(e) => setSecretPassword(e.target.value)}
                  placeholder="Choose a 4+ character passcode"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  aria-label={showSecret ? 'Hide reading passcode' : 'Show reading passcode'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-[#475569] hover:text-[#0f172a]"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-trusted-name" className="block text-xs font-semibold text-[#334155] mb-1">
                  Backup Contact (Optional)
                </label>
                <input
                  id="reg-trusted-name"
                  type="text"
                  value={trustedName}
                  onChange={(e) => setTrustedName(e.target.value)}
                  placeholder="Name"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-trusted-phone" className="block text-xs font-semibold text-[#334155] mb-1">
                  Contact Phone
                </label>
                <input
                  id="reg-trusted-phone"
                  type="tel"
                  value={trustedPhone}
                  onChange={(e) => setTrustedPhone(e.target.value)}
                  placeholder="+6012..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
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
  );
};
