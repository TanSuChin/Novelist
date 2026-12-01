import React, { useState } from 'react';
import { Bell, BookOpen, LogOut, Search, Settings, Star, User, X } from 'lucide-react';
import { apiFetch, setToken } from '../api';
import { NOVELS, type Novel } from '../data/novels';

interface DecoyAppProps {
  user: { user_id: number; name: string; username: string };
  onUnlockProtected: () => void;
  onLogout: () => void;
}

export const DecoyApp: React.FC<DecoyAppProps> = ({ user, onUnlockProtected, onLogout }) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeNovel, setActiveNovel] = useState<Novel | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  // Disguised password change form
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState('');

  const categories = ['All', 'Contemporary Romance', 'Mystery', 'Drama', 'Historical Fiction', 'Adventure'];

  const filteredNovels = NOVELS.filter((n) => {
    const matchesSearch =
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.author.toLowerCase().includes(search.toLowerCase());
    const matchesCat = selectedCategory === 'All' || n.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        setToken(res.token);
        setCurrentPwd('');
        setNewPwd('');
        setConfirmNewPwd('');
        onUnlockProtected();
        return;
      }
      setPwdFeedback(
        res.message || 'Your reading account password could not be updated. Please verify your current password.'
      );
    } catch {
      setPwdFeedback('Unable to update password right now. Please try again later.');
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">Novelist</span>
          </div>

          <div className="flex-1 max-w-md relative hidden sm:block">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search novels, authors..."
              className="w-full pl-10 pr-4 py-2 rounded-full bg-stone-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="p-2 rounded-full hover:bg-stone-100 text-stone-600 relative"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                <span className="w-2 h-2 bg-amber-500 rounded-full absolute top-2 right-2" />
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-lg border border-stone-200 p-3 text-xs space-y-2 z-40">
                  <p className="font-semibold text-stone-800">Reading Updates</p>
                  <div className="p-2 rounded-lg bg-stone-50">
                    New chapter released for <strong>The Silent Promise</strong> (Ch. 42).
                  </div>
                  <div className="p-2 rounded-lg bg-stone-50">
                    <strong>A Thousand Tomorrows</strong> is trending in Drama this week.
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full hover:bg-stone-100 text-sm font-medium text-stone-700"
            >
              <User className="w-4 h-4" />
              <span className="hidden md:inline">{user.name}</span>
              <Settings className="w-4 h-4 text-stone-400" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-8">
        {/* Mobile Search */}
        <div className="sm:hidden relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search novels, authors..."
            className="w-full pl-10 pr-4 py-2 rounded-full bg-white border border-stone-200 text-sm"
          />
        </div>

        {/* Categories */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                selectedCategory === cat
                  ? 'bg-amber-600 text-white'
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Featured Banner */}
        <section className="rounded-2xl bg-gradient-to-r from-amber-700 via-amber-600 to-rose-500 text-white p-6 md:p-8 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-medium">
              Featured Pick
            </span>
            <h2 className="text-2xl md:text-3xl font-bold">The Silent Promise</h2>
            <p className="text-sm text-amber-50">
              By Clara Vance • Two estranged childhood friends reunite in a coastal town to fulfill a vow made ten summers ago.
            </p>
          </div>
          <button
            onClick={() => setActiveNovel(NOVELS[0])}
            className="px-5 py-2.5 rounded-xl bg-white text-amber-800 font-semibold text-sm hover:bg-amber-50 transition shrink-0"
          >
            Continue Reading (68%)
          </button>
        </section>

        {/* Novel Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-stone-900">
              {selectedCategory === 'All' ? 'Popular & Recently Updated' : selectedCategory}
            </h3>
            <span className="text-xs text-stone-500">{filteredNovels.length} titles</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {filteredNovels.map((novel) => (
              <div
                key={novel.id}
                onClick={() => setActiveNovel(novel)}
                className="group cursor-pointer bg-white rounded-xl border border-stone-200/80 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col"
              >
                <div className={`h-40 bg-gradient-to-br ${novel.gradient} p-3 flex flex-col justify-between text-white`}>
                  <span className="self-end px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-medium flex items-center gap-1">
                    <Star className="w-3 h-3 fill-current" /> {novel.rating}
                  </span>
                  <p className="font-bold text-sm leading-tight drop-shadow">{novel.title}</p>
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <p className="text-xs font-medium text-stone-700 truncate">{novel.author}</p>
                    <p className="text-[11px] text-stone-400">{novel.category}</p>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] text-stone-500 mb-1">
                      <span>Progress</span>
                      <span>{novel.progress}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${novel.progress}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Novel Reader Modal */}
      {activeNovel && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl font-bold text-stone-900">{activeNovel.title}</h3>
                <p className="text-xs text-stone-500">
                  by {activeNovel.author} • {activeNovel.chapters} Chapters
                </p>
              </div>
              <button onClick={() => setActiveNovel(null)} className="p-1 rounded-lg hover:bg-stone-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-stone-600">{activeNovel.description}</p>
            <div className="p-4 rounded-xl bg-[#faf8f5] border border-stone-200 font-serif text-stone-800 text-sm leading-relaxed">
              "{activeNovel.sampleExcerpt}"
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setActiveNovel(null)}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium"
              >
                Close Reader
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Settings Modal (contains Secret Access Mechanism) */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-stone-900">Account Settings</h3>
              <button onClick={() => setShowSettings(false)} className="p-1 rounded-lg hover:bg-stone-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-sm">
              <p className="font-medium text-stone-800">{user.name}</p>
              <p className="text-xs text-stone-500">@{user.username} • Standard Reader</p>
            </div>

            <form onSubmit={handlePasswordChangeSubmit} className="space-y-3 border-t border-stone-100 pt-4">
              <p className="text-sm font-semibold text-stone-800">Change Reading Password</p>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">New Password</label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm"
                />
              </div>
              {pwdFeedback && <p className="text-xs text-stone-600 bg-stone-100 p-2.5 rounded-lg">{pwdFeedback}</p>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition"
              >
                Update Password
              </button>
            </form>

            <div className="border-t border-stone-100 pt-3 flex justify-between items-center">
              <button
                onClick={onLogout}
                className="flex items-center gap-1.5 text-xs text-rose-600 hover:underline font-medium"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
              <button onClick={() => setShowSettings(false)} className="text-xs text-stone-500 hover:underline">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
