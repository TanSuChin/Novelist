import React, { useEffect, useRef, useState } from 'react';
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
  const [notificationsRead, setNotificationsRead] = useState(false);
  const dialogCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogContainerRef = useRef<HTMLDivElement | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (activeNovel || showSettings) {
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
      window.setTimeout(() => dialogCloseBtnRef.current?.focus(), 0);
    } else if (lastFocusedRef.current) {
      lastFocusedRef.current.focus();
      lastFocusedRef.current = null;
    }
  }, [activeNovel, showSettings]);

  useEffect(() => {
    if (!showNotifications) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showNotifications]);

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialogContainerRef.current) return;
    const focusables = dialogContainerRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Disguised password change form
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState('');
  const [pwdSubmitting, setPwdSubmitting] = useState(false);

  const categories = [
    'All',
    'Contemporary Romance',
    'Mystery',
    'Drama',
    'Epistolary',
    'Coming of Age',
    'Historical Fiction',
    'Adventure',
  ];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeNovel) setActiveNovel(null);
        if (showSettings) setShowSettings(false);
        if (showNotifications) setShowNotifications(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNovel, showSettings, showNotifications]);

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
    if (newPwd && newPwd !== confirmNewPwd) {
      setPwdFeedback('New passwords do not match.');
      return;
    }
    setPwdSubmitting(true);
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
    } finally {
      setPwdSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafaf8] text-[#0f172a]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#dbe4f0]">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1e3a8a] text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-[#0f172a]">Novelist</span>
          </div>

          <div className="flex-1 max-w-md relative hidden sm:block">
            <Search className="w-4 h-4 text-[#64748b] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search novels, authors..."
              aria-label="Search novels and authors"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-full bg-[#f3f6fa] border border-[#dbe4f0] text-sm text-[#0f172a]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                onClick={() => {
                  setShowNotifications(!showNotifications);
                  setNotificationsRead(true);
                }}
                className="w-11 h-11 rounded-full hover:bg-[#f3f6fa] text-[#334155] flex items-center justify-center relative transition"
                aria-label="Reading updates"
                aria-expanded={showNotifications}
              >
                <Bell className="w-5 h-5" />
                {!notificationsRead && (
                  <span className="w-2 h-2 bg-[#1d4ed8] rounded-full absolute top-2.5 right-2.5" />
                )}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-lg border border-[#cbd5e1] p-3 text-xs space-y-2 z-40">
                  <p className="font-semibold text-[#0f172a]">Reading Updates</p>
                  <div className="p-2.5 rounded-lg bg-[#f3f6fa] border border-[#e2e8f0]">
                    New chapter released for <strong>The Silent Promise</strong> (Ch. 42).
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#f3f6fa] border border-[#e2e8f0]">
                    <strong>A Thousand Tomorrows</strong> is trending in Drama this week.
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Open account settings"
              className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-full hover:bg-[#f3f6fa] border border-transparent hover:border-[#dbe4f0] text-sm font-medium text-[#334155] transition"
            >
              <User className="w-4 h-4" />
              <span className="hidden md:inline">{user.name}</span>
              <Settings className="w-4 h-4 text-[#64748b]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-7">
        {/* Mobile Search */}
        <div className="sm:hidden relative">
          <Search className="w-4 h-4 text-[#64748b] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search novels, authors..."
            aria-label="Search novels and authors"
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-full bg-white border border-[#cbd5e1] text-sm"
          />
        </div>

        {/* Categories */}
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Book genres">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition ${selectedCategory === cat
                  ? 'bg-[#1e3a8a] text-white'
                  : 'bg-white border border-[#cbd5e1] text-[#334155] hover:bg-[#f3f6fa]'
                }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Featured Banner */}
        <section className="rounded-2xl bg-[#1e3a8a] text-white p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 border border-[#1e40af]">
          <div className="space-y-2 max-w-xl">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight font-reader-serif">The Silent Promise</h1>
            <p className="text-sm text-[#dbeafe] leading-relaxed">
              Featured Pick by Clara Vance — Two estranged childhood friends reunite in a coastal town to fulfill a vow made ten summers ago.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveNovel(NOVELS[0])}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-[#1e3a8a] font-semibold text-sm hover:bg-[#eff6ff] transition shrink-0 tabular-nums"
          >
            Continue Reading (68%)
          </button>
        </section>

        {/* Novel Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between pt-2">
            <h2 className="text-lg font-bold text-[#0f172a]">
              {selectedCategory === 'All' ? 'Popular & Recently Updated' : selectedCategory}
            </h2>
            <span className="text-xs font-medium text-[#475569] tabular-nums">{filteredNovels.length} titles</span>
          </div>
          {filteredNovels.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#dbe4f0] p-8 text-center space-y-3">
              <p className="text-sm text-[#475569]">
                No titles match "{search}". Clear the search or choose another genre.
              </p>
              <button
                type="button"
                onClick={() => { setSearch(''); setSelectedCategory('All'); }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold hover:bg-[#dbeafe] transition"
              >
                Clear search &amp; filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {filteredNovels.map((novel) => (
                <button
                  key={novel.id}
                  type="button"
                  onClick={() => setActiveNovel(novel)}
                  className="group text-left bg-white rounded-xl border border-[#dbe4f0] overflow-hidden hover:border-[#1d4ed8] transition flex flex-col"
                >
                  <div
                    className="relative h-44 p-3.5 flex flex-col justify-between text-white w-full overflow-hidden"
                    style={{ backgroundColor: novel.coverColor }}
                  >
                    <img
                      src={novel.coverImage}
                      alt={`${novel.title} cover`}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/30"
                    />
                    <span className="relative z-10 self-end px-2 py-0.5 rounded-full bg-black/70 text-xs font-semibold flex items-center gap-1 tabular-nums">
                      <Star className="w-3 h-3 fill-current" /> {novel.rating}
                    </span>
                    <p className="relative z-10 font-semibold text-base leading-snug font-reader-serif drop-shadow-xs">
                      {novel.title}
                    </p>
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between space-y-2.5 w-full">
                    <div>
                      <p className="text-xs font-semibold text-[#1e293b] truncate">{novel.author}</p>
                      <p className="text-xs text-[#475569]">{novel.category}</p>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-[#475569] mb-1 tabular-nums">
                        <span>Progress</span>
                        <span>{novel.progress}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden">
                        <div className="h-full bg-[#1d4ed8] rounded-full" style={{ width: `${novel.progress}%` }} />
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Novel Reader Modal */}
      {activeNovel && (
        <div
          className="fixed inset-0 z-50 bg-[#0f172a]/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setActiveNovel(null)}
        >
          <div
            ref={dialogContainerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="novel-modal-title"
            className="bg-white rounded-2xl border border-[#cbd5e1] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl"
            onKeyDown={handleDialogKeyDown}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="novel-modal-title" className="text-xl font-bold text-[#0f172a] font-reader-serif">
                  {activeNovel.title}
                </h2>
                <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                  by {activeNovel.author} • {activeNovel.chapters} Chapters
                </p>
              </div>
              <button
                ref={dialogCloseBtnRef}
                type="button"
                onClick={() => setActiveNovel(null)}
                aria-label="Close novel reader"
                className="w-11 h-11 -mr-2 -mt-2 rounded-xl hover:bg-[#f3f6fa] flex items-center justify-center text-[#334155]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[#334155] leading-relaxed">{activeNovel.description}</p>
            <div className="p-4 rounded-xl bg-[#fafaf8] border border-[#dbe4f0] font-reader-serif text-[#0f172a] text-base leading-relaxed">
              "{activeNovel.sampleExcerpt}"
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveNovel(null)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold transition"
              >
                Close Reader
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Settings Modal (contains Secret Access Mechanism) */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 bg-[#0f172a]/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowSettings(false)}
        >
          <div
            ref={dialogContainerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            className="bg-white rounded-2xl border border-[#cbd5e1] max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl"
            onKeyDown={handleDialogKeyDown}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="settings-modal-title" className="text-lg font-bold text-[#0f172a]">
                Account Settings
              </h2>
              <button
                ref={dialogCloseBtnRef}
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Close account settings"
                className="w-11 h-11 -mr-2 rounded-xl hover:bg-[#f3f6fa] flex items-center justify-center text-[#334155]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] text-sm">
              <p className="font-semibold text-[#0f172a]">{user.name}</p>
              <p className="text-xs text-[#475569]">@{user.username} • Standard Reader</p>
            </div>

            <form onSubmit={handlePasswordChangeSubmit} className="space-y-3 border-t border-[#e2e8f0] pt-4">
              <h3 className="text-sm font-bold text-[#0f172a]">Change Reading Password</h3>
              <div>
                <label htmlFor="decoy-current-pwd" className="block text-xs font-medium text-[#334155] mb-1">
                  Current Password
                </label>
                <input
                  id="decoy-current-pwd"
                  type="password"
                  required
                  autoComplete="off"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
              <div>
                <label htmlFor="decoy-new-pwd" className="block text-xs font-medium text-[#334155] mb-1">
                  New Password
                </label>
                <input
                  id="decoy-new-pwd"
                  type="password"
                  autoComplete="off"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
              <div>
                <label htmlFor="decoy-confirm-pwd" className="block text-xs font-medium text-[#334155] mb-1">
                  Confirm New Password
                </label>
                <input
                  id="decoy-confirm-pwd"
                  type="password"
                  autoComplete="off"
                  value={confirmNewPwd}
                  onChange={(e) => setConfirmNewPwd(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                />
              </div>
              {pwdFeedback && (
                <p role="status" className="text-xs text-[#334155] bg-[#f3f6fa] border border-[#dbe4f0] p-2.5 rounded-lg">
                  {pwdFeedback}
                </p>
              )}
              <button
                type="submit"
                disabled={pwdSubmitting}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold transition disabled:opacity-60"
              >
                {pwdSubmitting ? 'Updating…' : 'Update Password'}
              </button>
            </form>

            <div className="border-t border-[#e2e8f0] pt-3 flex justify-between items-center">
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[44px] px-2 flex items-center gap-1.5 text-xs text-[#475569] hover:text-[#0f172a] hover:underline font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" /> Sign Out
              </button>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="min-h-[44px] px-3 text-xs font-medium text-[#475569] hover:underline"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
