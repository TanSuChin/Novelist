import React, { useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookOpen, LogOut, Search, Settings, Star, X } from 'lucide-react-native';
import { apiFetch, setToken, type UserSession } from '../api';
import { NOVELS, type Novel } from '../data';

interface DecoyScreenProps {
  user: UserSession;
  onUnlockProtected: () => void;
  onLogout: () => void;
}

export const DecoyScreen: React.FC<DecoyScreenProps> = ({ user, onUnlockProtected, onLogout }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [activeNovel, setActiveNovel] = useState<Novel | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState('');

  const categories = ['All', 'Romance', 'Mystery', 'Drama', 'Historical', 'Adventure'];

  const filtered = NOVELS.filter((n) => {
    const matchSearch =
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.author.toLowerCase().includes(search.toLowerCase());
    const matchCat = category === 'All' || n.category === category;
    return matchSearch && matchCat;
  });

  const handlePasswordSubmit = async () => {
    setPwdFeedback('');
    try {
      const res = await apiFetch<{ unlocked: boolean; token?: string; message?: string }>(
        '/api/auth/unlock-protected',
        {
          method: 'POST',
          body: JSON.stringify({ candidate_password: currentPwd }),
        }
      );
      if (res.unlocked && res.token) {
        await setToken(res.token);
        setCurrentPwd('');
        setNewPwd('');
        setConfirmPwd('');
        setShowSettings(false);
        onUnlockProtected();
        return;
      }
      setPwdFeedback(res.message || 'Could not update password. Please verify your current password.');
    } catch {
      setPwdFeedback('Unable to update password right now.');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <BookOpen size={18} color="#fff" />
          </View>
          <Text style={styles.brandText}>Novelist</Text>
        </View>
        <TouchableOpacity style={styles.settingsBtn} onPress={() => setShowSettings(true)}>
          <Text style={styles.userName}>{user.name.split(' ')[0]}</Text>
          <Settings size={18} color="#57534e" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Search size={16} color="#a8a29e" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search novels or authors..."
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Categories */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {categories.map((cat) => (
          <TouchableOpacity
            key={cat}
            onPress={() => setCategory(cat)}
            style={[styles.catPill, category === cat && styles.catPillActive]}
          >
            <Text style={[styles.catText, category === cat && styles.catTextActive]}>{cat}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Novel List */}
      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={{ gap: 12 }}
        ListHeaderComponent={
          <View style={styles.featuredBanner}>
            <Text style={styles.featuredTitle}>The Silent Promise</Text>
            <Text style={styles.featuredDesc}>
              Featured Pick by Clara Vance — Two estranged childhood friends reunite in a coastal town.
            </Text>
            <TouchableOpacity style={styles.featuredBtn} onPress={() => setActiveNovel(NOVELS[0])}>
              <Text style={styles.featuredBtnText}>Continue Reading (68%)</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.novelCard} onPress={() => setActiveNovel(item)}>
            <View style={styles.cover}>
              <Image source={item.coverImage} style={styles.coverImage} resizeMode="cover" />
              <View style={styles.ratingBadge}>
                <Star size={10} color="#fff" fill="#fff" />
                <Text style={styles.ratingText}>{item.rating}</Text>
              </View>
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.author} numberOfLines={1}>{item.author}</Text>
              <Text style={styles.catLabel}>{item.category}</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${item.progress}%` }]} />
              </View>
              <Text style={styles.progressText}>{item.progress}% read</Text>
            </View>
          </TouchableOpacity>
        )}
      />

      {/* Novel Reader Modal */}
      <Modal visible={!!activeNovel} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{activeNovel?.title}</Text>
              <TouchableOpacity onPress={() => setActiveNovel(null)}>
                <X size={20} color="#57534e" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalMeta}>
              by {activeNovel?.author} • {activeNovel?.chapters} Chapters
            </Text>
            <Text style={styles.modalDesc}>{activeNovel?.description}</Text>
            <View style={styles.excerptBox}>
              <Text style={styles.excerptText}>"{activeNovel?.sampleExcerpt}"</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setActiveNovel(null)}>
              <Text style={styles.closeBtnText}>Close Reader</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Account Settings Modal (Secret Access) */}
      <Modal visible={showSettings} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Account Settings</Text>
              <TouchableOpacity onPress={() => setShowSettings(false)}>
                <X size={20} color="#57534e" />
              </TouchableOpacity>
            </View>
            <View style={styles.profileBox}>
              <Text style={styles.profileName}>{user.name}</Text>
              <Text style={styles.profileUser}>@{user.username} • Standard Reader</Text>
            </View>
            <Text style={styles.sectionTitle}>Change Reading Password</Text>
            <TextInput
              style={styles.input}
              placeholder="Current Password"
              secureTextEntry
              value={currentPwd}
              onChangeText={setCurrentPwd}
            />
            <TextInput
              style={styles.input}
              placeholder="New Password"
              secureTextEntry
              value={newPwd}
              onChangeText={setNewPwd}
            />
            <TextInput
              style={styles.input}
              placeholder="Confirm New Password"
              secureTextEntry
              value={confirmPwd}
              onChangeText={setConfirmPwd}
            />
            {pwdFeedback ? <Text style={styles.feedback}>{pwdFeedback}</Text> : null}
            <TouchableOpacity style={styles.closeBtn} onPress={handlePasswordSubmit}>
              <Text style={styles.closeBtnText}>Update Password</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
              <LogOut size={14} color="#e11d48" />
              <Text style={styles.logoutText}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fafaf8' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#dbe4f0' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#1e3a8a', alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  settingsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: '#f3f6fa' },
  userName: { fontSize: 13, fontWeight: '600', color: '#334155' },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#fff', borderRadius: 24, borderWidth: 1, borderColor: '#cbd5e1' },
  searchInput: { flex: 1, fontSize: 14 },
  catRow: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  catPill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', height: 32, justifyContent: 'center' },
  catPillActive: { backgroundColor: '#1e3a8a', borderColor: '#1e3a8a' },
  catText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  catTextActive: { color: '#fff' },
  grid: { padding: 16, gap: 12 },
  featuredBanner: { backgroundColor: '#1e3a8a', borderRadius: 18, padding: 18, gap: 8, marginBottom: 4 },
  featuredTitle: { fontSize: 20, fontWeight: '700', color: '#ffffff' },
  featuredDesc: { fontSize: 12, color: '#dbeafe', lineHeight: 18 },
  featuredBtn: { backgroundColor: '#ffffff', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignSelf: 'flex-start', marginTop: 4 },
  featuredBtnText: { color: '#1e3a8a', fontSize: 12, fontWeight: '700' },
  novelCard: { flex: 1, backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#dbe4f0' },
  cover: { height: 170, position: 'relative', backgroundColor: '#f3f6fa' },
  coverImage: { width: '100%', height: '100%' },
  ratingBadge: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(15,23,42,0.72)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 },
  ratingText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  coverTitle: { color: '#fff', fontWeight: '700', fontSize: 14 },
  cardBody: { padding: 10, gap: 4 },
  author: { fontSize: 12, fontWeight: '600', color: '#1e293b' },
  catLabel: { fontSize: 11, color: '#475569' },
  progressTrack: { height: 5, backgroundColor: '#e2e8f0', borderRadius: 4, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: '100%', backgroundColor: '#1d4ed8' },
  progressText: { fontSize: 10, color: '#475569' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 10 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  modalMeta: { fontSize: 12, color: '#475569' },
  modalDesc: { fontSize: 14, color: '#334155', lineHeight: 20 },
  excerptBox: { backgroundColor: '#fafaf8', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#dbe4f0' },
  excerptText: { fontSize: 13, fontStyle: 'italic', color: '#0f172a', lineHeight: 20 },
  closeBtn: { backgroundColor: '#1d4ed8', borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  closeBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  profileBox: { backgroundColor: '#f3f6fa', padding: 12, borderRadius: 12 },
  profileName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  profileUser: { fontSize: 12, color: '#475569' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  feedback: { fontSize: 12, color: '#334155', backgroundColor: '#f3f6fa', padding: 10, borderRadius: 8 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 8 },
  logoutText: { color: '#be123c', fontSize: 13, fontWeight: '600' },
});
