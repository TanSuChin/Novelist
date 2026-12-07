import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { clearSession, getSavedUser, getToken, installRemoteErrorLogger, type UserSession } from './src/api';
import { AuthScreen } from './src/screens/AuthScreen';
import { DecoyScreen } from './src/screens/DecoyScreen';
import { ProtectedTabs } from './src/screens/ProtectedTabs';

type AppView = 'auth' | 'decoy' | 'protected';

export default function App() {
  const [user, setUser] = useState<UserSession | null>(null);
  const [view, setView] = useState<AppView>('auth');

  useEffect(() => {
    installRemoteErrorLogger();
    (async () => {
      const [token, saved] = await Promise.all([getToken(), getSavedUser()]);
      if (token && saved) {
        setUser(saved);
        // Always open on Decoy Reader after restart
        setView('decoy');
      }
    })();
  }, []);

  const handleLogout = async () => {
    await clearSession();
    setUser(null);
    setView('auth');
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer>
        {view === 'auth' || !user ? (
          <AuthScreen
            onAuthenticated={(u) => {
              setUser(u);
              setView('decoy');
            }}
          />
        ) : view === 'protected' ? (
          <ProtectedTabs user={user} onQuickExit={() => setView('decoy')} />
        ) : (
          <DecoyScreen
            user={user}
            onUnlockProtected={() => setView('protected')}
            onLogout={handleLogout}
          />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
