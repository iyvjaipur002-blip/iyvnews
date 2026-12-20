import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  Film,
  Heart,
  MapPin,
  Newspaper,
  Share2,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CATEGORY_LABELS, MEDIA_LABELS, UI_TEXT } from '../i18n/translations';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeSafeUrl,
  sanitizeText,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { Language, Story, StoryMediaType, UserPublic } from '../types/portal';
import { EditorialImage } from './EditorialImage';
import { MediaUploadField } from './MediaUploadField';

export type ProfileDirectoryFilter = 'all' | 'editor' | 'reporter';

interface ProfileDirectoryViewProps {
  language: Language;
  user: User | null;
  currentProfile: UserPublic | null;
  profiles: UserPublic[];
  stories: Story[];
  selectedProfileId: string | null;
  selectedAuthorFallbackName?: string | null;
  initialFilter?: ProfileDirectoryFilter;
  onSelectProfile: (profileId: string | null, filter?: ProfileDirectoryFilter) => void;
  onSelectStory: (story: Story) => void;
  onProfileUpdated: () => Promise<void>;
  onBackToPortal: () => void;
}

function isEditorRole(role: UserPublic['role']): boolean {
  return role === 'admin' || role === 'moderator';
}

function getRoleBadgeLabel(role: UserPublic['role']): string {
  if (role === 'admin') return 'मुख्य संपादक (Chief Editor)';
  if (role === 'moderator') return 'संपादक (Editor)';
  if (role === 'reporter') return 'मान्यता प्राप्त पत्रकार (Reporter)';
  return 'लेखक / संवाददाता';
}

function getAvatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'प';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`.toUpperCase();
}

export const ProfileDirectoryView: React.FC<ProfileDirectoryViewProps> = ({
  language,
  user,
  currentProfile,
  profiles,
  stories,
  selectedProfileId,
  selectedAuthorFallbackName = null,
  initialFilter = 'all',
  onSelectProfile,
  onSelectStory,
  onProfileUpdated,
  onBackToPortal,
}) => {
  const t = UI_TEXT[language];
  const [filter, setFilter] = useState<ProfileDirectoryFilter>(initialFilter);
  const [storyFilter, setStoryFilter] = useState<'all' | StoryMediaType>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    photoUrl: '',
    city: '',
    beat: '',
    bio: '',
  });

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const isRootAdmin =
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  // Deduplicate profiles cleanly and ensure current approved profile / editors are listed
  const mergedProfiles = useMemo(() => {
    const map = new Map<string, UserPublic>();
    profiles.forEach((p) => {
      if (p?.uid) map.set(p.uid, p);
    });
    if (
      currentProfile?.uid &&
      !map.has(currentProfile.uid) &&
      (currentProfile.reporterStatus === 'approved' ||
        isEditorRole(currentProfile.role) ||
        selectedProfileId === currentProfile.uid)
    ) {
      map.set(currentProfile.uid, currentProfile);
    }
    return Array.from(map.values()).sort((a, b) => {
      const rank = (r: UserPublic['role']) =>
        r === 'admin' ? 0 : r === 'moderator' ? 1 : r === 'reporter' ? 2 : 3;
      const diff = rank(a.role) - rank(b.role);
      if (diff !== 0) return diff;
      return a.displayName.localeCompare(b.displayName, 'hi');
    });
  }, [profiles, currentProfile, selectedProfileId]);

  const editorProfiles = useMemo(
    () => mergedProfiles.filter((p) => isEditorRole(p.role)),
    [mergedProfiles]
  );

  const reporterProfiles = useMemo(
    () => mergedProfiles.filter((p) => !isEditorRole(p.role)),
    [mergedProfiles]
  );

  // Story stats lookup by authorId and authorName fallback
  const statsByProfile = useMemo(() => {
    const map = new Map<
      string,
      { count: number; videoCount: number; views: number; likes: number; stories: Story[] }
    >();
    const addStory = (key: string, s: Story) => {
      const existing = map.get(key) || {
        count: 0,
        videoCount: 0,
        views: 0,
        likes: 0,
        stories: [],
      };
      if (!existing.stories.some((item) => item.id === s.id)) {
        existing.count += 1;
        if (s.mediaType === 'video') existing.videoCount += 1;
        existing.views += s.viewCount || 0;
        existing.likes += s.likeCount || 0;
        existing.stories.push(s);
        map.set(key, existing);
      }
    };

    stories.forEach((s) => {
      if (s.authorId) addStory(s.authorId, s);
    });
    return map;
  }, [stories]);

  // Resolve active selected profile (real Firestore doc OR fallback author from published story)
  const resolvedSelection = useMemo<{ profile: UserPublic; isFallback: boolean } | null>(() => {
    if (!selectedProfileId) return null;
    const found = mergedProfiles.find((p) => p.uid === selectedProfileId);
    if (found) return { profile: found, isFallback: false };

    const matchingStories = stories.filter(
      (s) =>
        s.authorId === selectedProfileId ||
        (selectedAuthorFallbackName &&
          s.authorName.toLowerCase() === selectedAuthorFallbackName.toLowerCase())
    );
    if (matchingStories.length > 0) {
      const first = matchingStories[0];
      return {
        profile: {
          uid: first.authorId || selectedProfileId,
          displayName: selectedAuthorFallbackName || first.authorName,
          photoUrl: '',
          role: 'reporter',
          reporterStatus: 'approved',
          city: first.authorCity || 'भारत',
          beat: 'संवाददाता डेस्क',
          bio: `${first.authorName} इंडियाज़ यूथ वॉइस न्यूज़ वेब पोर्टल के लिए ${
            first.authorCity || 'विभिन्न क्षेत्रों'
          } से ग्राउंड रिपोर्टिंग और समाचार लेखन करते हैं।`,
        },
        isFallback: true,
      };
    }

    if (selectedAuthorFallbackName) {
      return {
        profile: {
          uid: selectedProfileId,
          displayName: selectedAuthorFallbackName,
          photoUrl: '',
          role: 'reporter',
          reporterStatus: 'approved',
          city: 'भारत',
          beat: 'युवा संवाददाता',
          bio: 'इंडियाज़ यूथ वॉइस न्यूज़ पोर्टल के लिए फील्ड रिपोर्टिंग।',
        },
        isFallback: true,
      };
    }

    return null;
  }, [selectedProfileId, selectedAuthorFallbackName, mergedProfiles, stories]);

  const activeProfile = resolvedSelection?.profile || null;
  const isFallbackProfile = resolvedSelection?.isFallback || false;
  const activeIsEditor = activeProfile ? isEditorRole(activeProfile.role) : false;

  const canEditActive =
    Boolean(activeProfile) &&
    !isFallbackProfile &&
    Boolean(user?.emailVerified) &&
    (user?.uid === activeProfile?.uid || isRootAdmin);

  const activeStories = useMemo(() => {
    if (!activeProfile) return [];
    const matched = stories.filter(
      (s) =>
        s.authorId === activeProfile.uid ||
        (isFallbackProfile &&
          s.authorName.toLowerCase() === activeProfile.displayName.toLowerCase())
    );
    if (storyFilter === 'all') return matched;
    return matched.filter((s) => s.mediaType === storyFilter);
  }, [activeProfile, isFallbackProfile, stories, storyFilter]);

  const activeMetrics = useMemo(() => {
    if (!activeProfile) return { count: 0, videoCount: 0, views: 0, likes: 0 };
    const allMatched = stories.filter(
      (s) =>
        s.authorId === activeProfile.uid ||
        (isFallbackProfile &&
          s.authorName.toLowerCase() === activeProfile.displayName.toLowerCase())
    );
    return allMatched.reduce(
      (acc, s) => ({
        count: acc.count + 1,
        videoCount: acc.videoCount + (s.mediaType === 'video' ? 1 : 0),
        views: acc.views + (s.viewCount || 0),
        likes: acc.likes + (s.likeCount || 0),
      }),
      { count: 0, videoCount: 0, views: 0, likes: 0 }
    );
  }, [activeProfile, isFallbackProfile, stories]);

  useEffect(() => {
    setIsEditing(false);
    setNotice(null);
    setStoryFilter('all');
    if (activeProfile) {
      setEditForm({
        displayName: activeProfile.displayName || '',
        photoUrl: activeProfile.photoUrl || '',
        city: activeProfile.city || '',
        beat: activeProfile.beat || '',
        bio: activeProfile.bio || '',
      });
    }
  }, [activeProfile?.uid]);

  const handleShareProfile = async (uid: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('profile', uid);
    url.searchParams.delete('story');
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedId(uid);
      window.setTimeout(() => setCopiedId((prev) => (prev === uid ? null : prev)), 2500);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !canEditActive || saving) return;
    if (uploadingPhoto) {
      setNotice({ type: 'error', text: 'कृपया फ़ोटो अपलोड पूरा होने दें, फिर सहेजें।' });
      return;
    }

    const cleanName = sanitizeText(editForm.displayName, VALIDATION_LIMITS.displayNameMax);
    if (!cleanName) {
      setNotice({ type: 'error', text: 'प्रोफ़ाइल नाम आवश्यक है।' });
      return;
    }

    const cleanPhoto = sanitizeSafeUrl(editForm.photoUrl, VALIDATION_LIMITS.photoUrlMax);
    if (editForm.photoUrl.trim() && !cleanPhoto) {
      setNotice({
        type: 'error',
        text: 'कृपया मान्य https:// फ़ोटो लिंक डालें या नीचे से नई फ़ोटो अपलोड करें।',
      });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      await updateDoc(doc(db, 'users_public', activeProfile.uid), {
        displayName: cleanName,
        photoUrl: cleanPhoto,
        city: sanitizeText(editForm.city, VALIDATION_LIMITS.cityMax),
        beat: sanitizeText(editForm.beat, VALIDATION_LIMITS.beatMax),
        bio: sanitizeText(editForm.bio, VALIDATION_LIMITS.bioMax),
        updatedAt: serverTimestamp(),
      });
      await onProfileUpdated();
      setIsEditing(false);
      setNotice({ type: 'success', text: 'प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई।' });
    } catch (error) {
      setNotice({ type: 'error', text: 'प्रोफ़ाइल अपडेट नहीं हो सकी। कृपया पुनः प्रयास करें।' });
      handleFirestoreError(error, OperationType.UPDATE, `users_public/${activeProfile.uid}`);
    } finally {
      setSaving(false);
    }
  };

  // ---------------- SINGLE PROFILE PAGE (EDITOR OR REPORTER) ----------------
  if (activeProfile) {
    const safeAvatar = sanitizeSafeUrl(activeProfile.photoUrl, VALIDATION_LIMITS.photoUrlMax);
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Top Breadcrumb Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectProfile(null, filter)}
            className="inline-flex items-center gap-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            सभी संपादक व पत्रकार देखें
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canEditActive && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setEditForm({
                    displayName: activeProfile.displayName || '',
                    photoUrl: activeProfile.photoUrl || '',
                    city: activeProfile.city || '',
                    beat: activeProfile.beat || '',
                    bio: activeProfile.bio || '',
                  });
                  setIsEditing(true);
                  setNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-stone-300 text-zinc-800 hover:bg-stone-100 rounded-lg cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                प्रोफ़ाइल संपादित करें
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleShareProfile(activeProfile.uid)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 text-zinc-700 hover:bg-stone-100 rounded-lg cursor-pointer"
            >
              {copiedId === activeProfile.uid ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  लिंक कॉपी हुआ
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  प्रोफ़ाइल शेयर करें
                </>
              )}
            </button>
          </div>
        </div>

        {/* Distinct Editor vs Reporter Hero Card */}
        <section
          className={`rounded-2xl overflow-hidden border ${
            activeIsEditor
              ? 'bg-zinc-900 text-white border-zinc-800'
              : 'bg-white text-zinc-900 border-stone-200'
          }`}
        >
          <div className="p-6 sm:p-10 flex flex-col md:flex-row gap-8 items-start md:items-center">
            <div
              className={`w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center text-3xl font-serif font-semibold border ${
                activeIsEditor
                  ? 'bg-zinc-800 text-orange-300 border-zinc-700'
                  : 'bg-orange-50 text-orange-800 border-orange-200'
              }`}
            >
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={activeProfile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                getAvatarInitials(activeProfile.displayName)
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    activeIsEditor ? 'text-orange-400' : 'text-orange-700'
                  }`}
                >
                  {activeIsEditor ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <UserCheck className="w-4 h-4" />
                  )}
                  {getRoleBadgeLabel(activeProfile.role)}
                </span>
                <span aria-hidden="true" className={activeIsEditor ? 'text-zinc-600' : 'text-stone-300'}>
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-1 ${
                    activeIsEditor ? 'text-zinc-300' : 'text-zinc-600'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {activeProfile.city || 'भारत'}
                </span>
                {activeProfile.beat && (
                  <>
                    <span
                      aria-hidden="true"
                      className={activeIsEditor ? 'text-zinc-600' : 'text-stone-300'}
                    >
                      ·
                    </span>
                    <span className={activeIsEditor ? 'text-zinc-300' : 'text-zinc-600'}>
                      बीट: {activeProfile.beat}
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
                {activeProfile.displayName}
              </h1>

              <p
                className={`text-sm sm:text-base leading-relaxed max-w-2xl ${
                  activeIsEditor ? 'text-zinc-300' : 'text-zinc-600'
                }`}
              >
                {activeProfile.bio ||
                  (activeIsEditor
                    ? 'इंडियाज़ यूथ वॉइस न्यूज़ वेब पोर्टल के संपादकीय नेतृत्व का हिस्सा — समाचार सत्यापन, प्रकाशन मानकों और युवा पत्रकारों के मार्गदर्शन के लिए समर्पित।'
                    : 'इंडियाज़ यूथ वॉइस न्यूज़ वेब पोर्टल के लिए स्थानीय मुद्दों, कैंपस समाचार और जनहित से जुड़ी फील्ड रिपोर्टिंग।')}
              </p>
            </div>
          </div>

          {/* KPI Strip */}
          <div
            className={`grid grid-cols-2 sm:grid-cols-4 border-t divide-x ${
              activeIsEditor
                ? 'bg-zinc-950/50 border-zinc-800 divide-zinc-800'
                : 'bg-[#FAF8F5] border-stone-200 divide-stone-200'
            }`}
          >
            <div className="p-4 sm:p-5">
              <p
                className={`text-xs mb-1 ${activeIsEditor ? 'text-zinc-400' : 'text-zinc-500'}`}
              >
                प्रकाशित समाचार
              </p>
              <p className="font-mono text-2xl font-semibold tabular-nums">{activeMetrics.count}</p>
            </div>
            <div className="p-4 sm:p-5">
              <p
                className={`text-xs mb-1 ${activeIsEditor ? 'text-zinc-400' : 'text-zinc-500'}`}
              >
                वीडियो रिपोर्ट
              </p>
              <p className="font-mono text-2xl font-semibold tabular-nums">
                {activeMetrics.videoCount}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p
                className={`text-xs mb-1 ${activeIsEditor ? 'text-zinc-400' : 'text-zinc-500'}`}
              >
                कुल पाठक
              </p>
              <p className="font-mono text-2xl font-semibold tabular-nums">
                {activeMetrics.views.toLocaleString()}
              </p>
            </div>
            <div className="p-4 sm:p-5">
              <p
                className={`text-xs mb-1 ${activeIsEditor ? 'text-zinc-400' : 'text-zinc-500'}`}
              >
                कुल सराहना
              </p>
              <p className="font-mono text-2xl font-semibold tabular-nums">
                {activeMetrics.likes.toLocaleString()}
              </p>
            </div>
          </div>
        </section>

        {notice && (
          <div
            className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between gap-3 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {notice.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {notice.text}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Inline Self / Admin Profile Editor */}
        {isEditing && canEditActive && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-stone-300 rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h2 className="font-serif text-xl font-semibold text-zinc-900">
                {activeIsEditor ? 'संपादक प्रोफ़ाइल अपडेट करें' : 'पत्रकार प्रोफ़ाइल अपडेट करें'}
              </h2>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  पूरा नाम / बायलाइन *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.displayNameMax}
                  value={editForm.displayName}
                  onChange={(e) => setEditForm((f) => ({ ...f, displayName: e.target.value }))}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  शहर / राज्य
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.cityMax}
                  value={editForm.city}
                  onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
                  placeholder="जैसे: जयपुर, राजस्थान"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  मुख्य बीट / विभाग
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.beatMax}
                  value={editForm.beat}
                  onChange={(e) => setEditForm((f) => ({ ...f, beat: e.target.value }))}
                  placeholder="जैसे: संपादकीय डेस्क, कैंपस, चुनाव"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                संक्षिप्त परिचय / बायो (अधिकतम 400 अक्षर)
              </label>
              <textarea
                rows={3}
                maxLength={VALIDATION_LIMITS.bioMax}
                value={editForm.bio}
                onChange={(e) => setEditForm((f) => ({ ...f, bio: e.target.value }))}
                placeholder="अपने पत्रकारिता अनुभव, क्षेत्र और विषयों के बारे में लिखें..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <MediaUploadField
                kind="photo"
                value={editForm.photoUrl}
                onChange={(url) => setEditForm((f) => ({ ...f, photoUrl: url }))}
                userId={user?.uid || activeProfile.uid}
                disabled={saving}
                onUploadingChange={setUploadingPhoto}
              />
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  प्रोफ़ाइल फ़ोटो लिंक (https://...)
                </label>
                <input
                  type="url"
                  maxLength={VALIDATION_LIMITS.photoUrlMax}
                  value={editForm.photoUrl}
                  onChange={(e) => setEditForm((f) => ({ ...f, photoUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
              >
                रद्द करें
              </button>
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="px-5 py-2 text-xs font-semibold bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white rounded-lg cursor-pointer"
              >
                {uploadingPhoto
                  ? 'फ़ोटो अपलोड जारी...'
                  : saving
                  ? 'सहेजा जा रहा है...'
                  : 'प्रोफ़ाइल सहेजें'}
              </button>
            </div>
          </form>
        )}

        {/* Role-specific Editorial Credentials Strip */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-stone-200 pb-3">
                {activeIsEditor ? (
                  <ShieldCheck className="w-4 h-4 text-zinc-900" />
                ) : (
                  <Award className="w-4 h-4 text-orange-700" />
                )}
                <h2 className="font-serif text-lg font-semibold text-zinc-900">
                  {activeIsEditor ? 'संपादकीय दायित्व' : 'पत्रकारिता विवरण'}
                </h2>
              </div>

              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-zinc-500">पदनाम</dt>
                  <dd className="font-medium text-zinc-900">
                    {getRoleBadgeLabel(activeProfile.role)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">रिपोर्टिंग क्षेत्र / शहर</dt>
                  <dd className="font-medium text-zinc-900">{activeProfile.city || 'भारत'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">मुख्य बीट</dt>
                  <dd className="font-medium text-zinc-900">
                    {activeProfile.beat || (activeIsEditor ? 'संपादकीय डेस्क' : 'सामान्य समाचार')}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">संपादकीय स्थिति</dt>
                  <dd className="font-medium text-emerald-800 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    सत्यापित सदस्य
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-zinc-600 leading-relaxed pt-3 border-t border-stone-100">
                {activeIsEditor
                  ? activeProfile.role === 'admin'
                    ? 'अंतिम समाचार प्रकाशन, गुणवत्ता समीक्षा, रिपोर्टर मान्यता और संपादकीय नीति का संचालन।'
                    : 'युवा संवाददाताओं के समाचार ड्राफ्ट की तथ्य-जांच, भाषा संपादन और गुणवत्ता समीक्षा।'
                  : 'सत्यापित फील्ड रिपोर्ट, कैंपस समाचार और जनहित की हिन्दी खबरों का संकलन व प्रस्तुति।'}
              </p>
            </div>
          </div>

          {/* Published Stories by This Reporter / Editor */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
              <h2 className="font-serif text-xl font-semibold text-zinc-900">
                {activeProfile.displayName} की प्रकाशित रिपोर्ट्स
              </h2>
              <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
                {(['all', 'article', 'video'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setStoryFilter(fmt)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      storyFilter === fmt
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {fmt === 'all' ? t.allMedia : fmt === 'article' ? t.articlesOnly : t.videosOnly}
                  </button>
                ))}
              </div>
            </div>

            {activeStories.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
                <Newspaper className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-sm text-zinc-600">
                  इस फ़िल्टर में अभी कोई प्रकाशित समाचार उपलब्ध नहीं है।
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {activeStories.map((story) => {
                  const title = language === 'hi' ? story.titleHi : story.titleEn;
                  const summary = language === 'hi' ? story.summaryHi : story.summaryEn;
                  return (
                    <article
                      key={story.id}
                      onClick={() => onSelectStory(story)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectStory(story);
                        }
                      }}
                      className="group bg-white border border-stone-200 rounded-xl overflow-hidden hover:border-stone-400 transition-colors cursor-pointer flex flex-col"
                    >
                      <div className="aspect-video w-full overflow-hidden bg-zinc-900">
                        <EditorialImage
                          src={story.coverImageUrl}
                          alt={title}
                          mediaType={story.mediaType}
                          title={title}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 text-xs text-zinc-500">
                            <span className="inline-flex items-center gap-1 font-medium text-orange-700">
                              {story.mediaType === 'video' ? (
                                <Film className="w-3.5 h-3.5 text-blue-900" />
                              ) : (
                                <FileText className="w-3.5 h-3.5" />
                              )}
                              {MEDIA_LABELS[story.mediaType][language]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{CATEGORY_LABELS[story.category][language]}</span>
                          </div>
                          <h3 className="font-serif text-lg font-semibold text-zinc-900 group-hover:text-orange-700 transition-colors line-clamp-2">
                            {title}
                          </h3>
                          <p className="text-xs text-zinc-600 line-clamp-2">{summary}</p>
                        </div>
                        <div className="flex items-center justify-between text-xs text-zinc-500 pt-3 border-t border-stone-100 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            {story.viewCount.toLocaleString()}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5" />
                            {story.likeCount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  // ---------------- TEAM DIRECTORY: EDITORS & REPORTERS ----------------
  const renderEditorCard = (ed: UserPublic) => {
    const safeAvatar = sanitizeSafeUrl(ed.photoUrl, VALIDATION_LIMITS.photoUrlMax);
    const stats = statsByProfile.get(ed.uid) || { count: 0, videoCount: 0, views: 0, likes: 0 };
    return (
      <article
        key={ed.uid}
        onClick={() => onSelectProfile(ed.uid, filter)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectProfile(ed.uid, filter);
          }
        }}
        className="group bg-zinc-900 text-white border border-zinc-800 hover:border-orange-500 rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors cursor-pointer"
      >
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-xl bg-zinc-800 border border-zinc-700 overflow-hidden shrink-0 flex items-center justify-center font-serif text-xl font-semibold text-orange-300">
            {safeAvatar ? (
              <img
                src={safeAvatar}
                alt={ed.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              getAvatarInitials(ed.displayName)
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              {ed.role === 'admin' ? 'मुख्य संपादक' : 'संपादक'}
            </span>
            <h3 className="font-serif text-xl font-semibold text-white truncate">
              {ed.displayName}
            </h3>
            <p className="text-xs text-zinc-400 truncate">
              {ed.beat || 'संपादकीय डेस्क'} · {ed.city || 'भारत'}
            </p>
          </div>
        </div>

        <p className="text-sm text-zinc-300 line-clamp-2 leading-relaxed">
          {ed.bio ||
            'इंडियाज़ यूथ वॉइस के समाचार सत्यापन, प्रकाशन गुणवत्ता और संपादकीय मार्गदर्शन के लिए उत्तरदायी।'}
        </p>

        <div className="flex items-center justify-between pt-4 border-t border-zinc-800 text-xs">
          <span className="text-zinc-400 tabular-nums">
            {stats.count} समाचार · {stats.views.toLocaleString()} पाठक
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-orange-400 group-hover:text-orange-300">
            संपादक प्रोफ़ाइल
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </article>
    );
  };

  const renderReporterCard = (rep: UserPublic) => {
    const safeAvatar = sanitizeSafeUrl(rep.photoUrl, VALIDATION_LIMITS.photoUrlMax);
    const stats = statsByProfile.get(rep.uid) || { count: 0, videoCount: 0, views: 0, likes: 0 };
    return (
      <article
        key={rep.uid}
        onClick={() => onSelectProfile(rep.uid, filter)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectProfile(rep.uid, filter);
          }
        }}
        className="group bg-white border border-stone-200 hover:border-orange-700 rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-14 h-14 rounded-xl bg-orange-50 border border-orange-200 overflow-hidden shrink-0 flex items-center justify-center font-serif text-lg font-semibold text-orange-800">
            {safeAvatar ? (
              <img
                src={safeAvatar}
                alt={rep.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              getAvatarInitials(rep.displayName)
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700">
              <UserCheck className="w-3 h-3" />
              मान्यता प्राप्त पत्रकार
            </span>
            <h3 className="font-serif text-lg font-semibold text-zinc-900 truncate group-hover:text-orange-700 transition-colors">
              {rep.displayName}
            </h3>
            <p className="text-xs text-zinc-500 truncate">
              {rep.beat || 'सामान्य समाचार'} · {rep.city || 'भारत'}
            </p>
          </div>
        </div>

        <p className="text-xs text-zinc-600 line-clamp-2 leading-relaxed">
          {rep.bio || 'इंडियाज़ यूथ वॉइस के लिए क्षेत्रीय और युवा विषयों पर ग्राउंड रिपोर्टिंग।'}
        </p>

        <div className="flex items-center justify-between pt-3 border-t border-stone-100 text-xs">
          <span className="text-zinc-500 tabular-nums">
            {stats.count} समाचार · {stats.views.toLocaleString()} पाठक
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-zinc-900 group-hover:text-orange-700">
            प्रोफ़ाइल देखें
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </article>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            न्यूज़रूम पर वापस जाएं
          </button>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-zinc-900 tracking-tight">
            संपादक मंडल एवं मान्यता प्राप्त पत्रकार
          </h1>
          <p className="text-sm text-zinc-600">
            इंडियाज़ यूथ वॉइस के मुख्य संपादक, संपादकीय टीम और देश भर के सत्यापित युवा संवाददाताओं की
            प्रोफ़ाइल व प्रकाशित रिपोर्ट्स।
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg self-start md:self-auto">
          {(
            [
              ['all', 'सभी'],
              ['editor', `संपादक (${editorProfiles.length})`],
              ['reporter', `पत्रकार (${reporterProfiles.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                filter === id
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Editor Profiles Section */}
      {(filter === 'all' || filter === 'editor') && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl font-semibold text-zinc-900 inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-zinc-900" />
              संपादक प्रोफ़ाइल (Editors)
            </h2>
          </div>

          {editorProfiles.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-zinc-500">
              अभी कोई संपादक प्रोफ़ाइल सार्वजनिक रूप से उपलब्ध नहीं है।
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {editorProfiles.map(renderEditorCard)}
            </div>
          )}
        </section>
      )}

      {/* Reporter Profiles Section */}
      {(filter === 'all' || filter === 'reporter') && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl font-semibold text-zinc-900 inline-flex items-center gap-2">
              <Users className="w-5 h-5 text-orange-700" />
              पत्रकार प्रोफ़ाइल (Reporters)
            </h2>
          </div>

          {reporterProfiles.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-zinc-500">
              अभी कोई स्वीकृत पत्रकार प्रोफ़ाइल सूचीबद्ध नहीं है। एडमिन पैनल से पत्रकारों को मान्यता दें।
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {reporterProfiles.map(renderReporterCard)}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
