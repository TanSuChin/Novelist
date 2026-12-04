import { Suspense, lazy, useEffect, useState } from 'react';
import { clearSession, getToken } from './api';
import { AuthView } from './components/AuthView';

const DecoyApp = lazy(() =>
  import('./components/DecoyApp').then((m) => ({ default: m.DecoyApp }))
);
const ProtectedApp = lazy(() =>
  import('./components/ProtectedApp').then((m) => ({ default: m.ProtectedApp }))
);

type AppView = 'auth' | 'decoy' | 'protected';

function ViewLoadingFallback({ variant }: { variant: 'decoy' | 'protected' }) {
  const isDecoy = variant === 'decoy';
  return (
    <div
      className={`min-h-screen flex items-center justify-center p-6 ${
        isDecoy ? 'bg-[#fafaf8]' : 'bg-[#f3f6fa]'
      }`}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white border border-[#dbe4f0] p-6 text-center space-y-2">
        <div className="w-8 h-8 rounded-full border-2 border-[#dbe4f0] border-t-[#1d4ed8] animate-spin mx-auto" />
        <p className="text-sm font-medium text-[#475569]">
          {isDecoy ? 'Loading library…' : 'Opening workspace…'}
        </p>
      </div>
    </div>
  );
}

function readSavedUser(): { user_id: number; name: string; username: string } | null {
  try {
    const raw = localStorage.getItem('novelist_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem('novelist_user');
    return null;
  }
}

export function App() {
  const initialUser = readSavedUser();
  const [user, setUser] = useState<{ user_id: number; name: string; username: string } | null>(initialUser);
  const [view, setView] = useState<AppView>(getToken() && initialUser ? 'decoy' : 'auth');

  const handleAuthenticated = (u: { user_id: number; name: string; username: string }) => {
    setUser(u);
    setView('decoy');
  };

  const handleLogout = () => {
    clearSession();
    setUser(null);
    setView('auth');
  };

  useEffect(() => {
    const onUnauthorized = () => {
      clearSession();
      setUser(null);
      setView('auth');
    };
    window.addEventListener('novelist:unauthorized', onUnauthorized);
    return () => window.removeEventListener('novelist:unauthorized', onUnauthorized);
  }, []);

  if (view === 'auth' || !user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  if (view === 'protected') {
    return (
      <Suspense fallback={<ViewLoadingFallback variant="protected" />}>
        <ProtectedApp user={user} onQuickExit={() => setView('decoy')} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<ViewLoadingFallback variant="decoy" />}>
      <DecoyApp
        user={user}
        onUnlockProtected={() => setView('protected')}
        onLogout={handleLogout}
      />
    </Suspense>
  );
}

export default App;
