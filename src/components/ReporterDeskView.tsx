import React, { useState } from 'react';
import { CheckCircle2, Clock, FileEdit, Film, Languages, Newspaper, Send, Trash2 } from 'lucide-react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { translateHindiNewsToEnglish } from '../lib/translator';
import {
  CATEGORY_LABELS,
  EDITORIAL_IMAGES,
  MEDIA_LABELS,
  REPORTER_STATUS_LABELS,
  ROLE_LABELS,
  STORY_STATUS_LABELS,
  UI_TEXT,
} from '../i18n/translations';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  generateSafeId,
  handleFirestoreError,
  OperationType,
  sanitizeSafeUrl,
  sanitizeText,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import {
  Language,
  Story,
  StoryCategory,
  StoryMediaType,
  UserPublic,
} from '../types/portal';
import { SocialShareBar } from './SocialShareBar';
import { MediaUploadField } from './MediaUploadField';

interface ReporterDeskViewProps {
  language: Language;
  user: User | null;
  profile: UserPublic | null;
  myStories: Story[];
  onSignIn: () => Promise<void>;
  onRefreshProfile: () => Promise<void>;
  onViewMyProfile?: () => void;
}

const CATEGORIES: StoryCategory[] = [
  'civic',
  'election',
  'campus',
  'tech',
  'climate',
  'culture',
  'careers',
];

