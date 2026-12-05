import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookOpen, ShieldCheck } from 'lucide-react-native';
import { apiFetch, saveUser, setToken, type UserSession } from '../api';

interface AuthScreenProps {
  onAuthenticated: (user: UserSession) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [secretPassword, setSecretPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [tutorialUser, setTutorialUser] = useState<UserSession | null>(null);

  const handleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      await setToken(res.token);
      await saveUser(res.user);
      onAuthenticated(res.user);
    } catch (e: any) {
      setError(e.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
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
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          username,
          password,
          secret_access_password: secretPassword,
        }),
      });
      await setToken(res.token);
      await saveUser(res.user);
      setTutorialUser(res.user);
    } catch (e: any) {
      setError(e.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  if (tutorialUser) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.card}>
            <View style={styles.row}>
              <ShieldCheck size={28} color="#1e3a8a" />
              <Text style={styles.title}>Welcome, {tutorialUser.name}</Text>
            </View>
            <Text style={styles.body}>
              Your reading account is ready. Novelist always opens as a normal novel-reading app.
            </Text>
            <View style={styles.guideBox}>
              <Text style={styles.guideTitle}>How to access your protected space:</Text>
              <Text style={styles.guideText}>1. Tap Settings in the top-right of the reader.</Text>
              <Text style={styles.guideText}>2. Open "Change Reading Password".</Text>
              <Text style={styles.guideText}>3. Enter your Secret Access Password in Current Password and submit.</Text>
            </View>
            <TouchableOpacity style={styles.purpleBtn} onPress={() => onAuthenticated(tutorialUser)}>
              <Text style={styles.btnText}>Continue to Novelist Reader</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.brand}>
              <View style={styles.logoBox}>
                <BookOpen size={22} color="#ffffff" />
              </View>
              <Text style={styles.brandTitle}>Novelist</Text>
            </View>
            <Text style={styles.subtitle}>Your personal library of stories and quiet escapes.</Text>

            <View style={styles.tabs}>
              <TouchableOpacity
                style={[styles.tab, mode === 'login' && styles.tabActive]}
                onPress={() => { setMode('login'); setError(''); }}
              >
                <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tab, mode === 'register' && styles.tabActive]}
                onPress={() => { setMode('register'); setError(''); }}
              >
                <Text style={[styles.tabText, mode === 'register' && styles.tabTextActive]}>Create Account</Text>
              </TouchableOpacity>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            {mode === 'login' ? (
              <View style={styles.form}>
                <TextInput
                  style={styles.input}
                  placeholder="Username or Email"
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                />
                <TextInput
                  style={styles.input}
                  placeholder="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />
                <TouchableOpacity style={styles.amberBtn} onPress={handleLogin} disabled={loading}>
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Sign In</Text>}
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.demoBtn}
                  onPress={() => { setUsername('demo_reader'); setPassword('ReaderPassword123!'); }}
                >
                  <Text style={styles.demoBtnText}>Fill Demo Reader (Secret: safeplace)</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.form}>
                <TextInput style={styles.input} placeholder="Full or Preferred Name" value={name} onChangeText={setName} />
                <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
                <TextInput style={styles.input} placeholder="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
                <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
                <TextInput style={styles.input} placeholder="Confirm Password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry />
                <TextInput
                  style={[styles.input, { borderColor: '#bfdbfe', backgroundColor: '#eff6ff' }]}
                  placeholder="Account PIN (4+ chars, different from password)"
                  value={secretPassword}
                  onChangeText={setSecretPassword}
                  secureTextEntry
                />
                <TouchableOpacity style={styles.amberBtn} onPress={handleRegister} disabled={loading}>
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create Reading Account</Text>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fafaf8' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 24, borderWidth: 1, borderColor: '#dbe4f0' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 6 },
  logoBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#1e3a8a', alignItems: 'center', justifyContent: 'center' },
  brandTitle: { fontSize: 24, fontWeight: '700', color: '#0f172a' },
  subtitle: { textAlign: 'center', fontSize: 13, color: '#475569', marginBottom: 20 },
  tabs: { flexDirection: 'row', backgroundColor: '#f3f6fa', borderRadius: 12, padding: 4, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#ffffff' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  tabTextActive: { color: '#0f172a' },
  form: { gap: 12 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, backgroundColor: '#fff' },
  amberBtn: { backgroundColor: '#1d4ed8', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  purpleBtn: { backgroundColor: '#1d4ed8', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  btnText: { color: '#ffffff', fontWeight: '600', fontSize: 14 },
  demoBtn: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  demoBtnText: { color: '#1e3a8a', fontSize: 12, fontWeight: '600' },
  errorText: { color: '#be123c', backgroundColor: '#fff1f2', padding: 10, borderRadius: 10, fontSize: 13, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '700', color: '#0f172a' },
  body: { fontSize: 14, color: '#475569', lineHeight: 20, marginBottom: 12 },
  guideBox: { backgroundColor: '#f3f6fa', borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: '#dbe4f0' },
  guideTitle: { fontWeight: '700', color: '#1e3a8a', fontSize: 13, marginBottom: 4 },
  guideText: { fontSize: 13, color: '#334155' },
});
