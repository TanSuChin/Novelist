import React, { useState } from 'react';
import { BookOpen, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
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
      setError(err.message || 'Login failed');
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
      setError('Secret access password must be at least 4 characters.');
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
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  if (tutorialUser) {
    return (
      <div className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-lg border border-purple-100 p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-3 text-purple-700">
            <ShieldCheck className="w-7 h-7" />
            <h2 className="text-xl font-bold">Welcome to Novelist, {tutorialUser.name}</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your reading account is ready. For your privacy and safety, Novelist always opens as a normal
            novel-reading platform.
          </p>
          <div className="bg-purple-50 border border-purple-100 rounded-xl p-4 space-y-2 text-sm text-slate-700">
            <p className="font-semibold text-purple-900">How to access your protected space:</p>
            <ol className="list-decimal list-inside space-y-1.5">
              <li>Open <strong>Account Settings</strong> from the top-right profile menu in the reading app.</li>
              <li>Select <strong>Change Reading Password</strong>.</li>
              <li>Enter your <strong>Secret Access Password</strong> into the current/access password field and submit.</li>
              <li>You will be discreetly redirected to your protected dashboard.</li>
            </ol>
            <p className="text-xs text-slate-500 pt-1">
              You can review this guide anytime inside the protected Settings page.
            </p>
          </div>
          <button
            onClick={() => onAuthenticated(tutorialUser)}
            className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium transition"
          >
            Continue to Novelist Reader
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#faf8f5] via-amber-50/40 to-rose-50/40 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-stone-200/80 p-6 md:p-8">
        <div className="flex items-center justify-center gap-2.5 mb-2">
          <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-sm">
            <BookOpen className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">Novelist</h1>
        </div>
        <p className="text-center text-sm text-stone-500 mb-6">
          Your personal library of stories, chapters, and quiet escapes.
        </p>

        <div className="flex rounded-xl bg-stone-100 p-1 mb-6">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
              mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(''); }}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
              mode === 'register' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Username or Email</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="demo_reader"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-sm transition disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => { setUsername('demo_reader'); setPassword('ReaderPassword123!'); }}
              className="w-full py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-600 text-xs font-medium transition"
            >
              Fill Demo Reader Credentials (Secret: safeplace)
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Full or Preferred Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Confirm</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
            </div>
            <div className="pt-1 border-t border-stone-100">
              <label className="flex items-center gap-1.5 text-xs font-medium text-purple-800 mb-1">
                <Lock className="w-3.5 h-3.5" /> Secret Access Password (for private space)
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  required
                  value={secretPassword}
                  onChange={(e) => setSecretPassword(e.target.value)}
                  placeholder="Choose a private access phrase"
                  className="w-full px-3.5 py-2 rounded-xl border border-purple-200 bg-purple-50/30 text-sm pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="absolute right-2.5 top-2.5 text-stone-400"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Trusted Contact (Optional)</label>
                <input
                  type="text"
                  value={trustedName}
                  onChange={(e) => setTrustedName(e.target.value)}
                  placeholder="Name"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={trustedPhone}
                  onChange={(e) => setTrustedPhone(e.target.value)}
                  placeholder="+6012..."
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-sm transition disabled:opacity-60"
            >
              {loading ? 'Creating account...' : 'Create Reading Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
