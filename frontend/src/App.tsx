import { useState } from 'react';
import { clearSession, getToken } from './api';
import { AuthView } from './components/AuthView';
import { DecoyApp } from './components/DecoyApp';
import { ProtectedApp } from './components/ProtectedApp';

type AppView = 'auth' | 'decoy' | 'protected';

export function App() {
  const savedUserRaw = localStorage.getItem('novelist_user');
  const initialUser = savedUserRaw ? JSON.parse(savedUserRaw) : null;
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

  if (view === 'auth' || !user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  if (view === 'protected') {
    return <ProtectedApp user={user} onQuickExit={() => setView('decoy')} />;
  }

  return (
    <DecoyApp
      user={user}
      onUnlockProtected={() => setView('protected')}
      onLogout={handleLogout}
    />
  );
}

export default App;