export const ReporterDeskView: React.FC<ReporterDeskViewProps> = ({
  language,
  user,
  profile,
  myStories,
  onSignIn,
  onRefreshProfile,
  onViewMyProfile,
}) => {
  const t = UI_TEXT[language];

  // Reporter Application Form State
  const [appDisplayName, setAppDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [appCity, setAppCity] = useState(profile?.city || '');
  const [appBeat, setAppBeat] = useState(profile?.beat || '');
  const [appBio, setAppBio] = useState(profile?.bio || '');
  const [appPhone, setAppPhone] = useState('');
  const [appPortfolio, setAppPortfolio] = useState('');
  const [appNote, setAppNote] = useState('');
  const [applying, setApplying] = useState(false);

  // Story Composer State
  const [editingStoryId, setEditingStoryId] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<StoryMediaType>('article');
  const [category, setCategory] = useState<StoryCategory>('civic');
  const [authorCity, setAuthorCity] = useState(profile?.city || '');
  const [titleEn, setTitleEn] = useState('');
  const [titleHi, setTitleHi] = useState('');
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryHi, setSummaryHi] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [bodyHi, setBodyHi] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState(EDITORIAL_IMAGES[0].url);
  const [videoUrl, setVideoUrl] = useState('');
  const [readOrDuration, setReadOrDuration] = useState('4 min read');
  const [publishNowStaff, setPublishNowStaff] = useState(false);
  const [rawHindiPrompt, setRawHindiPrompt] = useState('');
  const [translating, setTranslating] = useState(false);

  const [savingStory, setSavingStory] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  React.useEffect(() => {
    if (profile) {
      if (!appDisplayName) setAppDisplayName(profile.displayName);
      if (!appCity) setAppCity(profile.city);
      if (!appBeat) setAppBeat(profile.beat);
      if (!appBio) setAppBio(profile.bio);
      if (!authorCity) setAuthorCity(profile.city);
    }
  }, [profile]);

  const isRootAdmin =
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const isStaff = isRootAdmin || profile?.role === 'moderator';
  const canCompose =
    isStaff || (profile?.role === 'reporter' && profile?.reporterStatus === 'approved');

  const handleApplyReporter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;

    const cleanName = sanitizeText(appDisplayName, VALIDATION_LIMITS.displayNameMax);
    const cleanCity = sanitizeText(appCity, VALIDATION_LIMITS.cityMax);
    const cleanBeat = sanitizeText(appBeat, VALIDATION_LIMITS.beatMax);
    const cleanBio = sanitizeText(appBio, VALIDATION_LIMITS.bioMax);
    const cleanPhone = sanitizeText(appPhone, VALIDATION_LIMITS.phoneMax);
    const cleanPortfolio = sanitizeSafeUrl(appPortfolio, VALIDATION_LIMITS.portfolioUrlMax);
    const cleanNote = sanitizeText(appNote, VALIDATION_LIMITS.applicationNoteMax);

    if (appPortfolio.trim() && !cleanPortfolio) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया मान्य https:// पोर्टफोलियो लिंक दर्ज करें।'
            : 'Please enter a valid https:// portfolio URL.',
      });
      return;
    }

    if (!cleanName || !cleanCity || !cleanBeat) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया नाम, शहर और विषय भरें।'
            : 'Please complete your name, city, and primary beat.',
      });
      return;
    }

    setApplying(true);
    setBanner(null);

    try {
      await updateDoc(doc(db, 'users_public', user.uid), {
        displayName: cleanName,
        photoUrl: sanitizeText(user.photoURL || profile.photoUrl || '', VALIDATION_LIMITS.photoUrlMax),
        reporterStatus: 'pending',
        city: cleanCity,
        beat: cleanBeat,
        bio: cleanBio,
        updatedAt: serverTimestamp(),
      });

      const privateRef = doc(db, 'users_private', user.uid);
      const existingPrivate = await getDoc(privateRef);
      const emailVal = sanitizeText(user.email || 'unknown@example.com', VALIDATION_LIMITS.emailMax);

      if (existingPrivate.exists()) {
        await updateDoc(privateRef, {
          email: emailVal,
          phone: cleanPhone,
          portfolioUrl: cleanPortfolio,
          applicationNote: cleanNote,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(privateRef, {
          uid: user.uid,
          email: emailVal,
          phone: cleanPhone,
          portfolioUrl: cleanPortfolio,
          applicationNote: cleanNote,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await onRefreshProfile();
      setBanner({
        type: 'success',
        text:
          language === 'hi'
            ? 'पत्रकार आवेदन जमा हो गया है। एडमिन स्वीकृति के बाद आप समाचार प्रकाशित कर सकेंगे।'
            : 'Reporter application submitted. You will be able to file dispatches once an admin approves your account.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users_public/${user.uid}`);
    } finally {
      setApplying(false);
    }
  };

  const resetComposer = () => {
    setEditingStoryId(null);
    setMediaType('article');
    setCategory('civic');
    setTitleEn('');
    setTitleHi('');
    setSummaryEn('');
    setSummaryHi('');
    setBodyEn('');
    setBodyHi('');
    setCoverImageUrl(EDITORIAL_IMAGES[0].url);
    setVideoUrl('');
    setReadOrDuration('4 min read');
    setPublishNowStaff(false);
    setRawHindiPrompt('');
  };

  const startEditingStory = (story: Story) => {
    setEditingStoryId(story.id);
    setMediaType(story.mediaType);
    setCategory(story.category);
    setAuthorCity(story.authorCity);
    setTitleEn(story.titleEn);
    setTitleHi(story.titleHi);
    setSummaryEn(story.summaryEn);
    setSummaryHi(story.summaryHi);
    setBodyEn(story.bodyEn);
    setBodyHi(story.bodyHi);
    setCoverImageUrl(story.coverImageUrl);
    setVideoUrl(story.videoUrl);
    setReadOrDuration(story.readOrDuration);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTranslateHindi = async (mode: 'prompt' | 'fields') => {
    if (translating || savingStory) return;
    const hasPrompt = Boolean(rawHindiPrompt.trim());
    const hasFields = Boolean(titleHi.trim() || summaryHi.trim() || bodyHi.trim());

    if (mode === 'prompt' && !hasPrompt) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया पहले ऊपर दिए बॉक्स में हिन्दी समाचार लिखें या पेस्ट करें।'
            : 'Please write or paste Hindi news in the prompt box first.',
      });
      return;
    }

    if (mode === 'fields' && !hasFields) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया पहले हिन्दी शीर्षक, सारांश या लेख भरें।'
            : 'Please fill Hindi headline, summary, or body first.',
      });
      return;
    }

    setTranslating(true);
    setBanner(null);
    try {
      const translated = await translateHindiNewsToEnglish(
        mode === 'prompt'
          ? {
              rawHindiNews: rawHindiPrompt.trim(),
              mediaType,
            }
          : {
              titleHi: titleHi.trim(),
              summaryHi: summaryHi.trim(),
              bodyHi: bodyHi.trim(),
              mediaType,
            }
      );

      if (translated.titleHi) setTitleHi(translated.titleHi);
      if (translated.summaryHi) setSummaryHi(translated.summaryHi);
      if (translated.bodyHi) setBodyHi(translated.bodyHi);
      setTitleEn(translated.titleEn);
      setSummaryEn(translated.summaryEn);
      setBodyEn(translated.bodyEn);
      if (mode === 'prompt') {
        setCategory(translated.suggestedCategory);
        setReadOrDuration(translated.suggestedReadTime);
      }

      setBanner({
        type: 'success',
        text:
          language === 'hi'
            ? 'AI ने आपके हिन्दी समाचार से अंग्रेज़ी अनुवाद तैयार कर दिया है।'
            : 'AI converted your Hindi news into publication-grade English.',
      });
    } catch (error) {
      setBanner({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : language === 'hi'
            ? 'हिन्दी से अंग्रेज़ी अनुवाद करने में समस्या आई।'
            : 'Unable to translate Hindi news right now.',
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleSaveStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canCompose) return;

    const cleanCity = sanitizeText(authorCity || profile.city || 'India', VALIDATION_LIMITS.cityMax);
    if (uploadingPhoto || uploadingVideo) {
      setBanner({
        type: 'error',
        text: 'कृपया फ़ोटो/वीडियो अपलोड पूरा होने दें, फिर समाचार भेजें।',
      });
      return;
    }

    const cleanCover = sanitizeSafeUrl(coverImageUrl, VALIDATION_LIMITS.coverImageUrlMax, {
      allowRelative: true,
    });
    const cleanVideo = sanitizeSafeUrl(videoUrl, VALIDATION_LIMITS.videoUrlMax);

    if (coverImageUrl.trim() && !cleanCover) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'कवर इमेज के लिए केवल मान्य https:// या पोर्टल एसेट पथ उपयोग करें।'
            : 'Cover image must be a valid https:// URL or portal asset path.',
      });
      return;
    }

    if (videoUrl.trim() && !cleanVideo) {
      setBanner({
        type: 'error',
        text:
          language === 'hi'
            ? 'वीडियो के लिए केवल मान्य https:// लिंक (YouTube, Vimeo, Instagram, आदि) दर्ज करें।'
            : 'Video link must be a valid https:// URL (YouTube, Vimeo, Instagram, etc.).',
      });
      return;
    }

    let nextTitleEn = titleEn;
    let nextTitleHi = titleHi;
    let nextSummaryEn = summaryEn;
    let nextSummaryHi = summaryHi;
    let nextBodyEn = bodyEn;
    let nextBodyHi = bodyHi;
    const nextCategory = category;
    const nextReadOrDuration = readOrDuration;

    const hasPrompt = Boolean(rawHindiPrompt.trim());
    const hasHindiFields = Boolean(titleHi.trim() || summaryHi.trim() || bodyHi.trim());

    if (hasPrompt && !hasHindiFields) {
      const promptText = rawHindiPrompt.trim();
      const firstLine = promptText.split('\n').find((l) => l.trim()) || promptText;
      nextTitleHi = firstLine.slice(0, 140);
      nextSummaryHi = promptText.slice(0, 320);
      nextBodyHi = promptText;
    }

    const cleanTitleHi = sanitizeText(nextTitleHi || nextTitleEn, VALIDATION_LIMITS.titleHiMax);
    const cleanBodyHi = sanitizeText(nextBodyHi || nextBodyEn, VALIDATION_LIMITS.bodyMax);
    const rawSummary = nextSummaryHi.trim() || cleanBodyHi.slice(0, 300) || cleanTitleHi;
    const cleanSummaryHi = sanitizeText(rawSummary || nextSummaryEn, VALIDATION_LIMITS.summaryHiMax);

    // Mirror Hindi into legacy Firestore English fields when empty
    const cleanTitleEn = sanitizeText(nextTitleEn || cleanTitleHi, VALIDATION_LIMITS.titleEnMax);
    const cleanSummaryEn = sanitizeText(nextSummaryEn || cleanSummaryHi, VALIDATION_LIMITS.summaryEnMax);
    const cleanBodyEn = sanitizeText(nextBodyEn || cleanBodyHi, VALIDATION_LIMITS.bodyMax);
    const cleanDuration = sanitizeText(
      nextReadOrDuration || (mediaType === 'video' ? '03:30' : '4 min read'),
      VALIDATION_LIMITS.readOrDurationMax
    );

    if (!cleanTitleHi || !cleanBodyHi) {
      setSavingStory(false);
      setBanner({
        type: 'error',
        text: 'कृपया कम से कम हिन्दी शीर्षक और पूरा समाचार (या ऊपर वाला बॉक्स) भरें।',
      });
      return;
    }

    setSavingStory(true);
    setBanner(null);

    try {
      if (editingStoryId) {
        await updateDoc(doc(db, 'stories', editingStoryId), {
          mediaType,
          category: nextCategory,
          titleEn: cleanTitleEn,
          titleHi: cleanTitleHi,
          summaryEn: cleanSummaryEn,
          summaryHi: cleanSummaryHi,
          bodyEn: cleanBodyEn,
          bodyHi: cleanBodyHi,
          coverImageUrl: cleanCover,
          videoUrl: cleanVideo,
          readOrDuration: cleanDuration,
          status: 'pending_review',
          updatedAt: serverTimestamp(),
        });
        setBanner({
          type: 'success',
          text:
            language === 'hi'
              ? 'समाचार अपडेट होकर पुनः समीक्षा हेतु भेज दिया गया है।'
              : 'Dispatch updated and resubmitted for editorial review.',
        });
      } else {
        const storyId = generateSafeId('story');
        const initialStatus = isRootAdmin && publishNowStaff ? 'published' : 'pending_review';
        await setDoc(doc(db, 'stories', storyId), {
          id: storyId,
          authorId: user.uid,
          authorName: sanitizeText(profile.displayName || user.displayName || 'Youth Reporter', VALIDATION_LIMITS.displayNameMax),
          authorCity: cleanCity,
          mediaType,
          category: nextCategory,
          titleEn: cleanTitleEn,
          titleHi: cleanTitleHi,
          summaryEn: cleanSummaryEn,
          summaryHi: cleanSummaryHi,
          bodyEn: cleanBodyEn,
          bodyHi: cleanBodyHi,
          coverImageUrl: cleanCover,
          videoUrl: cleanVideo,
          readOrDuration: cleanDuration,
          isFeatured: false,
          status: initialStatus,
          moderationNote: '',
          moderatedBy: isRootAdmin && publishNowStaff ? user.uid : '',
          likeCount: 0,
          viewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setBanner({
          type: 'success',
          text:
            initialStatus === 'published'
              ? language === 'hi'
                ? 'समाचार पोर्टल पर प्रकाशित कर दिया गया है।'
                : 'Dispatch published directly to the news portal.'
              : language === 'hi'
              ? 'समाचार संपादकीय मॉडरेशन कतार में भेज दिया गया है।'
              : 'Dispatch filed to the editorial moderation queue.',
        });
      }
      resetComposer();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stories');
    } finally {
      setSavingStory(false);
    }
  };

  const handleWithdrawStory = async (storyId: string) => {
    try {
      await deleteDoc(doc(db, 'stories', storyId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stories/${storyId}`);
    }
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <section className="bg-white border border-stone-200 rounded-xl p-8 md:p-12 space-y-6">
          <div className="space-y-2">
            <h1 className="font-serif text-3xl font-semibold text-zinc-900">
              {t.reporterSignInTitle}
            </h1>
            <p className="text-base text-zinc-600 max-w-2xl leading-relaxed">
              {t.reporterSignInDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            {t.reporterLogin}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Reporter Identity Header */}
      <section className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-500 mb-1">
            <span className="font-medium text-zinc-900">
              {profile ? ROLE_LABELS[profile.role][language] : 'Reader'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                profile?.reporterStatus === 'approved'
                  ? 'text-emerald-700 font-medium'
                  : profile?.reporterStatus === 'pending'
                  ? 'text-amber-700 font-medium'
                  : 'text-zinc-600'
              }
            >
              {profile ? REPORTER_STATUS_LABELS[profile.reporterStatus][language] : ''}
            </span>
          </div>
          <h1 className="font-serif text-2xl font-semibold text-zinc-900">
            {profile?.displayName || user.displayName}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            {profile?.beat || 'General Desk'} · {profile?.city || 'India'}
          </p>
        </div>
        {onViewMyProfile && (
          <button
            type="button"
            onClick={onViewMyProfile}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-stone-100 hover:bg-stone-200 border border-stone-300 text-zinc-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            मेरी प्रोफ़ाइल देखें / संपादित करें
          </button>
        )}
      </section>

      {banner && (
        <div
          className={`p-4 rounded-xl text-sm border flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Case 1: Pending Reporter Accreditation */}
      {profile?.reporterStatus === 'pending' && !isStaff && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-8 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-base">
            <Clock className="w-5 h-5" />
            <h2>{t.pendingApprovalTitle}</h2>
          </div>
          <p className="text-sm text-amber-900/90 max-w-2xl leading-relaxed">
            {t.pendingApprovalDesc}
          </p>
        </section>
      )}

      {/* Case 2: Needs Reporter Application */}
      {(!profile || profile.reporterStatus === 'none' || profile.reporterStatus === 'rejected') &&
        !isStaff && (
          <form
            onSubmit={handleApplyReporter}
            className="bg-white border border-stone-200 rounded-xl p-6 md:p-8 space-y-6"
          >
            <div>
              <h2 className="font-serif text-2xl font-semibold text-zinc-900 mb-1">
                {t.applyReporterTitle}
              </h2>
              <p className="text-sm text-zinc-600">{t.applyReporterDesc}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.displayNameLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.displayNameMax}
                  value={appDisplayName}
                  onChange={(e) => setAppDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.cityLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.cityMax}
                  value={appCity}
                  onChange={(e) => setAppCity(e.target.value)}
                  placeholder="Jaipur, Rajasthan"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.beatLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.beatMax}
                  value={appBeat}
                  onChange={(e) => setAppBeat(e.target.value)}
                  placeholder="Campus & Civic"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                {t.bioLabel}
              </label>
              <textarea
                rows={2}
                maxLength={VALIDATION_LIMITS.bioMax}
                value={appBio}
                onChange={(e) => setAppBio(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-stone-200">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.phoneLabel}
                </label>
                <input
                  type="tel"
                  maxLength={VALIDATION_LIMITS.phoneMax}
                  value={appPhone}
                  onChange={(e) => setAppPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.portfolioLabel}
                </label>
                <input
                  type="url"
                  maxLength={VALIDATION_LIMITS.portfolioUrlMax}
                  value={appPortfolio}
                  onChange={(e) => setAppPortfolio(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                {t.motivationLabel}
              </label>
              <textarea
                rows={3}
                maxLength={VALIDATION_LIMITS.applicationNoteMax}
                value={appNote}
                onChange={(e) => setAppNote(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
              />
            </div>

            <button
              type="submit"
              disabled={applying}
              className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              {applying ? '...' : t.submitApplication}
            </button>
          </form>
        )}

      {/* Case 3: Approved Reporter / Staff Composer */}
      {canCompose && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSaveStory}
            className="lg:col-span-8 bg-white border border-stone-200 rounded-xl p-6 md:p-8 space-y-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-zinc-900">
                  {editingStoryId ? t.editStory : t.composeTitle}
                </h2>
                <p className="text-sm text-zinc-600 mt-1">{t.composeDesc}</p>
              </div>
              {editingStoryId && (
                <button
                  type="button"
                  onClick={resetComposer}
                  className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline cursor-pointer shrink-0"
                >
                  {language === 'hi' ? 'नया लिखें' : 'Cancel Edit'}
                </button>
              )}
            </div>

            {/* Hindi-Only One-Box AI Prompt */}
            <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                    <Languages className="w-4 h-4 text-orange-700" />
                    <span>
                      {language === 'hi'
                        ? 'केवल हिन्दी समाचार प्रॉम्प्ट — AI अपने-आप अंग्रेज़ी बनाएगा'
                        : 'Write News in Hindi Only — AI Auto-Translates to English'}
                    </span>
                  </p>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    {language === 'hi'
                      ? 'यहाँ पूरा समाचार केवल हिन्दी में लिखें या पेस्ट करें। AI अपने-आप हिन्दी व अंग्रेज़ी फ़ील्ड भर देगा — या नीचे सीधे केवल हिन्दी फ़ील्ड भरकर भेजें।'
                      : 'Write or paste your news ONLY in Hindi here, or fill the Hindi boxes below and submit directly—AI will generate the English version automatically.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={translating || savingStory || !rawHindiPrompt.trim()}
                  onClick={() => void handleTranslateHindi('prompt')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg shrink-0 cursor-pointer"
                >
                  <Languages className="w-3.5 h-3.5" />
                  {translating
                    ? language === 'hi'
                      ? 'अनुवाद हो रहा है...'
                      : 'Translating...'
                    : language === 'hi'
                    ? 'AI से अंग्रेज़ी बनाएं'
                    : 'Translate Hindi → English'}
                </button>
              </div>
              <textarea
                rows={4}
                maxLength={14500}
                value={rawHindiPrompt}
                onChange={(e) => setRawHindiPrompt(e.target.value)}
                placeholder="यहाँ केवल हिन्दी में पूरा समाचार लिखें या पेस्ट करें... AI अपने-आप अंग्रेज़ी अनुवाद तैयार करेगा।"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-orange-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.mediaTypeLabel}
                </label>
                <div className="flex gap-1 p-1 bg-stone-100 rounded-lg">
                  {(['article', 'video'] as const).map((mt) => (
                    <button
                      key={mt}
                      type="button"
                      onClick={() => {
                        setMediaType(mt);
                        if (mt === 'video' && readOrDuration.includes('min')) {
                          setReadOrDuration('04:00');
                        } else if (mt === 'article' && !readOrDuration.includes('min')) {
                          setReadOrDuration('5 min read');
                        }
                      }}
                      className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        mediaType === mt
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {MEDIA_LABELS[mt][language]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.categoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as StoryCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat][language]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.cityLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.cityMax}
                  value={authorCity}
                  onChange={(e) => setAuthorCity(e.target.value)}
                  placeholder="Jaipur, Rajasthan"
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.readOrDurationLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.readOrDurationMax}
                  value={readOrDuration}
                  onChange={(e) => setReadOrDuration(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs font-medium text-zinc-600">
                {language === 'hi'
                  ? 'केवल बाएँ (हिन्दी) बॉक्स भरें — अंग्रेज़ी अपने-आप तैयार हो जाएगी।'
                  : 'Fill Hindi on the left — English auto-translates when converting or submitting.'}
              </span>
              <button
                type="button"
                disabled={translating || savingStory || (!titleHi.trim() && !summaryHi.trim() && !bodyHi.trim())}
                onClick={() => void handleTranslateHindi('fields')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-orange-300 bg-orange-50 hover:bg-orange-100 disabled:opacity-50 text-orange-900 text-xs font-medium rounded-lg cursor-pointer"
              >
                <Languages className="w-3.5 h-3.5" />
                {translating
                  ? language === 'hi'
                    ? 'अनुवाद हो रहा है...'
                    : 'Translating...'
                  : language === 'hi'
                  ? 'हिन्दी फ़ील्ड से अंग्रेज़ी बनाएं'
                  : 'Convert Hindi Fields → English'}
              </button>
            </div>

            {/* Bilingual Headlines */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.titleHiLabel}
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.titleHiMax}
                  value={titleHi}
                  onChange={(e) => setTitleHi(e.target.value)}
                  placeholder="केवल हिन्दी शीर्षक लिखें"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.titleEnLabel}
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.titleEnMax}
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="Auto-translated from Hindi if left blank"
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            {/* Bilingual Summaries */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.summaryHiLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={VALIDATION_LIMITS.summaryHiMax}
                  value={summaryHi}
                  onChange={(e) => setSummaryHi(e.target.value)}
                  placeholder="हिन्दी सारांश लिखें"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.summaryEnLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={VALIDATION_LIMITS.summaryEnMax}
                  value={summaryEn}
                  onChange={(e) => setSummaryEn(e.target.value)}
                  placeholder="Auto-translated from Hindi if left blank"
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            {/* Bilingual Body */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.bodyHiLabel}
                </label>
                <textarea
                  rows={6}
                  maxLength={VALIDATION_LIMITS.bodyMax}
                  value={bodyHi}
                  onChange={(e) => setBodyHi(e.target.value)}
                  placeholder="पूरा समाचार हिन्दी में लिखें"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.bodyEnLabel}
                </label>
                <textarea
                  rows={6}
                  maxLength={VALIDATION_LIMITS.bodyMax}
                  value={bodyEn}
                  onChange={(e) => setBodyEn(e.target.value)}
                  placeholder="Auto-translated from Hindi if left blank"
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>
            </div>

            {/* Media Uploads (up to 5 GB per file) & URLs */}
            <div className="space-y-4 pt-2 border-t border-stone-200">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MediaUploadField
                  kind="photo"
                  value={coverImageUrl}
                  onChange={(url) => setCoverImageUrl(url)}
                  userId={user?.uid || ''}
                  disabled={savingStory}
                  onUploadingChange={setUploadingPhoto}
                />
                <MediaUploadField
                  kind="video"
                  value={videoUrl}
                  onChange={(url) => {
                    setVideoUrl(url);
                    setMediaType('video');
                  }}
                  userId={user?.uid || ''}
                  disabled={savingStory}
                  onUploadingChange={setUploadingVideo}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    {t.coverImageLabel}
                  </label>
                  <div className="space-y-2">
                    <select
                      value={EDITORIAL_IMAGES.some((img) => img.url === coverImageUrl) ? coverImageUrl : ''}
                      onChange={(e) => setCoverImageUrl(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    >
                      {EDITORIAL_IMAGES.map((img) => (
                        <option key={img.url} value={img.url}>
                          {language === 'hi' ? img.labelHi : img.labelEn}
                        </option>
                      ))}
                      <option value="">
                        {language === 'hi' ? 'कस्टम / अपलोड की गई फ़ोटो' : 'Custom URL or Typographic Card'}
                      </option>
                    </select>
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.coverImageUrlMax}
                      value={coverImageUrl}
                      onChange={(e) => setCoverImageUrl(e.target.value)}
                      placeholder="/src/assets/images/... or https://..."
                      className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    {t.videoUrlLabel}
                  </label>
                  <input
                    type="url"
                    maxLength={VALIDATION_LIMITS.videoUrlMax}
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {isRootAdmin && !editingStoryId && (
              <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishNowStaff}
                  onChange={(e) => setPublishNowStaff(e.target.checked)}
                  className="rounded border-stone-300 text-orange-700 focus:ring-orange-600"
                />
                <span>
                  एडमिन के रूप में सीधे प्रकाशित करें (केवल एडमिन अधिकार)
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={savingStory || translating || uploadingPhoto || uploadingVideo}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {uploadingPhoto || uploadingVideo
                ? 'मीडिया अपलोड जारी...'
                : savingStory
                ? language === 'hi'
                  ? 'सहेजा व भेजा जा रहा है...'
                  : 'Submitting...'
                : editingStoryId
                ? t.updateStoryResubmit
                : t.submitStoryForReview}
            </button>
          </form>

          {/* My Stories Pipeline */}
          <aside className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-900 border-b border-stone-200 pb-3">
              {t.myStoriesTitle}
            </h2>

            {myStories.length === 0 ? (
              <p className="text-sm text-zinc-500 py-4">{t.noOwnStories}</p>
            ) : (
              <div className="divide-y divide-stone-200">
                {myStories.map((story) => {
                  const title = language === 'hi' ? story.titleHi : story.titleEn;
                  return (
                    <div key={story.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          {story.mediaType === 'video' ? (
                            <Film className="w-3.5 h-3.5" />
                          ) : (
                            <Newspaper className="w-3.5 h-3.5" />
                          )}
                          {CATEGORY_LABELS[story.category][language]}
                        </span>
                        <span
                          className={`font-medium ${
                            story.status === 'published'
                              ? 'text-emerald-700'
                              : story.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {STORY_STATUS_LABELS[story.status][language]}
                        </span>
                      </div>

                      <p className="font-serif font-semibold text-sm text-zinc-900">{title}</p>

                      {story.moderationNote && (
                        <p className="text-xs bg-stone-100 border border-stone-200 rounded-md p-2 text-zinc-700">
                          {story.moderationNote}
                        </p>
                      )}

                      {(story.status === 'pending_review' ||
                        story.status === 'changes_requested') && (
                        <div className="flex items-center gap-4 pt-1">
                          <button
                            type="button"
                            onClick={() => startEditingStory(story)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
                          >
                            <FileEdit className="w-3.5 h-3.5" />
                            {t.editStory}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleWithdrawStory(story.id)}
                            className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {language === 'hi' ? 'हटाएं' : 'Withdraw'}
                          </button>
                        </div>
                      )}
                      {story.status === 'published' && (
                        <div className="pt-2 border-t border-stone-100">
                          <SocialShareBar
                            title={title}
                            summary={language === 'hi' ? story.summaryHi : story.summaryEn}
                            storyId={story.id}
                            language={language}
                            variant="compact"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
