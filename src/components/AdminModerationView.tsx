import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Database,
  FileEdit,
  FileText,
  Film,
  Inbox,
  Languages,
  Plus,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { translateHindiNewsToEnglish } from '../lib/translator';
import { MediaUploadField } from './MediaUploadField';
import { STARTER_ELECTION_POLL, STARTER_ELECTION_RACES } from '../data/starterElections';
import { STARTER_STORIES } from '../data/starterStories';
import {
  BRAND_LOGO_URL,
  CATEGORY_LABELS,
  EDITORIAL_IMAGES,
  ELECTION_STATUS_LABELS,
  MEDIA_LABELS,
  REPORTER_STATUS_LABELS,
  ROLE_LABELS,
  STORY_STATUS_LABELS,
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_TYPE_LABELS,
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
  ElectionContender,
  ElectionPoll,
  ElectionRace,
  ElectionRaceStatus,
  Language,
  ModerationActionType,
  ModerationLog,
  SiteSettings,
  Story,
  StoryCategory,
  StoryMediaType,
  StoryStatus,
  Submission,
  SubmissionStatus,
  UserPrivate,
  UserPublic,
  UserRole,
} from '../types/portal';

interface AdminModerationViewProps {
  language: Language;
  user: User | null;
  profile: UserPublic | null;
  allStories: Story[];
  allSubmissions: Submission[];
  allUsersPublic: UserPublic[];
  allUsersPrivate: UserPrivate[];
  moderationLogs: ModerationLog[];
  siteSettings: SiteSettings | null;
  electionRaces: ElectionRace[];
  electionPolls: ElectionPoll[];
  onPreviewStory: (story: Story) => void;
  onRefreshAdminData: () => Promise<void>;
  onSignIn: () => Promise<void>;
}

type AdminSection =
  | 'analytics'
  | 'stories'
  | 'submissions'
  | 'reporters'
  | 'elections'
  | 'settings'
  | 'audit';

const CATEGORIES: StoryCategory[] = [
  'civic',
  'election',
  'campus',
  'tech',
  'climate',
  'culture',
  'careers',
];

export const AdminModerationView: React.FC<AdminModerationViewProps> = ({
  language,
  user,
  profile,
  allStories,
  allSubmissions,
  allUsersPublic,
  allUsersPrivate,
  moderationLogs,
  siteSettings,
  electionRaces,
  electionPolls,
  onPreviewStory,
  onRefreshAdminData,
  onSignIn,
}) => {
  const t = UI_TEXT[language];
  const [section, setSection] = useState<AdminSection>('stories');
  const [storyStatusFilter, setStoryStatusFilter] = useState<'all' | StoryStatus>('all');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | SubmissionStatus>('pending');
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showCreateStory, setShowCreateStory] = useState(true);
  const [creatingStory, setCreatingStory] = useState(false);
  const [rawHindiPrompt, setRawHindiPrompt] = useState('');
  const [translatingCreate, setTranslatingCreate] = useState(false);
  const [translatingEdit, setTranslatingEdit] = useState(false);
  const [uploadingCreatePhoto, setUploadingCreatePhoto] = useState(false);
  const [uploadingCreateVideo, setUploadingCreateVideo] = useState(false);
  const [uploadingEditPhoto, setUploadingEditPhoto] = useState(false);
  const [uploadingEditVideo, setUploadingEditVideo] = useState(false);
  const [createStoryForm, setCreateStoryForm] = useState({
    authorName: '',
    authorCity: 'Jaipur, Rajasthan',
    mediaType: 'article' as StoryMediaType,
    category: 'civic' as StoryCategory,
    titleEn: '',
    titleHi: '',
    summaryEn: '',
    summaryHi: '',
    bodyEn: '',
    bodyHi: '',
    coverImageUrl: EDITORIAL_IMAGES[0]?.url || '',
    videoUrl: '',
    readOrDuration: '4 min read',
    isFeatured: false,
    status: 'published' as 'published' | 'pending_review',
  });
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [editForm, setEditForm] = useState({
    authorName: '',
    authorCity: '',
    mediaType: 'article' as StoryMediaType,
    category: 'civic' as StoryCategory,
    titleEn: '',
    titleHi: '',
    summaryEn: '',
    summaryHi: '',
    bodyEn: '',
    bodyHi: '',
    coverImageUrl: '',
    videoUrl: '',
    readOrDuration: '',
    isFeatured: false,
    status: 'published' as StoryStatus,
  });

  const [savingSettings, setSavingSettings] = useState(false);

  // Election Desk Management State
  const [seedingElections, setSeedingElections] = useState(false);
  const [editingRaceId, setEditingRaceId] = useState<string | null>(null);
  const [raceForm, setRaceForm] = useState<{
    titleEn: string;
    titleHi: string;
    regionEn: string;
    regionHi: string;
    status: ElectionRaceStatus;
    totalSeats: number;
    declaredSeats: number;
    turnoutPercent: number;
    youthVoterPercent: number;
    highlightEn: string;
    highlightHi: string;
    contenders: ElectionContender[];
  }>({
    titleEn: '',
    titleHi: '',
    regionEn: '',
    regionHi: '',
    status: 'live_counting',
    totalSeats: 100,
    declaredSeats: 0,
    turnoutPercent: 65,
    youthVoterPercent: 30,
    highlightEn: '',
    highlightHi: '',
    contenders: [
      {
        nameEn: 'Youth Reform Panel',
        nameHi: 'युवा सुधार पैनल',
        partyCode: 'YRP',
        colorHex: '#C2410C',
        seatsWon: 0,
        seatsLeading: 0,
        voteSharePercent: 50,
      },
      {
        nameEn: 'Civic Unity Front',
        nameHi: 'नागरिक एकता मोर्चा',
        partyCode: 'CUF',
        colorHex: '#1E3A8A',
        seatsWon: 0,
        seatsLeading: 0,
        voteSharePercent: 50,
      },
    ],
  });
  const [editingPollId, setEditingPollId] = useState<string | null>(null);
  const [pollForm, setPollForm] = useState<{
    questionEn: string;
    questionHi: string;
    optionsEn: string[];
    optionsHi: string[];
    isActive: boolean;
  }>({
    questionEn: '',
    questionHi: '',
    optionsEn: ['', ''],
    optionsHi: ['', ''],
    isActive: true,
  });

  const [settingsForm, setSettingsForm] = useState({
    portalTitleEn: UI_TEXT.en.brandName,
    portalTitleHi: UI_TEXT.hi.brandName,
    editionTaglineEn: UI_TEXT.en.editionLabel,
    editionTaglineHi: UI_TEXT.hi.editionLabel,
    logoUrl: BRAND_LOGO_URL,
    breakingEnabled: true,
    breakingCustomEn: '',
    breakingCustomHi: '',
    liveEnabled: true,
    liveHeadingEn: UI_TEXT.en.liveHighlightHeading,
    liveHeadingHi: UI_TEXT.hi.liveHighlightHeading,
    liveSubEn: UI_TEXT.en.liveHighlightSub,
    liveSubHi: UI_TEXT.hi.liveHighlightSub,
    videoDeskHeadingEn: UI_TEXT.en.videoDeskHeading,
    videoDeskHeadingHi: UI_TEXT.hi.videoDeskHeading,
    videoDeskSubEn: UI_TEXT.en.videoDeskSubheading,
    videoDeskSubHi: UI_TEXT.hi.videoDeskSubheading,
    sharePortalHeadingEn: UI_TEXT.en.sharePortalHeading,
    sharePortalHeadingHi: UI_TEXT.hi.sharePortalHeading,
    sharePortalSubEn: UI_TEXT.en.sharePortalSub,
    sharePortalSubHi: UI_TEXT.hi.sharePortalSub,
    footerTaglineEn: UI_TEXT.en.footerTagline,
    footerTaglineHi: UI_TEXT.hi.footerTagline,
    showElectionStrip: true,
    showReportersStrip: true,
    showShareBanner: true,
  });

  useEffect(() => {
    if (!siteSettings) return;
    setSettingsForm({
      portalTitleEn: siteSettings.portalTitleEn || UI_TEXT.en.brandName,
      portalTitleHi: siteSettings.portalTitleHi || UI_TEXT.hi.brandName,
      editionTaglineEn: siteSettings.editionTaglineEn || '',
      editionTaglineHi: siteSettings.editionTaglineHi || '',
      logoUrl: siteSettings.logoUrl || BRAND_LOGO_URL,
      breakingEnabled: siteSettings.breakingEnabled,
      breakingCustomEn: siteSettings.breakingCustomEn || '',
      breakingCustomHi: siteSettings.breakingCustomHi || '',
      liveEnabled: siteSettings.liveEnabled,
      liveHeadingEn: siteSettings.liveHeadingEn || UI_TEXT.en.liveHighlightHeading,
      liveHeadingHi: siteSettings.liveHeadingHi || UI_TEXT.hi.liveHighlightHeading,
      liveSubEn: siteSettings.liveSubEn || UI_TEXT.en.liveHighlightSub,
      liveSubHi: siteSettings.liveSubHi || UI_TEXT.hi.liveHighlightSub,
      videoDeskHeadingEn: siteSettings.videoDeskHeadingEn || UI_TEXT.en.videoDeskHeading,
      videoDeskHeadingHi: siteSettings.videoDeskHeadingHi || UI_TEXT.hi.videoDeskHeading,
      videoDeskSubEn: siteSettings.videoDeskSubEn || UI_TEXT.en.videoDeskSubheading,
      videoDeskSubHi: siteSettings.videoDeskSubHi || UI_TEXT.hi.videoDeskSubheading,
      sharePortalHeadingEn: siteSettings.sharePortalHeadingEn || UI_TEXT.en.sharePortalHeading,
      sharePortalHeadingHi: siteSettings.sharePortalHeadingHi || UI_TEXT.hi.sharePortalHeading,
      sharePortalSubEn: siteSettings.sharePortalSubEn || UI_TEXT.en.sharePortalSub,
      sharePortalSubHi: siteSettings.sharePortalSubHi || UI_TEXT.hi.sharePortalSub,
      footerTaglineEn: siteSettings.footerTaglineEn || UI_TEXT.en.footerTagline,
      footerTaglineHi: siteSettings.footerTaglineHi || UI_TEXT.hi.footerTagline,
      showElectionStrip: siteSettings.showElectionStrip ?? true,
      showReportersStrip: siteSettings.showReportersStrip ?? true,
      showShareBanner: siteSettings.showShareBanner ?? true,
    });
  }, [siteSettings]);

  const isRootAdmin =
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const isAdmin = isRootAdmin;
  const isStaff = isAdmin || profile?.role === 'moderator';

  const privateByUid = useMemo(() => {
    const map = new Map<string, UserPrivate>();
    allUsersPrivate.forEach((p) => map.set(p.uid, p));
    return map;
  }, [allUsersPrivate]);

  // Real Analytics Derived from Live Collections
  const analytics = useMemo(() => {
    const published = allStories.filter((s) => s.status === 'published');
    const pendingStories = allStories.filter(
      (s) => s.status === 'pending_review' || s.status === 'changes_requested'
    );
    const pendingSubmissions = allSubmissions.filter((s) => s.status === 'pending');
    const pendingReporters = allUsersPublic.filter((u) => u.reporterStatus === 'pending');
    const approvedReporters = allUsersPublic.filter((u) => u.reporterStatus === 'approved');

    const totalViews = allStories.reduce((acc, s) => acc + (s.viewCount || 0), 0);
    const totalLikes = allStories.reduce((acc, s) => acc + (s.likeCount || 0), 0);

    const byCategory = CATEGORIES.map((cat) => {
      const items = allStories.filter((s) => s.category === cat);
      const views = items.reduce((acc, s) => acc + (s.viewCount || 0), 0);
      return {
        category: cat,
        count: items.length,
        publishedCount: items.filter((s) => s.status === 'published').length,
        views,
      };
    });

    const maxCategoryCount = Math.max(1, ...byCategory.map((c) => c.count));

    const articleCount = allStories.filter((s) => s.mediaType === 'article').length;
    const videoCount = allStories.filter((s) => s.mediaType === 'video').length;

    const topStories = [...published]
      .sort((a, b) => b.viewCount + b.likeCount * 5 - (a.viewCount + a.likeCount * 5))
      .slice(0, 6);

    return {
      publishedCount: published.length,
      pendingTotal: pendingStories.length + pendingSubmissions.length + pendingReporters.length,
      pendingStoriesCount: pendingStories.length,
      pendingSubmissionsCount: pendingSubmissions.length,
      pendingReportersCount: pendingReporters.length,
      approvedReportersCount: approvedReporters.length,
      totalViews,
      totalLikes,
      byCategory,
      maxCategoryCount,
      articleCount,
      videoCount,
      topStories,
    };
  }, [allStories, allSubmissions, allUsersPublic]);

  const filteredStories = useMemo(() => {
    if (storyStatusFilter === 'all') return allStories;
    return allStories.filter((s) => s.status === storyStatusFilter);
  }, [allStories, storyStatusFilter]);

  const filteredSubmissions = useMemo(() => {
    if (subStatusFilter === 'all') return allSubmissions;
    return allSubmissions.filter((s) => s.status === subStatusFilter);
  }, [allSubmissions, subStatusFilter]);

  const logAction = async (
    actionType: ModerationActionType,
    targetType: 'user' | 'story' | 'submission' | 'system',
    targetId: string,
    targetTitle: string,
    note: string
  ) => {
    if (!user) return;
    const logId = generateSafeId('log');
    await setDoc(doc(db, 'moderation_logs', logId), {
      id: logId,
      actorId: user.uid,
      actorName: sanitizeText(
        profile?.displayName || user.displayName || 'Editorial Staff',
        VALIDATION_LIMITS.displayNameMax
      ),
      actionType,
      targetType,
      targetId: sanitizeText(targetId, VALIDATION_LIMITS.idMax),
      targetTitle: sanitizeText(targetTitle || targetId, VALIDATION_LIMITS.headlineMax),
      note: sanitizeText(note, VALIDATION_LIMITS.logNoteMax),
      createdAt: serverTimestamp(),
    });
  };

  const handleModerateStory = async (story: Story, newStatus: StoryStatus) => {
    if (!user) return;
    if (!isAdmin && (newStatus === 'published' || story.status === 'published' || story.status === 'rejected')) {
      setToast('प्रकाशन अधिकार केवल एडमिन (iyvjaipur002@gmail.com) के पास सुरक्षित है।');
      return;
    }
    setBusyId(story.id);
    const note = sanitizeText(noteInputs[story.id] || '', VALIDATION_LIMITS.moderationNoteMax);
    try {
      await updateDoc(doc(db, 'stories', story.id), {
        status: newStatus,
        moderationNote: note,
        moderatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      const actionMap: Record<StoryStatus, ModerationActionType> = {
        published: 'publish_story',
        changes_requested: 'request_changes',
        rejected: 'reject_story',
        pending_review: 'request_changes',
      };
      await logAction(
        actionMap[newStatus],
        'story',
        story.id,
        story.titleEn,
        note || `Status set to ${newStatus}`
      );
      setToast(`${story.titleHi || story.titleEn} -> ${STORY_STATUS_LABELS[newStatus][language]}`);
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stories/${story.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFeatured = async (story: Story) => {
    if (!user || !isAdmin) {
      setToast('प्रमुख (Featured) करने का अधिकार केवल एडमिन के पास है।');
      return;
    }
    setBusyId(story.id);
    try {
      await updateDoc(doc(db, 'stories', story.id), {
        isFeatured: !story.isFeatured,
        updatedAt: serverTimestamp(),
      });
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stories/${story.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleTranslateCreate = async (source: 'prompt' | 'fields') => {
    if (translatingCreate) return;
    const hasPrompt = Boolean(rawHindiPrompt.trim());
    const hasFields = Boolean(
      createStoryForm.titleHi.trim() ||
        createStoryForm.summaryHi.trim() ||
        createStoryForm.bodyHi.trim()
    );

    if (source === 'prompt' && !hasPrompt) {
      setToast(
        language === 'hi'
          ? 'कृपया पहले ऊपर दिए बॉक्स में हिन्दी समाचार लिखें या पेस्ट करें।'
          : 'Please enter or paste Hindi news in the prompt box first.'
      );
      return;
    }

    if (source === 'fields' && !hasFields) {
      setToast(
        language === 'hi'
          ? 'कृपया पहले हिन्दी शीर्षक, सारांश या पूरा लेख भरें।'
          : 'Please fill in Hindi headline, summary, or body first.'
      );
      return;
    }

    setTranslatingCreate(true);
    try {
      const translated = await translateHindiNewsToEnglish(
        source === 'prompt'
          ? {
              rawHindiNews: rawHindiPrompt.trim(),
              mediaType: createStoryForm.mediaType,
            }
          : {
              titleHi: createStoryForm.titleHi.trim(),
              summaryHi: createStoryForm.summaryHi.trim(),
              bodyHi: createStoryForm.bodyHi.trim(),
              mediaType: createStoryForm.mediaType,
            }
      );

      setCreateStoryForm((prev) => ({
        ...prev,
        titleHi: translated.titleHi || prev.titleHi,
        summaryHi: translated.summaryHi || prev.summaryHi,
        bodyHi: translated.bodyHi || prev.bodyHi,
        titleEn: translated.titleEn,
        summaryEn: translated.summaryEn,
        bodyEn: translated.bodyEn,
        category: source === 'prompt' ? translated.suggestedCategory : prev.category,
        readOrDuration:
          source === 'prompt' ? translated.suggestedReadTime : prev.readOrDuration,
      }));
      setToast(
        language === 'hi'
          ? 'AI ने हिन्दी समाचार से अंग्रेज़ी अनुवाद तैयार कर दिया है।'
          : 'AI converted your Hindi news into publication-grade English.'
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : language === 'hi'
          ? 'हिन्दी से अंग्रेज़ी अनुवाद में त्रुटि हुई।'
          : 'Failed to translate Hindi news to English.'
      );
    } finally {
      setTranslatingCreate(false);
    }
  };

  const handleTranslateEdit = async () => {
    if (translatingEdit) return;
    if (
      !editForm.titleHi.trim() &&
      !editForm.summaryHi.trim() &&
      !editForm.bodyHi.trim()
    ) {
      setToast(
        language === 'hi'
          ? 'कृपया पहले हिन्दी शीर्षक, सारांश या लेख भरें।'
          : 'Please enter Hindi content before translating to English.'
      );
      return;
    }

    setTranslatingEdit(true);
    try {
      const translated = await translateHindiNewsToEnglish({
        titleHi: editForm.titleHi.trim(),
        summaryHi: editForm.summaryHi.trim(),
        bodyHi: editForm.bodyHi.trim(),
        mediaType: editForm.mediaType,
      });

      setEditForm((prev) => ({
        ...prev,
        titleHi: translated.titleHi || prev.titleHi,
        summaryHi: translated.summaryHi || prev.summaryHi,
        bodyHi: translated.bodyHi || prev.bodyHi,
        titleEn: translated.titleEn,
        summaryEn: translated.summaryEn,
        bodyEn: translated.bodyEn,
      }));
      setToast(
        language === 'hi'
          ? 'हिन्दी पाठ से अंग्रेज़ी अनुवाद अपडेट हो गया है।'
          : 'English fields updated from Hindi news.'
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : language === 'hi'
          ? 'हिन्दी से अंग्रेज़ी अनुवाद में त्रुटि हुई।'
          : 'Failed to translate Hindi news to English.'
      );
    } finally {
      setTranslatingEdit(false);
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff || creatingStory) return;
    if (uploadingCreatePhoto || uploadingCreateVideo) {
      setToast('कृपया फ़ोटो/वीडियो अपलोड पूरा होने दें, फिर प्रकाशित करें।');
      return;
    }

    const safeCoverUrl = sanitizeSafeUrl(
      createStoryForm.coverImageUrl,
      VALIDATION_LIMITS.coverImageUrlMax,
      { allowRelative: true }
    );
    const safeVideoUrl = sanitizeSafeUrl(
      createStoryForm.videoUrl,
      VALIDATION_LIMITS.videoUrlMax
    );
    if (
      (createStoryForm.coverImageUrl.trim() && !safeCoverUrl) ||
      (createStoryForm.videoUrl.trim() && !safeVideoUrl)
    ) {
      setToast(
        language === 'hi'
          ? 'अमान्य मीडिया URL: केवल https:// या मान्य पोर्टल इमेज पथ स्वीकार्य हैं।'
          : 'Invalid media URL: only https:// URLs or valid portal asset paths are permitted.'
      );
      return;
    }

    let resolvedForm = { ...createStoryForm };
    const hasPrompt = Boolean(rawHindiPrompt.trim());
    const hasHindiFields = Boolean(
      resolvedForm.titleHi.trim() ||
        resolvedForm.summaryHi.trim() ||
        resolvedForm.bodyHi.trim()
    );

    // If admin pasted a single raw Hindi news block, derive title/summary/body instantly
    if (hasPrompt && !hasHindiFields) {
      const promptText = rawHindiPrompt.trim();
      const firstLine = promptText.split('\n').find((l) => l.trim()) || promptText;
      resolvedForm = {
        ...resolvedForm,
        titleHi: firstLine.slice(0, 140),
        summaryHi: promptText.slice(0, 320),
        bodyHi: promptText,
      };
    }

    const storyId = generateSafeId('story');
    const titleHi = sanitizeText(resolvedForm.titleHi || resolvedForm.titleEn, VALIDATION_LIMITS.titleHiMax);
    const bodyHi = sanitizeText(resolvedForm.bodyHi || resolvedForm.bodyEn, VALIDATION_LIMITS.bodyMax);
    const rawSummary = resolvedForm.summaryHi.trim() || bodyHi.slice(0, 300) || titleHi;
    const summaryHi = sanitizeText(rawSummary || resolvedForm.summaryEn, VALIDATION_LIMITS.summaryHiMax);

    // Keep legacy Firestore English fields populated cleanly from Hindi when empty
    const titleEn = sanitizeText(resolvedForm.titleEn || titleHi, VALIDATION_LIMITS.titleEnMax);
    const summaryEn = sanitizeText(resolvedForm.summaryEn || summaryHi, VALIDATION_LIMITS.summaryEnMax);
    const bodyEn = sanitizeText(resolvedForm.bodyEn || bodyHi, VALIDATION_LIMITS.bodyMax);

    if (!titleHi || !bodyHi) {
      setCreatingStory(false);
      setToast('कृपया कम से कम हिन्दी शीर्षक और पूरा समाचार (या ऊपर वाला एक-बॉक्स) भरें।');
      return;
    }

    const authorName = sanitizeText(
      resolvedForm.authorName || profile?.displayName || user.displayName || 'Editorial Desk',
      VALIDATION_LIMITS.displayNameMax
    );
    const authorCity = sanitizeText(
      resolvedForm.authorCity || profile?.city || 'Jaipur, Rajasthan',
      VALIDATION_LIMITS.cityMax
    );

    const effectiveStatus: 'published' | 'pending_review' =
      isAdmin ? resolvedForm.status : 'pending_review';
    const effectiveFeatured = isAdmin ? Boolean(resolvedForm.isFeatured) : false;

    setCreatingStory(true);
    try {
      await setDoc(doc(db, 'stories', storyId), {
        id: storyId,
        authorId: user.uid,
        authorName,
        authorCity,
        mediaType: resolvedForm.mediaType,
        category: resolvedForm.category,
        titleEn,
        titleHi,
        summaryEn,
        summaryHi,
        bodyEn,
        bodyHi,
        coverImageUrl: safeCoverUrl,
        videoUrl: safeVideoUrl,
        readOrDuration: sanitizeText(
          resolvedForm.readOrDuration ||
            (resolvedForm.mediaType === 'video' ? '04:00' : '4 min read'),
          VALIDATION_LIMITS.readOrDurationMax
        ),
        isFeatured: effectiveFeatured,
        status: effectiveStatus,
        moderationNote: '',
        moderatedBy: effectiveStatus === 'published' ? user.uid : '',
        likeCount: 0,
        viewCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await logAction(
        effectiveStatus === 'published' ? 'publish_story' : 'request_changes',
        'story',
        storyId,
        titleEn,
        `Created ${resolvedForm.mediaType} (${effectiveStatus})`
      );

      setRawHindiPrompt('');
      setCreateStoryForm({
        authorName: '',
        authorCity: 'Jaipur, Rajasthan',
        mediaType: 'article',
        category: 'civic',
        titleEn: '',
        titleHi: '',
        summaryEn: '',
        summaryHi: '',
        bodyEn: '',
        bodyHi: '',
        coverImageUrl: EDITORIAL_IMAGES[0]?.url || '',
        videoUrl: '',
        readOrDuration: '4 min read',
        isFeatured: false,
        status: 'published',
      });
      setShowCreateStory(true);
      setToast(
        effectiveStatus === 'published'
          ? 'समाचार सफलतापूर्वक प्रकाशित हो गया है और अब लाइव न्यूज़ पोर्टल पर दिख रहा है।'
          : 'समाचार समीक्षा के लिए सुरक्षित भेजा गया है — प्रकाशन केवल एडमिन द्वारा होगा।'
      );
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `stories/${storyId}`);
    } finally {
      setCreatingStory(false);
    }
  };

  const openStoryEditor = (story: Story) => {
    setEditingStory(story);
    setEditForm({
      authorName: story.authorName,
      authorCity: story.authorCity,
      mediaType: story.mediaType,
      category: story.category,
      titleEn: story.titleEn,
      titleHi: story.titleHi,
      summaryEn: story.summaryEn,
      summaryHi: story.summaryHi,
      bodyEn: story.bodyEn,
      bodyHi: story.bodyHi,
      coverImageUrl: story.coverImageUrl,
      videoUrl: story.videoUrl,
      readOrDuration: story.readOrDuration,
      isFeatured: story.isFeatured,
      status: story.status,
    });
  };

  const handleSaveStoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingStory) return;
    if (!isAdmin) {
      setToast('प्रकाशन व समाचार संपादन अधिकार केवल एडमिन (iyvjaipur002@gmail.com) के पास है।');
      return;
    }
    if (uploadingEditPhoto || uploadingEditVideo) {
      setToast('कृपया फ़ोटो/वीडियो अपलोड पूरा होने दें, फिर अपडेट सहेजें।');
      return;
    }
    const safeCoverUrl = sanitizeSafeUrl(editForm.coverImageUrl, VALIDATION_LIMITS.coverImageUrlMax, {
      allowRelative: true,
    });
    const safeVideoUrl = sanitizeSafeUrl(editForm.videoUrl, VALIDATION_LIMITS.videoUrlMax);
    if ((editForm.coverImageUrl.trim() && !safeCoverUrl) || (editForm.videoUrl.trim() && !safeVideoUrl)) {
      setToast(
        language === 'hi'
          ? 'अमान्य मीडिया URL: केवल https:// या मान्य पोर्टल इमेज पथ स्वीकार्य हैं।'
          : 'Invalid media URL: only https:// URLs or valid portal asset paths are permitted.'
      );
      return;
    }

    let resolvedEdit = { ...editForm };
    const hasHindiEdit = Boolean(
      resolvedEdit.titleHi.trim() ||
        resolvedEdit.summaryHi.trim() ||
        resolvedEdit.bodyHi.trim()
    );
    const missingEnglishEdit =
      !resolvedEdit.titleEn.trim() ||
      !resolvedEdit.summaryEn.trim() ||
      !resolvedEdit.bodyEn.trim();

    if (missingEnglishEdit && hasHindiEdit) {
      setBusyId(editingStory.id);
      try {
        const translated = await translateHindiNewsToEnglish({
          titleHi: resolvedEdit.titleHi.trim(),
          summaryHi: resolvedEdit.summaryHi.trim(),
          bodyHi: resolvedEdit.bodyHi.trim(),
          mediaType: resolvedEdit.mediaType,
        });
        resolvedEdit = {
          ...resolvedEdit,
          titleHi: resolvedEdit.titleHi.trim() || translated.titleHi,
          summaryHi: resolvedEdit.summaryHi.trim() || translated.summaryHi,
          bodyHi: resolvedEdit.bodyHi.trim() || translated.bodyHi,
          titleEn: resolvedEdit.titleEn.trim() || translated.titleEn,
          summaryEn: resolvedEdit.summaryEn.trim() || translated.summaryEn,
          bodyEn: resolvedEdit.bodyEn.trim() || translated.bodyEn,
        };
        setEditForm(resolvedEdit);
      } catch {
        // Hindi-only portal fallback: mirror Hindi fields into legacy English DB columns
        resolvedEdit = {
          ...resolvedEdit,
          titleEn: resolvedEdit.titleEn.trim() || resolvedEdit.titleHi.trim(),
          summaryEn: resolvedEdit.summaryEn.trim() || resolvedEdit.summaryHi.trim(),
          bodyEn: resolvedEdit.bodyEn.trim() || resolvedEdit.bodyHi.trim(),
        };
      }
    }

    const cleanTitleHi = sanitizeText(resolvedEdit.titleHi || resolvedEdit.titleEn, VALIDATION_LIMITS.titleHiMax);
    const cleanSummaryHi = sanitizeText(resolvedEdit.summaryHi || resolvedEdit.summaryEn, VALIDATION_LIMITS.summaryHiMax);
    const cleanBodyHi = sanitizeText(resolvedEdit.bodyHi || resolvedEdit.bodyEn, VALIDATION_LIMITS.bodyMax);
    const cleanTitleEn = sanitizeText(resolvedEdit.titleEn || cleanTitleHi, VALIDATION_LIMITS.titleEnMax);
    const cleanSummaryEn = sanitizeText(resolvedEdit.summaryEn || cleanSummaryHi, VALIDATION_LIMITS.summaryEnMax);
    const cleanBodyEn = sanitizeText(resolvedEdit.bodyEn || cleanBodyHi, VALIDATION_LIMITS.bodyMax);

    if (!cleanTitleHi || !cleanSummaryHi || !cleanBodyHi) {
      setBusyId(null);
      setToast('कृपया हिन्दी शीर्षक, सारांश और पूरा लेख भरें।');
      return;
    }

    setBusyId(editingStory.id);
    try {
      await updateDoc(doc(db, 'stories', editingStory.id), {
        authorName: sanitizeText(
          resolvedEdit.authorName || editingStory.authorName,
          VALIDATION_LIMITS.displayNameMax
        ),
        authorCity: sanitizeText(
          resolvedEdit.authorCity || editingStory.authorCity,
          VALIDATION_LIMITS.cityMax
        ),
        mediaType: resolvedEdit.mediaType,
        category: resolvedEdit.category,
        titleEn: cleanTitleEn,
        titleHi: cleanTitleHi,
        summaryEn: cleanSummaryEn,
        summaryHi: cleanSummaryHi,
        bodyEn: cleanBodyEn,
        bodyHi: cleanBodyHi,
        coverImageUrl: safeCoverUrl,
        videoUrl: safeVideoUrl,
        readOrDuration: sanitizeText(resolvedEdit.readOrDuration || '4 min read', VALIDATION_LIMITS.readOrDurationMax),
        isFeatured: Boolean(resolvedEdit.isFeatured),
        status: resolvedEdit.status,
        moderatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await logAction(
        'publish_story',
        'story',
        editingStory.id,
        cleanTitleEn,
        `Admin edited story (${resolvedEdit.status})`
      );
      setToast(
        language === 'hi'
          ? 'समाचार सफलतापूर्वक संपादित और अपडेट किया गया।'
          : 'Story updated and synced live to the portal.'
      );
      setEditingStory(null);
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stories/${editingStory.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    if (!user || !isAdmin) return;
    setBusyId(storyId);
    try {
      await deleteDoc(doc(db, 'stories', storyId));
      setConfirmDeleteId(null);
      setToast(language === 'hi' ? 'समाचार हटाया गया।' : 'Story removed from portal.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stories/${storyId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSubmission = async (subId: string) => {
    if (!user || !isAdmin) return;
    setBusyId(subId);
    try {
      await deleteDoc(doc(db, 'submissions', subId));
      setConfirmDeleteId(null);
      setToast(language === 'hi' ? 'सबमिशन हटाया गया।' : 'Submission deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `submissions/${subId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleModerateSubmission = async (sub: Submission, newStatus: SubmissionStatus) => {
    if (!user) return;
    setBusyId(sub.id);
    const note = sanitizeText(noteInputs[sub.id] || '', VALIDATION_LIMITS.reviewerNoteMax);
    try {
      await updateDoc(doc(db, 'submissions', sub.id), {
        status: newStatus,
        reviewerNote: note,
        reviewedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await logAction(
        newStatus === 'approved' ? 'approve_submission' : 'reject_submission',
        'submission',
        sub.id,
        sub.headline,
        note || `Submission ${newStatus}`
      );
      setToast(`${sub.headline} -> ${SUBMISSION_STATUS_LABELS[newStatus][language]}`);
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `submissions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReporterApproval = async (
    targetUser: UserPublic,
    approve: boolean
  ) => {
    if (!user || !isAdmin) return;
    setBusyId(targetUser.uid);
    try {
      await updateDoc(doc(db, 'users_public', targetUser.uid), {
        role: approve ? (targetUser.role === 'reader' ? 'reporter' : targetUser.role) : 'reader',
        reporterStatus: approve ? 'approved' : 'rejected',
        updatedAt: serverTimestamp(),
      });
      await logAction(
        approve ? 'approve_reporter' : 'reject_reporter',
        'user',
        targetUser.uid,
        targetUser.displayName,
        approve ? 'Reporter accredited' : 'Reporter application declined'
      );
      setToast(
        `${targetUser.displayName}: ${
          approve
            ? REPORTER_STATUS_LABELS.approved[language]
            : REPORTER_STATUS_LABELS.rejected[language]
        }`
      );
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users_public/${targetUser.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeRole = async (targetUser: UserPublic, newRole: UserRole) => {
    if (!user || !isAdmin) return;
    if (targetUser.uid === user.uid || newRole === 'admin') return;
    setBusyId(targetUser.uid);
    try {
      const nextReporterStatus =
        newRole === 'reporter' || newRole === 'moderator'
          ? 'approved'
          : targetUser.reporterStatus;
      await updateDoc(doc(db, 'users_public', targetUser.uid), {
        role: newRole,
        reporterStatus: nextReporterStatus,
        updatedAt: serverTimestamp(),
      });
      await logAction(
        'change_role',
        'user',
        targetUser.uid,
        targetUser.displayName,
        `Role updated to ${newRole}`
      );
      setToast(`${targetUser.displayName} -> ${ROLE_LABELS[newRole][language]}`);
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users_public/${targetUser.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedStarterStories = async () => {
    if (!user || !isAdmin || seeding) return;
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      for (const s of STARTER_STORIES) {
        const storyId = s.id;
        batch.set(doc(db, 'stories', storyId), {
          id: storyId,
          authorId: user.uid,
          authorName: s.authorName,
          authorCity: s.authorCity,
          mediaType: s.mediaType,
          category: s.category,
          titleEn: s.titleEn,
          titleHi: s.titleHi,
          summaryEn: s.summaryEn,
          summaryHi: s.summaryHi,
          bodyEn: s.bodyEn,
          bodyHi: s.bodyHi,
          coverImageUrl: s.coverImageUrl,
          videoUrl: s.videoUrl,
          readOrDuration: s.readOrDuration,
          isFeatured: s.isFeatured,
          status: 'published',
          moderationNote: '',
          moderatedBy: user.uid,
          likeCount: 0,
          viewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAction(
        'seed_portal',
        'system',
        'starter_editions',
        'Starter Bilingual Editions',
        'Published 6 starter Hindi & English stories to Firestore'
      );
      setToast(
        language === 'hi'
          ? '6 प्रारंभिक द्विभाषी समाचार सफलतापूर्वक डेटाबेस में सहेजे गए।'
          : '6 starter bilingual editions published to Firestore.'
      );
      await onRefreshAdminData();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stories');
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    const safeLogoUrl = sanitizeSafeUrl(
      settingsForm.logoUrl,
      VALIDATION_LIMITS.photoUrlMax,
      { allowRelative: true }
    );
    if (settingsForm.logoUrl.trim() && !safeLogoUrl) {
      setToast(
        language === 'hi'
          ? 'अमान्य लोगो URL: केवल https:// या मान्य पोर्टल इमेज पथ स्वीकार्य हैं।'
          : 'Invalid logo URL: only https:// URLs or valid portal asset paths are permitted.'
      );
      return;
    }

    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'site_settings', 'main'), {
        id: 'main',
        portalTitleEn: sanitizeText(
          settingsForm.portalTitleEn || UI_TEXT.en.brandName,
          VALIDATION_LIMITS.portalTitleEnMax
        ),
        portalTitleHi: sanitizeText(
          settingsForm.portalTitleHi || UI_TEXT.hi.brandName,
          VALIDATION_LIMITS.portalTitleHiMax
        ),
        editionTaglineEn: sanitizeText(
          settingsForm.editionTaglineEn,
          VALIDATION_LIMITS.editionTaglineEnMax
        ),
        editionTaglineHi: sanitizeText(
          settingsForm.editionTaglineHi,
          VALIDATION_LIMITS.editionTaglineHiMax
        ),
        logoUrl: safeLogoUrl,
        breakingEnabled: Boolean(settingsForm.breakingEnabled),
        breakingCustomEn: sanitizeText(
          settingsForm.breakingCustomEn,
          VALIDATION_LIMITS.breakingCustomEnMax
        ),
        breakingCustomHi: sanitizeText(
          settingsForm.breakingCustomHi,
          VALIDATION_LIMITS.breakingCustomHiMax
        ),
        liveEnabled: Boolean(settingsForm.liveEnabled),
        liveHeadingEn: sanitizeText(
          settingsForm.liveHeadingEn,
          VALIDATION_LIMITS.liveHeadingEnMax
        ),
        liveHeadingHi: sanitizeText(
          settingsForm.liveHeadingHi,
          VALIDATION_LIMITS.liveHeadingHiMax
        ),
        liveSubEn: sanitizeText(settingsForm.liveSubEn, VALIDATION_LIMITS.liveSubEnMax),
        liveSubHi: sanitizeText(settingsForm.liveSubHi, VALIDATION_LIMITS.liveSubHiMax),
        videoDeskHeadingEn: sanitizeText(
          settingsForm.videoDeskHeadingEn,
          VALIDATION_LIMITS.sectionHeadingEnMax
        ),
        videoDeskHeadingHi: sanitizeText(
          settingsForm.videoDeskHeadingHi,
          VALIDATION_LIMITS.sectionHeadingHiMax
        ),
        videoDeskSubEn: sanitizeText(
          settingsForm.videoDeskSubEn,
          VALIDATION_LIMITS.sectionSubEnMax
        ),
        videoDeskSubHi: sanitizeText(
          settingsForm.videoDeskSubHi,
          VALIDATION_LIMITS.sectionSubHiMax
        ),
        sharePortalHeadingEn: sanitizeText(
          settingsForm.sharePortalHeadingEn,
          VALIDATION_LIMITS.sectionHeadingEnMax
        ),
        sharePortalHeadingHi: sanitizeText(
          settingsForm.sharePortalHeadingHi,
          VALIDATION_LIMITS.sectionHeadingHiMax
        ),
        sharePortalSubEn: sanitizeText(
          settingsForm.sharePortalSubEn,
          VALIDATION_LIMITS.sectionSubEnMax
        ),
        sharePortalSubHi: sanitizeText(
          settingsForm.sharePortalSubHi,
          VALIDATION_LIMITS.sectionSubHiMax
        ),
        footerTaglineEn: sanitizeText(
          settingsForm.footerTaglineEn,
          VALIDATION_LIMITS.footerTaglineEnMax
        ),
        footerTaglineHi: sanitizeText(
          settingsForm.footerTaglineHi,
          VALIDATION_LIMITS.footerTaglineHiMax
        ),
        showElectionStrip: Boolean(settingsForm.showElectionStrip),
        showReportersStrip: Boolean(settingsForm.showReportersStrip),
        showShareBanner: Boolean(settingsForm.showShareBanner),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      await logAction(
        'update_settings',
        'system',
        'site_settings_main',
        'Website Settings',
        'Updated portal branding, logo, headings, visibility toggles, and breaking ticker'
      );
      setToast(
        language === 'hi'
          ? 'वेबसाइट सेटिंग्स सहेजी गईं और पोर्टल पर लाइव अपडेट हो गईं।'
          : 'Website settings saved and synced live across the portal.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'site_settings/main');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeedElections = async () => {
    if (!user || !isAdmin || seedingElections) return;
    setSeedingElections(true);
    try {
      const batch = writeBatch(db);
      for (const r of STARTER_ELECTION_RACES) {
        batch.set(doc(db, 'election_races', r.id), {
          id: r.id,
          titleEn: r.titleEn,
          titleHi: r.titleHi,
          regionEn: r.regionEn,
          regionHi: r.regionHi,
          status: r.status,
          totalSeats: r.totalSeats,
          declaredSeats: r.declaredSeats,
          turnoutPercent: r.turnoutPercent,
          youthVoterPercent: r.youthVoterPercent,
          highlightEn: r.highlightEn,
          highlightHi: r.highlightHi,
          contenders: r.contenders,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'election_polls', STARTER_ELECTION_POLL.id), {
        id: STARTER_ELECTION_POLL.id,
        questionEn: STARTER_ELECTION_POLL.questionEn,
        questionHi: STARTER_ELECTION_POLL.questionHi,
        optionsEn: STARTER_ELECTION_POLL.optionsEn,
        optionsHi: STARTER_ELECTION_POLL.optionsHi,
        optionVotes: [0, 0, 0, 0],
        totalVotes: 0,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await logAction(
        'update_election',
        'system',
        'election_desk_seed',
        'Election Races & Youth Poll',
        'Initialized live Election Races and Youth Voter Poll in Firestore'
      );
      setToast(
        language === 'hi'
          ? 'लाइव चुनाव रेस और युवा मतदाता जनमत डेटाबेस में शुरू किए गए।'
          : 'Live election races and youth voter poll initialized in Firestore.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'election_races');
    } finally {
      setSeedingElections(false);
    }
  };

  const openRaceEditor = (race?: ElectionRace) => {
    if (race) {
      setEditingRaceId(race.id);
      setRaceForm({
        titleEn: race.titleEn,
        titleHi: race.titleHi,
        regionEn: race.regionEn,
        regionHi: race.regionHi,
        status: race.status,
        totalSeats: race.totalSeats,
        declaredSeats: race.declaredSeats,
        turnoutPercent: race.turnoutPercent,
        youthVoterPercent: race.youthVoterPercent,
        highlightEn: race.highlightEn,
        highlightHi: race.highlightHi,
        contenders: race.contenders.map((c) => ({ ...c })),
      });
    } else {
      setEditingRaceId('__new__');
      setRaceForm({
        titleEn: '',
        titleHi: '',
        regionEn: '',
        regionHi: '',
        status: 'live_counting',
        totalSeats: 100,
        declaredSeats: 0,
        turnoutPercent: 65,
        youthVoterPercent: 30,
        highlightEn: '',
        highlightHi: '',
        contenders: [
          {
            nameEn: 'Youth Reform Panel',
            nameHi: 'युवा सुधार पैनल',
            partyCode: 'YRP',
            colorHex: '#C2410C',
            seatsWon: 0,
            seatsLeading: 0,
            voteSharePercent: 50,
          },
          {
            nameEn: 'Civic Unity Front',
            nameHi: 'नागरिक एकता मोर्चा',
            partyCode: 'CUF',
            colorHex: '#1E3A8A',
            seatsWon: 0,
            seatsLeading: 0,
            voteSharePercent: 50,
          },
        ],
      });
    }
  };

  const handleSaveRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isStaff || !editingRaceId) return;
    const isNew = editingRaceId === '__new__';
    if (isNew && !isAdmin) return;

    const raceId = isNew ? generateSafeId('race') : editingRaceId;
    const cleanContenders = raceForm.contenders.slice(0, 8).map((c) => ({
      nameEn: sanitizeText(c.nameEn || 'Party', 80),
      nameHi: sanitizeText(c.nameHi || c.nameEn || 'दल', 100),
      partyCode: sanitizeText((c.partyCode || 'IND').toUpperCase(), 12),
      colorHex: c.colorHex || '#C2410C',
      seatsWon: Math.max(0, Math.round(Number(c.seatsWon) || 0)),
      seatsLeading: Math.max(0, Math.round(Number(c.seatsLeading) || 0)),
      voteSharePercent: Math.min(100, Math.max(0, Number(c.voteSharePercent) || 0)),
    }));
    const safeTotal = Math.max(1, Math.min(1000, Math.round(Number(raceForm.totalSeats) || 1)));
    const safeDeclared = Math.max(0, Math.min(safeTotal, Math.round(Number(raceForm.declaredSeats) || 0)));

    setBusyId(raceId);
    try {
      const payload = {
        id: raceId,
        titleEn: sanitizeText(raceForm.titleEn, VALIDATION_LIMITS.raceTitleEnMax),
        titleHi: sanitizeText(raceForm.titleHi, VALIDATION_LIMITS.raceTitleHiMax),
        regionEn: sanitizeText(raceForm.regionEn, VALIDATION_LIMITS.raceRegionEnMax),
        regionHi: sanitizeText(raceForm.regionHi, VALIDATION_LIMITS.raceRegionHiMax),
        status: raceForm.status,
        totalSeats: safeTotal,
        declaredSeats: safeDeclared,
        turnoutPercent: Math.min(100, Math.max(0, Number(raceForm.turnoutPercent) || 0)),
        youthVoterPercent: Math.min(100, Math.max(0, Number(raceForm.youthVoterPercent) || 0)),
        highlightEn: sanitizeText(raceForm.highlightEn, VALIDATION_LIMITS.raceHighlightEnMax),
        highlightHi: sanitizeText(raceForm.highlightHi, VALIDATION_LIMITS.raceHighlightHiMax),
        contenders: cleanContenders,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      if (isNew) {
        await setDoc(doc(db, 'election_races', raceId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'election_races', raceId), payload);
      }

      await logAction(
        'update_election',
        'system',
        raceId,
        payload.titleEn,
        isNew ? 'Created new live election race' : 'Updated live election race tally & status'
      );
      setEditingRaceId(null);
      setToast(
        language === 'hi'
          ? 'चुनाव डेटा सहेजा गया और लाइव डेस्क पर अपडेट हो गया।'
          : 'Election race saved and updated live on the portal.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `election_races/${raceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRace = async (raceId: string) => {
    if (!user || !isAdmin) return;
    setBusyId(raceId);
    try {
      await deleteDoc(doc(db, 'election_races', raceId));
      setConfirmDeleteId(null);
      setToast(language === 'hi' ? 'चुनाव रेस हटाई गई।' : 'Election race deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `election_races/${raceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const openPollEditor = (poll?: ElectionPoll) => {
    if (poll) {
      setEditingPollId(poll.id);
      setPollForm({
        questionEn: poll.questionEn,
        questionHi: poll.questionHi,
        optionsEn: [...poll.optionsEn],
        optionsHi: [...poll.optionsHi],
        isActive: poll.isActive,
      });
    } else {
      setEditingPollId('__new__');
      setPollForm({
        questionEn: '',
        questionHi: '',
        optionsEn: ['Youth Employment & Skill Drives', 'Transparent Campus Governance'],
        optionsHi: ['युवा रोजगार और कौशल अभियान', 'पारदर्शी कैंपस प्रशासन'],
        isActive: true,
      });
    }
  };

  const handleSavePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !editingPollId) return;
    const isNew = editingPollId === '__new__';
    const pollId = isNew ? generateSafeId('poll') : editingPollId;

    const cleanOptionsEn = pollForm.optionsEn
      .slice(0, 6)
      .map((o, i) => sanitizeText(o || `Option ${i + 1}`, VALIDATION_LIMITS.pollOptionEnMax));
    const cleanOptionsHi = pollForm.optionsHi
      .slice(0, cleanOptionsEn.length)
      .map((o, i) => sanitizeText(o || cleanOptionsEn[i], VALIDATION_LIMITS.pollOptionHiMax));

    if (cleanOptionsEn.length < 2) return;

    setBusyId(pollId);
    try {
      const qEn = sanitizeText(pollForm.questionEn, VALIDATION_LIMITS.pollQuestionEnMax);
      const qHi = sanitizeText(pollForm.questionHi || qEn, VALIDATION_LIMITS.pollQuestionHiMax);

      if (isNew) {
        await setDoc(doc(db, 'election_polls', pollId), {
          id: pollId,
          questionEn: qEn,
          questionHi: qHi,
          optionsEn: cleanOptionsEn,
          optionsHi: cleanOptionsHi,
          optionVotes: cleanOptionsEn.map(() => 0),
          totalVotes: 0,
          isActive: Boolean(pollForm.isActive),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'election_polls', pollId), {
          questionEn: qEn,
          questionHi: qHi,
          optionsEn: cleanOptionsEn,
          optionsHi: cleanOptionsHi,
          isActive: Boolean(pollForm.isActive),
          updatedAt: serverTimestamp(),
        });
      }

      await logAction(
        'update_election',
        'system',
        pollId,
        qEn,
        isNew ? 'Created new youth voter poll' : 'Updated youth voter poll question/options'
      );
      setEditingPollId(null);
      setToast(
        language === 'hi'
          ? 'जनमत सर्वेक्षण सहेजा गया और लाइव डेस्क पर अपडेट हो गया।'
          : 'Youth voter poll saved and synced live.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `election_polls/${pollId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!user || !isAdmin) return;
    setBusyId(pollId);
    try {
      await deleteDoc(doc(db, 'election_polls', pollId));
      setConfirmDeleteId(null);
      setToast(language === 'hi' ? 'जनमत सर्वेक्षण हटाया गया।' : 'Voter poll deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `election_polls/${pollId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePollActive = async (poll: ElectionPoll) => {
    if (!user || !isAdmin) return;
    setBusyId(poll.id);
    try {
      await updateDoc(doc(db, 'election_polls', poll.id), {
        isActive: !poll.isActive,
        updatedAt: serverTimestamp(),
      });
      await logAction(
        'update_election',
        'system',
        poll.id,
        poll.questionEn,
        `Poll active set to ${!poll.isActive}`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `election_polls/${poll.id}`);
    } finally {
      setBusyId(null);
    }
  };

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-stone-200 rounded-xl p-8 md:p-10 text-center space-y-4">
          <ShieldCheck className="w-9 h-9 text-orange-700 mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-zinc-900">{t.adminTitle}</h1>
          <p className="text-sm text-zinc-600 max-w-lg mx-auto">
            {language === 'hi'
              ? `एडमिन पोर्टल खोलने के लिए केवल अधिकृत एडमिन Google खाता (${BOOTSTRAPPED_ADMIN_EMAIL}) से साइन इन करें।`
              : `Sign in with the sole authorized administrator Google account (${BOOTSTRAPPED_ADMIN_EMAIL}) to access moderation, analytics, and website controls.`}
          </p>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            {language === 'hi' ? 'एडमिन लॉगिन करें' : 'Admin Sign In'}
          </button>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-zinc-500 mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-zinc-900">{t.adminTitle}</h1>
          <p className="text-sm text-zinc-600">{t.adminRestricted}</p>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminSection; label: string; badge?: number; icon: React.ReactNode }[] = [
    {
      id: 'analytics',
      label: t.tabAnalytics,
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'stories',
      label: t.tabStoryQueue,
      badge: analytics.pendingStoriesCount,
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'submissions',
      label: t.tabSubmissions,
      badge: analytics.pendingSubmissionsCount,
      icon: <Inbox className="w-4 h-4" />,
    },
    {
      id: 'reporters',
      label: t.tabReporters,
      badge: analytics.pendingReportersCount,
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'elections',
      label: t.tabElections,
      badge: electionRaces.length > 0 ? electionRaces.length : undefined,
      icon: <Vote className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: t.tabSettings,
      icon: <SlidersHorizontal className="w-4 h-4" />,
    },
    {
      id: 'audit',
      label: t.tabAudit,
      icon: <ShieldCheck className="w-4 h-4" />,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Sidebar Navigation */}
        <aside className="w-full lg:w-64 shrink-0 bg-white border border-stone-200 rounded-xl p-4 space-y-1">
          <div className="px-3 py-2 border-b border-stone-200 mb-2 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-500">
                {profile ? ROLE_LABELS[profile.role][language] : 'Admin'}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <Radio className="w-3.5 h-3.5" />
                {language === 'hi' ? 'लाइव सिंक' : 'Auto-Sync'}
              </span>
            </div>
            <h1 className="font-serif text-lg font-semibold text-zinc-900 leading-snug">
              {t.adminTitle}
            </h1>
          </div>

          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                section === item.id
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-700 hover:bg-stone-100 hover:text-zinc-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    section === item.id ? 'text-orange-300' : 'text-orange-700 font-semibold'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {toast && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-4">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* SECTION 1: ANALYTICS */}
          {section === 'analytics' && (
            <div className="space-y-6">
              {/* 4 KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-stone-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">{t.kpiPublished}</p>
                  <p className="font-mono text-3xl font-semibold text-zinc-900 tabular-nums">
                    {analytics.publishedCount}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {analytics.articleCount} articles · {analytics.videoCount} videos
                  </p>
                </div>

                <div className="bg-white border border-stone-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">{t.kpiPendingMod}</p>
                  <p className="font-mono text-3xl font-semibold text-orange-700 tabular-nums">
                    {analytics.pendingTotal}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {analytics.pendingStoriesCount} stories · {analytics.pendingSubmissionsCount} tips
                  </p>
                </div>

                <div className="bg-white border border-stone-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">{t.kpiReporters}</p>
                  <p className="font-mono text-3xl font-semibold text-zinc-900 tabular-nums">
                    {analytics.approvedReportersCount}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {analytics.pendingReportersCount} awaiting approval
                  </p>
                </div>

                <div className="bg-white border border-stone-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">{t.kpiEngagement}</p>
                  <p className="font-mono text-3xl font-semibold text-zinc-900 tabular-nums">
                    {analytics.totalViews.toLocaleString()}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {analytics.totalLikes.toLocaleString()} {t.likesLabel}
                  </p>
                </div>
              </div>

              {/* Category Coverage & Format Split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-serif text-lg font-semibold text-zinc-900">
                    {language === 'hi' ? 'विषय के अनुसार कवरेज' : 'Editorial Coverage by Beat'}
                  </h2>
                  <div className="space-y-3">
                    {analytics.byCategory.map((item) => {
                      const pct = Math.round((item.count / analytics.maxCategoryCount) * 100);
                      return (
                        <div key={item.category} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-zinc-800">
                              {CATEGORY_LABELS[item.category][language]}
                            </span>
                            <span className="font-mono text-zinc-600 tabular-nums">
                              {item.count} ({item.publishedCount} live · {item.views} views)
                            </span>
                          </div>
                          <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-orange-700 rounded-full transition-all"
                              style={{ width: `${Math.max(item.count > 0 ? 8 : 0, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-serif text-lg font-semibold text-zinc-900">
                    {language === 'hi' ? 'मीडिया प्रारूप और स्थिति' : 'Format & Workflow Pipeline'}
                  </h2>
                  <div className="space-y-3 text-sm divide-y divide-stone-100">
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-600">Articles (Text)</span>
                      <span className="font-mono font-medium tabular-nums">{analytics.articleCount}</span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-600">Video Reports</span>
                      <span className="font-mono font-medium tabular-nums">{analytics.videoCount}</span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-600">Pending Story Review</span>
                      <span className="font-mono font-medium text-amber-700 tabular-nums">
                        {analytics.pendingStoriesCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-600">Pending Community Tips</span>
                      <span className="font-mono font-medium text-amber-700 tabular-nums">
                        {analytics.pendingSubmissionsCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-zinc-600">Pending Reporter Apps</span>
                      <span className="font-mono font-medium text-amber-700 tabular-nums">
                        {analytics.pendingReportersCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Top Performing Stories Table */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h2 className="font-serif text-lg font-semibold text-zinc-900">
                  {language === 'hi' ? 'शीर्ष प्रकाशित समाचार' : 'Top Published Dispatches'}
                </h2>

                {analytics.topStories.length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    {language === 'hi'
                      ? 'डेटाबेस में अभी कोई प्रकाशित समाचार नहीं है।'
                      : 'No published dispatches in Firestore yet. Seed starter stories in Audit Log & Tools or approve reporter submissions.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-stone-200 text-xs text-zinc-500">
                          <th className="py-2.5 pr-4 font-medium">Headline</th>
                          <th className="py-2.5 px-3 font-medium">Author</th>
                          <th className="py-2.5 px-3 font-medium">Format</th>
                          <th className="py-2.5 px-3 font-medium text-right">Views</th>
                          <th className="py-2.5 pl-3 font-medium text-right">Likes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {analytics.topStories.map((s) => (
                          <tr key={s.id} className="hover:bg-stone-50">
                            <td className="py-3 pr-4 font-medium text-zinc-900">
                              <button
                                type="button"
                                onClick={() => onPreviewStory(s)}
                                className="text-left hover:text-orange-700 transition-colors cursor-pointer"
                              >
                                {language === 'hi' ? s.titleHi : s.titleEn}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-zinc-600 whitespace-nowrap">
                              {s.authorName}
                            </td>
                            <td className="py-3 px-3 text-zinc-600 whitespace-nowrap">
                              {s.mediaType === 'video' ? 'Video' : 'Article'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums">
                              {s.viewCount.toLocaleString()}
                            </td>
                            <td className="py-3 pl-3 text-right font-mono tabular-nums">
                              {s.likeCount.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 2: ALL NEWS CREATE, EDIT & MODERATION */}
          {section === 'stories' && (
            <div className="space-y-4">
              <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-zinc-900">
                      {t.tabStoryQueue}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {language === 'hi'
                        ? 'सभी समाचार और वीडियो यहीं से प्रकाशित करें, संपादित करें या हटाएं।'
                        : 'Publish new bilingual news & videos, edit any live headline or body, and moderate dispatches here.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateStory((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showCreateStory
                      ? language === 'hi'
                        ? 'फॉर्म बंद करें'
                        : 'Close Form'
                      : language === 'hi'
                      ? '+ नया समाचार / वीडियो जोड़ें'
                      : '+ Publish News / Video'}
                  </button>
                </div>

                <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
                  {(['all', 'pending_review', 'changes_requested', 'published', 'rejected'] as const).map(
                    (st) => {
                      const count =
                        st === 'all'
                          ? allStories.length
                          : allStories.filter((s) => s.status === st).length;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStoryStatusFilter(st)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            storyStatusFilter === st
                              ? 'bg-white text-zinc-900 shadow-xs'
                              : 'text-zinc-600 hover:text-zinc-900'
                          }`}
                        >
                          {st === 'all' ? (language === 'hi' ? 'सभी' : 'All') : STORY_STATUS_LABELS[st][language]}{' '}
                          <span className="font-mono text-[11px] opacity-75 tabular-nums">({count})</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {isAdmin && allStories.length === 0 && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <h3 className="font-serif text-base font-semibold text-zinc-900">
                      {t.seedStarterButton}
                    </h3>
                    <p className="text-xs text-zinc-700">{t.seedStarterDesc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedStarterStories()}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    {seeding ? '...' : t.seedStarterButton}
                  </button>
                </div>
              )}

              {showCreateStory && (
                <form
                  onSubmit={handleCreateStory}
                  className="bg-white border border-stone-300 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <div>
                      <h3 className="font-serif text-lg font-semibold text-zinc-900">
                        नया हिन्दी समाचार / वीडियो भेजें और तुरंत प्रकाशित करें
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        केवल हिन्दी में समाचार लिखें या पेस्ट करें और &ldquo;अभी प्रकाशित करें&rdquo; दबाएं — खबर तुरंत होमपेज पर लाइव हो जाएगी।
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateStory(false)}
                      className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick One-Box Hindi News Paste */}
                  <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-xl space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-zinc-900">
                        त्वरित मोड: एक ही बॉक्स में पूरा हिन्दी समाचार पेस्ट करें
                      </p>
                      <button
                        type="button"
                        disabled={translatingCreate || creatingStory || !rawHindiPrompt.trim()}
                        onClick={() => void handleTranslateCreate('prompt')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-orange-300 bg-white hover:bg-orange-100 disabled:opacity-50 text-orange-900 text-xs font-medium rounded-lg shrink-0 cursor-pointer"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        {translatingCreate ? 'तैयार हो रहा है...' : 'AI से शीर्षक व सारांश बनाएं'}
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={14500}
                      value={rawHindiPrompt}
                      onChange={(e) => setRawHindiPrompt(e.target.value)}
                      placeholder="यहाँ पूरा हिन्दी समाचार लिखें या पेस्ट करें... सीधे 'अभी प्रकाशित करें' दबाने पर पहली लाइन शीर्षक बन जाएगी।"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-orange-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                    />
                  </div>

                  <div className="space-y-3">
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.titleHiMax}
                      value={createStoryForm.titleHi}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, titleHi: e.target.value }))
                      }
                      placeholder="समाचार का शीर्षक (हिन्दी)"
                      className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                    />
                    <textarea
                      rows={2}
                      maxLength={VALIDATION_LIMITS.summaryHiMax}
                      value={createStoryForm.summaryHi}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, summaryHi: e.target.value }))
                      }
                      placeholder="संक्षिप्त सारांश (वैकल्पिक — खाली छोड़ने पर समाचार की शुरुआत से स्वतः बनेगा)"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                    />
                    <textarea
                      rows={5}
                      maxLength={VALIDATION_LIMITS.bodyMax}
                      value={createStoryForm.bodyHi}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, bodyHi: e.target.value }))
                      }
                      placeholder="पूरा समाचार लेख (हिन्दी)"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <select
                      value={createStoryForm.mediaType}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({
                          ...f,
                          mediaType: e.target.value as StoryMediaType,
                        }))
                      }
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    >
                      <option value="article">{MEDIA_LABELS.article.hi}</option>
                      <option value="video">{MEDIA_LABELS.video.hi}</option>
                    </select>
                    <select
                      value={createStoryForm.category}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({
                          ...f,
                          category: e.target.value as StoryCategory,
                        }))
                      }
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_LABELS[c].hi}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={createStoryForm.readOrDuration}
                      maxLength={VALIDATION_LIMITS.readOrDurationMax}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, readOrDuration: e.target.value }))
                      }
                      placeholder="पठन समय / वीडियो अवधि"
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    />
                    <select
                      value={isAdmin ? createStoryForm.status : 'pending_review'}
                      disabled={!isAdmin}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({
                          ...f,
                          status: e.target.value as 'published' | 'pending_review',
                        }))
                      }
                      className="px-3 py-2 text-xs bg-white disabled:bg-stone-100 border border-stone-300 rounded-lg"
                    >
                      {isAdmin && <option value="published">तुरंत प्रकाशित करें (केवल एडमिन)</option>}
                      <option value="pending_review">समीक्षा / ड्राफ्ट में भेजें</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.displayNameMax}
                      value={createStoryForm.authorName}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, authorName: e.target.value }))
                      }
                      placeholder="रिपोर्टर / डेस्क नाम (वैकल्पिक)"
                      className="px-3.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.cityMax}
                      value={createStoryForm.authorCity}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, authorCity: e.target.value }))
                      }
                      placeholder="शहर / राज्य (जैसे: जयपुर, राजस्थान)"
                      className="px-3.5 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <MediaUploadField
                      kind="photo"
                      value={createStoryForm.coverImageUrl}
                      onChange={(url) =>
                        setCreateStoryForm((f) => ({ ...f, coverImageUrl: url }))
                      }
                      userId={user?.uid || ''}
                      disabled={creatingStory}
                      onUploadingChange={setUploadingCreatePhoto}
                    />
                    <MediaUploadField
                      kind="video"
                      value={createStoryForm.videoUrl}
                      onChange={(url) =>
                        setCreateStoryForm((f) => ({
                          ...f,
                          videoUrl: url,
                          mediaType: 'video',
                        }))
                      }
                      userId={user?.uid || ''}
                      disabled={creatingStory}
                      onUploadingChange={setUploadingCreateVideo}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={
                        EDITORIAL_IMAGES.some((i) => i.url === createStoryForm.coverImageUrl)
                          ? createStoryForm.coverImageUrl
                          : ''
                      }
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, coverImageUrl: e.target.value }))
                      }
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    >
                      {EDITORIAL_IMAGES.map((img) => (
                        <option key={img.url} value={img.url}>
                          {img.labelHi}
                        </option>
                      ))}
                      <option value="">कस्टम / अपलोड की गई फ़ोटो</option>
                    </select>
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.coverImageUrlMax}
                      value={createStoryForm.coverImageUrl}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, coverImageUrl: e.target.value }))
                      }
                      placeholder="कवर फ़ोटो URL (https://...)"
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.videoUrlMax}
                      value={createStoryForm.videoUrl}
                      onChange={(e) =>
                        setCreateStoryForm((f) => ({ ...f, videoUrl: e.target.value }))
                      }
                      placeholder="वीडियो लिंक (YouTube / MP4)"
                      className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                    {isAdmin ? (
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createStoryForm.isFeatured}
                          onChange={(e) =>
                            setCreateStoryForm((f) => ({ ...f, isFeatured: e.target.checked }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span>फ्रंट पेज मुख्य स्लाइडशो / ब्रेकिंग में दिखाएं</span>
                      </label>
                    ) : (
                      <span className="text-xs text-zinc-500">
                        प्रकाशन अधिकार केवल एडमिन (iyvjaipur002@gmail.com) के पास है।
                      </span>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCreateStory(false)}
                        className="px-3 py-2 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                      >
                        रद्द करें
                      </button>
                      <button
                        type="submit"
                        disabled={
                          creatingStory ||
                          translatingCreate ||
                          uploadingCreatePhoto ||
                          uploadingCreateVideo
                        }
                        className="px-6 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {uploadingCreatePhoto || uploadingCreateVideo
                          ? 'मीडिया अपलोड जारी...'
                          : creatingStory
                          ? 'सहेजा जा रहा है...'
                          : isAdmin && createStoryForm.status === 'published'
                          ? 'अभी प्रकाशित करें'
                          : 'समीक्षा के लिए भेजें'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {filteredStories.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-zinc-500">
                  {language === 'hi'
                    ? 'इस फ़िल्टर में कोई समाचार नहीं है।'
                    : 'No dispatches in this moderation filter.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredStories.map((story) => (
                    <div
                      key={story.id}
                      className="bg-white border border-stone-200 rounded-xl p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                            <span className="inline-flex items-center gap-1 font-medium text-zinc-800">
                              {story.mediaType === 'video' ? (
                                <Film className="w-3.5 h-3.5 text-blue-900" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-orange-700" />
                              )}
                              {story.mediaType === 'video' ? 'Video Report' : 'Article'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{CATEGORY_LABELS[story.category][language]}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {story.authorName} ({story.authorCity})
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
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
                          <h3 className="font-serif text-xl font-semibold text-zinc-900">
                            {story.titleEn}
                          </h3>
                          <p className="text-sm text-zinc-700">{story.titleHi}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openStoryEditor(story)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 whitespace-nowrap cursor-pointer"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              संपादित करें
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onPreviewStory(story)}
                            className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 whitespace-nowrap cursor-pointer"
                          >
                            {language === 'hi' ? 'प्रीव्यू' : 'Preview'}
                          </button>
                          {isAdmin && (
                            confirmDeleteId === story.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyId === story.id}
                                  onClick={() => void handleDeleteStory(story.id)}
                                  className="px-2.5 py-1.5 text-xs font-medium bg-red-700 text-white rounded-lg cursor-pointer"
                                >
                                  {language === 'hi' ? 'पुष्टि करें' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                                >
                                  {language === 'hi' ? 'रद्द' : 'Cancel'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(story.id)}
                                aria-label="Delete story"
                                className="p-1.5 text-zinc-500 hover:text-red-700 border border-stone-300 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {editingStory?.id === story.id && (
                        <form
                          onSubmit={handleSaveStoryEdit}
                          className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2">
                            <span className="text-xs font-semibold text-zinc-800">
                              {language === 'hi' ? 'लाइव समाचार संपादन' : 'Edit Story Content'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={translatingEdit}
                                onClick={() => void handleTranslateEdit()}
                                className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange-700 hover:bg-orange-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg cursor-pointer"
                              >
                                <Languages className="w-3.5 h-3.5" />
                                {translatingEdit
                                  ? language === 'hi'
                                    ? 'अनुवाद जारी...'
                                    : 'Translating...'
                                  : language === 'hi'
                                  ? 'हिन्दी से अंग्रेज़ी अपडेट करें'
                                  : 'Translate Hindi → English'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStory(null)}
                                className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <select
                              value={editForm.mediaType}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, mediaType: e.target.value as StoryMediaType }))
                              }
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            >
                              <option value="article">{MEDIA_LABELS.article[language]}</option>
                              <option value="video">{MEDIA_LABELS.video[language]}</option>
                            </select>
                            <select
                              value={editForm.category}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, category: e.target.value as StoryCategory }))
                              }
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {CATEGORY_LABELS[c][language]}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={editForm.readOrDuration}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, readOrDuration: e.target.value }))
                              }
                              placeholder="5 min read / 04:00"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <select
                              value={editForm.status}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, status: e.target.value as StoryStatus }))
                              }
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            >
                              {(['published', 'pending_review', 'changes_requested', 'rejected'] as const).map(
                                (st) => (
                                  <option key={st} value={st}>
                                    {STORY_STATUS_LABELS[st][language]}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              required
                              maxLength={VALIDATION_LIMITS.displayNameMax}
                              value={editForm.authorName}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, authorName: e.target.value }))
                              }
                              placeholder="Author / Bureau Name"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <input
                              type="text"
                              required
                              maxLength={VALIDATION_LIMITS.cityMax}
                              value={editForm.authorCity}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, authorCity: e.target.value }))
                              }
                              placeholder="City / Bureau Location"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              required
                              value={editForm.titleHi}
                              onChange={(e) => setEditForm((f) => ({ ...f, titleHi: e.target.value }))}
                              placeholder="शीर्षक (हिन्दी)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <input
                              type="text"
                              value={editForm.titleEn}
                              onChange={(e) => setEditForm((f) => ({ ...f, titleEn: e.target.value }))}
                              placeholder="Headline (English — blank triggers auto-translate)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <textarea
                              rows={2}
                              required
                              value={editForm.summaryHi}
                              onChange={(e) => setEditForm((f) => ({ ...f, summaryHi: e.target.value }))}
                              placeholder="सारांश (हिन्दी)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <textarea
                              rows={2}
                              value={editForm.summaryEn}
                              onChange={(e) => setEditForm((f) => ({ ...f, summaryEn: e.target.value }))}
                              placeholder="Summary (English — blank triggers auto-translate)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <textarea
                              rows={4}
                              required
                              value={editForm.bodyHi}
                              onChange={(e) => setEditForm((f) => ({ ...f, bodyHi: e.target.value }))}
                              placeholder="लेख (हिन्दी)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <textarea
                              rows={4}
                              value={editForm.bodyEn}
                              onChange={(e) => setEditForm((f) => ({ ...f, bodyEn: e.target.value }))}
                              placeholder="Body (English — blank triggers auto-translate)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <MediaUploadField
                              kind="photo"
                              value={editForm.coverImageUrl}
                              onChange={(url) =>
                                setEditForm((f) => ({ ...f, coverImageUrl: url }))
                              }
                              userId={user?.uid || ''}
                              disabled={busyId === story.id}
                              onUploadingChange={setUploadingEditPhoto}
                            />
                            <MediaUploadField
                              kind="video"
                              value={editForm.videoUrl}
                              onChange={(url) =>
                                setEditForm((f) => ({
                                  ...f,
                                  videoUrl: url,
                                  mediaType: 'video',
                                }))
                              }
                              userId={user?.uid || ''}
                              disabled={busyId === story.id}
                              onUploadingChange={setUploadingEditVideo}
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <select
                              value={
                                EDITORIAL_IMAGES.some((i) => i.url === editForm.coverImageUrl)
                                  ? editForm.coverImageUrl
                                  : ''
                              }
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, coverImageUrl: e.target.value }))
                              }
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            >
                              {EDITORIAL_IMAGES.map((img) => (
                                <option key={img.url} value={img.url}>
                                  {language === 'hi' ? img.labelHi : img.labelEn}
                                </option>
                              ))}
                              <option value="">Custom / Uploaded</option>
                            </select>
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.coverImageUrlMax}
                              value={editForm.coverImageUrl}
                              onChange={(e) =>
                                setEditForm((f) => ({ ...f, coverImageUrl: e.target.value }))
                              }
                              placeholder="Cover Image URL (https://... or /assets/...)"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.videoUrlMax}
                              value={editForm.videoUrl}
                              onChange={(e) => setEditForm((f) => ({ ...f, videoUrl: e.target.value }))}
                              placeholder="Video / Social URL"
                              className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editForm.isFeatured}
                                onChange={(e) =>
                                  setEditForm((f) => ({ ...f, isFeatured: e.target.checked }))
                                }
                                className="rounded border-stone-300"
                              />
                              <span>
                                {language === 'hi'
                                  ? 'मुख्य स्लाइडशो में दिखाएं (Featured)'
                                  : 'Featured in Lead Slideshow'}
                              </span>
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingStory(null)}
                                className="px-3 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                              >
                                {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                              </button>
                              <button
                                type="submit"
                                disabled={
                                  busyId === story.id || uploadingEditPhoto || uploadingEditVideo
                                }
                                className="px-4 py-1.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg cursor-pointer"
                              >
                                {uploadingEditPhoto || uploadingEditVideo
                                  ? 'मीडिया अपलोड जारी...'
                                  : language === 'hi'
                                  ? 'सहेजें और अपडेट करें'
                                  : 'Save Live Changes'}
                              </button>
                            </div>
                          </div>
                        </form>
                      )}

                      <p className="text-sm text-zinc-600 line-clamp-2">{story.summaryEn}</p>

                      <div className="pt-3 border-t border-stone-100 flex flex-col md:flex-row md:items-center gap-3">
                        <input
                          type="text"
                          value={noteInputs[story.id] ?? story.moderationNote ?? ''}
                          onChange={(e) =>
                            setNoteInputs((prev) => ({ ...prev, [story.id]: e.target.value }))
                          }
                          placeholder={t.moderationNotePlaceholder}
                          maxLength={VALIDATION_LIMITS.moderationNoteMax}
                          className="flex-1 px-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isAdmin && story.status !== 'published' && (
                            <button
                              type="button"
                              disabled={busyId === story.id}
                              onClick={() => void handleModerateStory(story, 'published')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {t.approvePublish}
                            </button>
                          )}

                          {isAdmin && story.status === 'published' && (
                            <button
                              type="button"
                              disabled={busyId === story.id}
                              onClick={() => void handleToggleFeatured(story)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                                story.isFeatured
                                  ? 'bg-orange-50 border-orange-300 text-orange-800'
                                  : 'bg-white border-stone-300 text-zinc-700 hover:bg-stone-50'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" />
                              {story.isFeatured ? t.unfeatureToggle : t.featureToggle}
                            </button>
                          )}

                          {story.status !== 'changes_requested' &&
                            (story.status !== 'published' || isAdmin) &&
                            (story.status !== 'rejected' || isAdmin) && (
                              <button
                                type="button"
                                disabled={busyId === story.id}
                                onClick={() => void handleModerateStory(story, 'changes_requested')}
                                className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-medium rounded-lg cursor-pointer"
                              >
                                {t.requestChanges}
                              </button>
                            )}

                          {story.status !== 'rejected' && (story.status !== 'published' || isAdmin) && (
                            <button
                              type="button"
                              disabled={busyId === story.id}
                              onClick={() => void handleModerateStory(story, 'rejected')}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-medium rounded-lg cursor-pointer"
                            >
                              {t.rejectAction}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: USER SUBMISSIONS MODERATION */}
          {section === 'submissions' && (
            <div className="space-y-4">
              <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-serif text-xl font-semibold text-zinc-900">
                  {t.tabSubmissions}
                </h2>
                <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
                  {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSubStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        subStatusFilter === st
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {st === 'all' ? 'All' : SUBMISSION_STATUS_LABELS[st][language]}
                    </button>
                  ))}
                </div>
              </div>

              {filteredSubmissions.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-zinc-500">
                  No community submissions in this queue.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredSubmissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="bg-white border border-stone-200 rounded-xl p-6 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                        <div>
                          <span className="font-medium text-zinc-800">
                            {SUBMISSION_TYPE_LABELS[sub.submissionType][language]}
                          </span>
                          <span className="mx-1.5">·</span>
                          <span>
                            {sub.submitterName} ({sub.city})
                          </span>
                        </div>
                        <span
                          className={`font-semibold ${
                            sub.status === 'approved'
                              ? 'text-emerald-700'
                              : sub.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {SUBMISSION_STATUS_LABELS[sub.status][language]}
                        </span>
                      </div>

                      <h3 className="font-serif text-lg font-semibold text-zinc-900">
                        {sub.headline}
                      </h3>
                      <p className="text-sm text-zinc-700 whitespace-pre-line">{sub.details}</p>

                      {sub.mediaLink && (
                        <p className="text-xs text-blue-900 break-all">
                          Reference: {sub.mediaLink}
                        </p>
                      )}

                      {(sub.status === 'pending' || isAdmin) && (
                        <div className="pt-3 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center gap-3">
                          <input
                            type="text"
                            value={noteInputs[sub.id] ?? sub.reviewerNote ?? ''}
                            onChange={(e) =>
                              setNoteInputs((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder={t.moderationNotePlaceholder}
                            maxLength={VALIDATION_LIMITS.reviewerNoteMax}
                            className="flex-1 px-3 py-1.5 text-xs bg-stone-50 border border-stone-300 rounded-lg"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => void handleModerateSubmission(sub, 'approved')}
                              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                            >
                              {language === 'hi' ? 'स्वीकृत करें' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={() => void handleModerateSubmission(sub, 'rejected')}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-medium rounded-lg cursor-pointer"
                            >
                              {t.rejectAction}
                            </button>
                            {isAdmin && (
                              confirmDeleteId === sub.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === sub.id}
                                    onClick={() => void handleDeleteSubmission(sub.id)}
                                    className="px-2.5 py-1.5 bg-red-700 text-white text-xs font-medium rounded-lg cursor-pointer"
                                  >
                                    {language === 'hi' ? 'पुष्टि' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1.5 text-xs text-zinc-600 cursor-pointer"
                                  >
                                    {language === 'hi' ? 'रद्द' : 'Cancel'}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(sub.id)}
                                  aria-label="Delete submission"
                                  className="p-1.5 text-zinc-500 hover:text-red-700 border border-stone-300 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 4: REPORTER APPROVALS & RBAC */}
          {section === 'reporters' && (
            <div className="space-y-6">
              {!isAdmin && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
                  {language === 'hi'
                    ? 'पत्रकार स्वीकृति और भूमिका परिवर्तन केवल एडमिन के लिए उपलब्ध हैं।'
                    : 'Viewing directory in Moderator read-only mode. Reporter approvals and RBAC role assignments require Admin privileges.'}
                </div>
              )}

              {/* Pending Reporter Applications */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h2 className="font-serif text-xl font-semibold text-zinc-900">
                  {language === 'hi'
                    ? 'लंबित पत्रकार मान्यता आवेदन'
                    : 'Pending Reporter Accreditation Requests'}
                </h2>

                {allUsersPublic.filter((u) => u.reporterStatus === 'pending').length === 0 ? (
                  <p className="text-sm text-zinc-500">
                    {language === 'hi'
                      ? 'कोई लंबित पत्रकार आवेदन नहीं है।'
                      : 'No pending reporter applications right now.'}
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200">
                    {allUsersPublic
                      .filter((u) => u.reporterStatus === 'pending')
                      .map((applicant) => {
                        const priv = privateByUid.get(applicant.uid);
                        return (
                          <div
                            key={applicant.uid}
                            className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start justify-between gap-4"
                          >
                            <div className="space-y-1">
                              <p className="font-semibold text-zinc-900">{applicant.displayName}</p>
                              <p className="text-xs text-zinc-600">
                                {applicant.beat || 'General'} · {applicant.city || 'India'}
                              </p>
                              {applicant.bio && (
                                <p className="text-xs text-zinc-600 max-w-xl">{applicant.bio}</p>
                              )}
                              {isAdmin && priv && (
                                <div className="mt-2 p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-zinc-700 space-y-1">
                                  <p>Email: {priv.email}</p>
                                  {priv.phone && <p>Phone: {priv.phone}</p>}
                                  {priv.portfolioUrl && <p>Portfolio: {priv.portfolioUrl}</p>}
                                  {priv.applicationNote && <p>Note: {priv.applicationNote}</p>}
                                </div>
                              )}
                            </div>

                            {isAdmin && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyId === applicant.uid}
                                  onClick={() => void handleReporterApproval(applicant, true)}
                                  className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                                >
                                  {t.approveReporter}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === applicant.uid}
                                  onClick={() => void handleReporterApproval(applicant, false)}
                                  className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-medium rounded-lg cursor-pointer"
                                >
                                  {t.rejectReporter}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Full RBAC Directory */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h2 className="font-serif text-xl font-semibold text-zinc-900">
                  {language === 'hi'
                    ? 'उपयोगकर्ता भूमिका निर्देशिका (RBAC)'
                    : 'User Directory & Role-Based Access Control'}
                </h2>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 text-xs text-zinc-500">
                        <th className="py-2.5 pr-4 font-medium">User</th>
                        <th className="py-2.5 px-3 font-medium">Beat & City</th>
                        <th className="py-2.5 px-3 font-medium">Reporter Status</th>
                        <th className="py-2.5 pl-3 font-medium">{t.roleColumn}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {allUsersPublic.map((u) => {
                        const priv = privateByUid.get(u.uid);
                        return (
                          <tr key={u.uid} className="hover:bg-stone-50">
                            <td className="py-3 pr-4">
                              <p className="font-medium text-zinc-900">{u.displayName}</p>
                              {isAdmin && priv?.email && (
                                <p className="text-xs text-zinc-500">{priv.email}</p>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs text-zinc-600">
                              {u.beat || '—'} · {u.city || '—'}
                            </td>
                            <td className="py-3 px-3 text-xs">
                              <span
                                className={
                                  u.reporterStatus === 'approved'
                                    ? 'text-emerald-700 font-medium'
                                    : u.reporterStatus === 'pending'
                                    ? 'text-amber-700 font-medium'
                                    : 'text-zinc-500'
                                }
                              >
                                {REPORTER_STATUS_LABELS[u.reporterStatus][language]}
                              </span>
                            </td>
                            <td className="py-3 pl-3">
                              {isAdmin ? (
                                <select
                                  value={u.role}
                                  disabled={busyId === u.uid || u.uid === user.uid}
                                  onChange={(e) =>
                                    void handleChangeRole(u, e.target.value as UserRole)
                                  }
                                  className="px-2.5 py-1 text-xs bg-white border border-stone-300 rounded-md disabled:opacity-60"
                                >
                                  {u.uid === user.uid ? (
                                    <option value="admin">{ROLE_LABELS.admin[language]}</option>
                                  ) : (
                                    <>
                                      {u.role === 'admin' && (
                                        <option value="admin" disabled>
                                          {ROLE_LABELS.admin[language]}
                                        </option>
                                      )}
                                      {(['reader', 'reporter', 'moderator'] as UserRole[]).map(
                                        (r) => (
                                          <option key={r} value={r}>
                                            {ROLE_LABELS[r][language]}
                                          </option>
                                        )
                                      )}
                                    </>
                                  )}
                                </select>
                              ) : (
                                <span className="text-xs font-medium text-zinc-700">
                                  {ROLE_LABELS[u.role][language]}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: ELECTION DESK CONTROL */}
          {section === 'elections' && (
            <div className="space-y-6">
              <div className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-zinc-900">
                    {t.tabElections}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1">
                    {language === 'hi'
                      ? 'लाइव सीटें, मतदान प्रतिशत, मतगणना अपडेट और युवा मतदाता जनमत को सीधे नियंत्रित करें।'
                      : 'Update live seat tallies, voter turnout, counting status, and youth polls with instant portal sync.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isAdmin && (electionRaces.length === 0 || electionPolls.length === 0) && (
                    <button
                      type="button"
                      disabled={seedingElections}
                      onClick={() => void handleSeedElections()}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" />
                      {seedingElections
                        ? '...'
                        : language === 'hi'
                        ? 'प्रारंभिक चुनाव डेटा शुरू करें'
                        : 'Initialize Live Election Races'}
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openRaceEditor()}
                      className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      {language === 'hi' ? '+ नया चुनाव जोड़ें' : '+ Add Election Race'}
                    </button>
                  )}
                </div>
              </div>

              {/* Create / Edit Election Race Form */}
              {editingRaceId && (
                <form
                  onSubmit={handleSaveRace}
                  className="bg-white border border-stone-300 rounded-xl p-6 space-y-5"
                >
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <h3 className="font-serif text-lg font-semibold text-zinc-900">
                      {editingRaceId === '__new__'
                        ? language === 'hi'
                          ? 'नया चुनाव जोड़ें'
                          : 'Create Live Election Race'
                        : language === 'hi'
                        ? 'चुनाव आंकड़े संपादित करें'
                        : 'Edit Live Election Race'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingRaceId(null)}
                      className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.raceTitleEnMax}
                      value={raceForm.titleEn}
                      onChange={(e) => setRaceForm((f) => ({ ...f, titleEn: e.target.value }))}
                      placeholder="Election Title (English)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.raceTitleHiMax}
                      value={raceForm.titleHi}
                      onChange={(e) => setRaceForm((f) => ({ ...f, titleHi: e.target.value }))}
                      placeholder="चुनाव शीर्षक (हिन्दी)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.raceRegionEnMax}
                      value={raceForm.regionEn}
                      onChange={(e) => setRaceForm((f) => ({ ...f, regionEn: e.target.value }))}
                      placeholder="Region (English)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.raceRegionHiMax}
                      value={raceForm.regionHi}
                      onChange={(e) => setRaceForm((f) => ({ ...f, regionHi: e.target.value }))}
                      placeholder="क्षेत्र (हिन्दी)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                    <select
                      value={raceForm.status}
                      onChange={(e) =>
                        setRaceForm((f) => ({ ...f, status: e.target.value as ElectionRaceStatus }))
                      }
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    >
                      {(['upcoming', 'voting_open', 'live_counting', 'results_declared'] as const).map(
                        (st) => (
                          <option key={st} value={st}>
                            {ELECTION_STATUS_LABELS[st][language]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-600 mb-1">Total Seats</label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        required
                        value={raceForm.totalSeats}
                        onChange={(e) =>
                          setRaceForm((f) => ({ ...f, totalSeats: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-600 mb-1">Declared Seats</label>
                      <input
                        type="number"
                        min={0}
                        max={raceForm.totalSeats}
                        required
                        value={raceForm.declaredSeats}
                        onChange={(e) =>
                          setRaceForm((f) => ({ ...f, declaredSeats: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-600 mb-1">Turnout %</label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={100}
                        required
                        value={raceForm.turnoutPercent}
                        onChange={(e) =>
                          setRaceForm((f) => ({ ...f, turnoutPercent: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-600 mb-1">Youth Share %</label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={100}
                        required
                        value={raceForm.youthVoterPercent}
                        onChange={(e) =>
                          setRaceForm((f) => ({ ...f, youthVoterPercent: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <textarea
                      rows={2}
                      maxLength={VALIDATION_LIMITS.raceHighlightEnMax}
                      value={raceForm.highlightEn}
                      onChange={(e) => setRaceForm((f) => ({ ...f, highlightEn: e.target.value }))}
                      placeholder="Live Election Bulletin (English)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                    <textarea
                      rows={2}
                      maxLength={VALIDATION_LIMITS.raceHighlightHiMax}
                      value={raceForm.highlightHi}
                      onChange={(e) => setRaceForm((f) => ({ ...f, highlightHi: e.target.value }))}
                      placeholder="लाइव चुनाव बुलेटिन (हिन्दी)"
                      className="px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                    />
                  </div>

                  {/* Contenders Editor */}
                  <div className="space-y-3 pt-2 border-t border-stone-200">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-800">
                        {language === 'hi' ? 'गठबंधन / दल सीटें' : 'Parties / Alliances Tally'}
                      </span>
                      {raceForm.contenders.length < 8 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRaceForm((f) => ({
                              ...f,
                              contenders: [
                                ...f.contenders,
                                {
                                  nameEn: 'New Panel',
                                  nameHi: 'नया पैनल',
                                  partyCode: 'NEW',
                                  colorHex: '#15803D',
                                  seatsWon: 0,
                                  seatsLeading: 0,
                                  voteSharePercent: 0,
                                },
                              ],
                            }))
                          }
                          className="text-xs font-medium text-orange-700 hover:text-orange-900 cursor-pointer"
                        >
                          + Add Party
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {raceForm.contenders.map((c, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-2 sm:grid-cols-7 gap-2 p-2.5 bg-stone-50 border border-stone-200 rounded-lg items-center"
                        >
                          <input
                            type="text"
                            value={c.nameEn}
                            onChange={(e) =>
                              setRaceForm((f) => ({
                                ...f,
                                contenders: f.contenders.map((item, i) =>
                                  i === idx ? { ...item, nameEn: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder="Party (EN)"
                            className="sm:col-span-2 px-2.5 py-1 text-xs bg-white border border-stone-300 rounded-md"
                          />
                          <input
                            type="text"
                            value={c.nameHi}
                            onChange={(e) =>
                              setRaceForm((f) => ({
                                ...f,
                                contenders: f.contenders.map((item, i) =>
                                  i === idx ? { ...item, nameHi: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder="दल (HI)"
                            className="px-2.5 py-1 text-xs bg-white border border-stone-300 rounded-md"
                          />
                          <input
                            type="text"
                            value={c.partyCode}
                            onChange={(e) =>
                              setRaceForm((f) => ({
                                ...f,
                                contenders: f.contenders.map((item, i) =>
                                  i === idx ? { ...item, partyCode: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder="Code"
                            className="px-2.5 py-1 text-xs font-mono bg-white border border-stone-300 rounded-md"
                          />
                          <input
                            type="number"
                            min={0}
                            value={c.seatsWon}
                            onChange={(e) =>
                              setRaceForm((f) => ({
                                ...f,
                                contenders: f.contenders.map((item, i) =>
                                  i === idx ? { ...item, seatsWon: Number(e.target.value) } : item
                                ),
                              }))
                            }
                            placeholder="Won"
                            title="Seats Won"
                            className="px-2.5 py-1 text-xs font-mono bg-white border border-stone-300 rounded-md"
                          />
                          <input
                            type="number"
                            min={0}
                            value={c.seatsLeading}
                            onChange={(e) =>
                              setRaceForm((f) => ({
                                ...f,
                                contenders: f.contenders.map((item, i) =>
                                  i === idx
                                    ? { ...item, seatsLeading: Number(e.target.value) }
                                    : item
                                ),
                              }))
                            }
                            placeholder="Lead"
                            title="Seats Leading"
                            className="px-2.5 py-1 text-xs font-mono bg-white border border-stone-300 rounded-md"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              min={0}
                              max={100}
                              value={c.voteSharePercent}
                              onChange={(e) =>
                                setRaceForm((f) => ({
                                  ...f,
                                  contenders: f.contenders.map((item, i) =>
                                    i === idx
                                      ? { ...item, voteSharePercent: Number(e.target.value) }
                                      : item
                                  ),
                                }))
                              }
                              placeholder="%"
                              title="Vote Share %"
                              className="w-full px-2 py-1 text-xs font-mono bg-white border border-stone-300 rounded-md"
                            />
                            {raceForm.contenders.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRaceForm((f) => ({
                                    ...f,
                                    contenders: f.contenders.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="text-zinc-500 hover:text-red-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingRaceId(null)}
                      className="px-4 py-2 text-xs text-zinc-600 cursor-pointer"
                    >
                      {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={busyId !== null}
                      className="px-5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                    >
                      {language === 'hi' ? 'लाइव चुनाव अपडेट सहेजें' : 'Save Live Race'}
                    </button>
                  </div>
                </form>
              )}

              {/* Live Races List */}
              {electionRaces.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-zinc-600">
                  {language === 'hi'
                    ? 'डेटाबेस में अभी कोई लाइव चुनाव रेस नहीं है। शुरू करने के लिए ऊपर "प्रारंभिक चुनाव डेटा शुरू करें" पर क्लिक करें।'
                    : 'No live election races stored in Firestore yet. Click "Initialize Live Election Races" above to publish the 3 starter elections and youth poll.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {electionRaces.map((race) => (
                    <div
                      key={race.id}
                      className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                          <span className="font-semibold text-red-700">
                            {ELECTION_STATUS_LABELS[race.status][language]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{language === 'hi' ? race.regionHi : race.regionEn}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {race.declaredSeats}/{race.totalSeats} seats · {race.turnoutPercent.toFixed(1)}% turnout
                          </span>
                        </div>
                        <h3 className="font-serif text-lg font-semibold text-zinc-900">
                          {language === 'hi' ? race.titleHi : race.titleEn}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openRaceEditor(race)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <FileEdit className="w-3.5 h-3.5" />
                          {language === 'hi' ? 'संपादित करें' : 'Update Tally'}
                        </button>
                        {isAdmin && (
                          confirmDeleteId === race.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyId === race.id}
                                onClick={() => void handleDeleteRace(race.id)}
                                className="px-2.5 py-1.5 bg-red-700 text-white text-xs font-medium rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs text-zinc-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(race.id)}
                              aria-label="Delete race"
                              className="p-1.5 text-zinc-500 hover:text-red-700 border border-stone-300 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Youth Voter Polls Management */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-serif text-lg font-semibold text-zinc-900">
                    {language === 'hi' ? 'युवा मतदाता जनमत नियंत्रण' : 'Youth Voter Polls'}
                  </h3>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => openPollEditor()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {language === 'hi' ? '+ नया जनमत जोड़ें' : '+ Add Voter Poll'}
                    </button>
                  )}
                </div>

                {editingPollId && (
                  <form
                    onSubmit={handleSavePoll}
                    className="p-4 bg-stone-50 border border-stone-300 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                      <span className="text-xs font-semibold text-zinc-900">
                        {editingPollId === '__new__'
                          ? language === 'hi'
                            ? 'नया जनमत सर्वेक्षण बनाएं'
                            : 'Create Youth Voter Poll'
                          : language === 'hi'
                          ? 'जनमत प्रश्न और विकल्प संपादित करें'
                          : 'Edit Poll Question & Options'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingPollId(null)}
                        className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        maxLength={VALIDATION_LIMITS.pollQuestionEnMax}
                        value={pollForm.questionEn}
                        onChange={(e) =>
                          setPollForm((f) => ({ ...f, questionEn: e.target.value }))
                        }
                        placeholder="Poll Question (English) *"
                        className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                      />
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.pollQuestionHiMax}
                        value={pollForm.questionHi}
                        onChange={(e) =>
                          setPollForm((f) => ({ ...f, questionHi: e.target.value }))
                        }
                        placeholder="जनमत प्रश्न (हिन्दी)"
                        className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-zinc-700">
                          {language === 'hi' ? 'मतदान विकल्प (2 से 6)' : 'Poll Options (2 to 6)'}
                        </span>
                        {editingPollId === '__new__' && pollForm.optionsEn.length < 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPollForm((f) => ({
                                ...f,
                                optionsEn: [...f.optionsEn, ''],
                                optionsHi: [...f.optionsHi, ''],
                              }))
                            }
                            className="text-xs font-medium text-orange-700 hover:text-orange-900 cursor-pointer"
                          >
                            + Add Option
                          </button>
                        )}
                      </div>
                      {pollForm.optionsEn.map((optEn, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            maxLength={VALIDATION_LIMITS.pollOptionEnMax}
                            value={optEn}
                            onChange={(e) =>
                              setPollForm((f) => ({
                                ...f,
                                optionsEn: f.optionsEn.map((v, i) => (i === idx ? e.target.value : v)),
                              }))
                            }
                            placeholder={`Option ${idx + 1} (English)`}
                            className="px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={VALIDATION_LIMITS.pollOptionHiMax}
                              value={pollForm.optionsHi[idx] || ''}
                              onChange={(e) =>
                                setPollForm((f) => ({
                                  ...f,
                                  optionsHi: f.optionsHi.map((v, i) =>
                                    i === idx ? e.target.value : v
                                  ),
                                }))
                              }
                              placeholder={`विकल्प ${idx + 1} (हिन्दी)`}
                              className="flex-1 px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg"
                            />
                            {editingPollId === '__new__' && pollForm.optionsEn.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPollForm((f) => ({
                                    ...f,
                                    optionsEn: f.optionsEn.filter((_, i) => i !== idx),
                                    optionsHi: f.optionsHi.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="text-zinc-500 hover:text-red-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pollForm.isActive}
                          onChange={(e) =>
                            setPollForm((f) => ({ ...f, isActive: e.target.checked }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span>{language === 'hi' ? 'मतदान सक्रिय (Open)' : 'Poll Open for Voting'}</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPollId(null)}
                          className="px-3 py-1.5 text-xs text-zinc-600 cursor-pointer"
                        >
                          {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          disabled={busyId !== null}
                          className="px-4 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                        >
                          {language === 'hi' ? 'जनमत सहेजें' : 'Save Poll'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {electionPolls.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    {language === 'hi'
                      ? 'अभी कोई लाइव जनमत सर्वेक्षण सहेजा नहीं गया है।'
                      : 'No live voter polls saved yet.'}
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200">
                    {electionPolls.map((poll) => (
                      <div
                        key={poll.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-zinc-900">
                            {language === 'hi' ? poll.questionHi : poll.questionEn}
                          </p>
                          <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5">
                            {poll.totalVotes} votes · {poll.isActive ? 'Open' : 'Paused'}
                          </p>
                        </div>
                        {isAdmin && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPollEditor(poll)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 cursor-pointer"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              {language === 'hi' ? 'संपादित करें' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === poll.id}
                              onClick={() => void handleTogglePollActive(poll)}
                              className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 cursor-pointer"
                            >
                              {poll.isActive
                                ? language === 'hi'
                                  ? 'मतदान रोकें'
                                  : 'Pause'
                                : language === 'hi'
                                ? 'मतदान शुरू करें'
                                : 'Resume'}
                            </button>
                            {confirmDeleteId === poll.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyId === poll.id}
                                  onClick={() => void handleDeletePoll(poll.id)}
                                  className="px-2.5 py-1.5 bg-red-700 text-white text-xs font-medium rounded-lg cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 text-xs text-zinc-600 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(poll.id)}
                                aria-label="Delete poll"
                                className="p-1.5 text-zinc-500 hover:text-red-700 border border-stone-300 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 6: WEBSITE & ADMIN SETUP */}
          {section === 'settings' && (
            <div className="space-y-6">
              {/* Single Exclusive Admin Lock */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-4">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-zinc-900">
                      {language === 'hi'
                        ? 'वेबसाइट एडमिन अधिकार (एकल एडमिन लॉक)'
                        : 'Website Admin Authority (Single-Admin Lock)'}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-1">
                      {language === 'hi'
                        ? `इस पोर्टल पर पूर्ण एडमिन नियंत्रण केवल ${BOOTSTRAPPED_ADMIN_EMAIL} के लिए आरक्षित है। किसी अन्य खाते को एडमिन नहीं बनाया जा सकता।`
                        : `Full website administration is strictly locked to ${BOOTSTRAPPED_ADMIN_EMAIL} only. No other account can be granted Admin status.`}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {isAdmin
                      ? language === 'hi'
                        ? 'अधिकृत एकल एडमिन'
                        : 'Sole Authorized Admin'
                      : language === 'hi'
                      ? 'मॉडरेटर'
                      : 'Moderator'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg space-y-1">
                    <p className="text-xs text-zinc-500">
                      {language === 'hi' ? 'एकमात्र अधिकृत एडमिन' : 'Sole Authorized Admin'}
                    </p>
                    <p className="font-mono text-xs font-semibold text-zinc-900">
                      {BOOTSTRAPPED_ADMIN_EMAIL}
                    </p>
                  </div>
                  <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg space-y-1">
                    <p className="text-xs text-zinc-500">
                      {language === 'hi' ? 'वर्तमान साइन-इन खाता' : 'Current Signed-In Account'}
                    </p>
                    <p className="font-mono text-xs font-semibold text-zinc-900 truncate">
                      {user.email || user.uid}
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-900">
                      {language === 'hi'
                        ? 'कॉन्फ़िगर किया गया कस्टम डोमेन (SEO और शेयरिंग तैयार)'
                        : 'Configured Custom Domain (SEO & Sharing Ready)'}
                    </p>
                    <span className="font-mono text-xs font-semibold text-orange-700">
                      https://www.iyvnews.com
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    {language === 'hi'
                      ? 'कोडबेस www.iyvnews.com के लिए तैयार है। डोमेन लाइव करने के लिए Publish के बाद Cloud Run / Firebase Hosting में DNS (CNAME/A) जोड़ें और Firebase Auth Authorized Domains में www.iyvnews.com शामिल करें।'
                      : 'The portal SEO, canonical links, sitemap, and social share cards are pre-configured for www.iyvnews.com. After clicking Publish, map DNS (CNAME/A) in Cloud Run or Firebase Hosting and add www.iyvnews.com to Firebase Auth Authorized Domains.'}
                  </p>
                </div>
              </div>

              {/* Quick Starter Seed if Firestore stories empty */}
              {isAdmin && allStories.length === 0 && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <h2 className="font-serif text-lg font-semibold text-zinc-900">
                      {t.seedStarterButton}
                    </h2>
                    <p className="text-sm text-zinc-700">{t.seedStarterDesc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedStarterStories()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    {seeding ? '...' : t.seedStarterButton}
                  </button>
                </div>
              )}

              {/* Live Website Settings Form */}
              {isAdmin && (
                <form
                  onSubmit={handleSaveSiteSettings}
                  className="bg-white border border-stone-200 rounded-xl p-6 space-y-5"
                >
                  <div className="border-b border-stone-200 pb-3">
                    <h2 className="font-serif text-xl font-semibold text-zinc-900">
                      {language === 'hi'
                        ? 'लाइव वेबसाइट और ब्रेकिंग न्यूज़ सेटिंग्स'
                        : 'Live Portal Identity & Breaking Controls'}
                    </h2>
                    <p className="text-xs text-zinc-500 mt-1">
                      {language === 'hi'
                        ? 'यहां किए गए बदलाव तुरंत सभी पाठकों की वेबसाइट पर अपडेट हो जाते हैं।'
                        : 'Changes saved here sync instantaneously to the public masthead, breaking ticker, and live highlight desk.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        Portal Name (English)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={VALIDATION_LIMITS.portalTitleEnMax}
                        value={settingsForm.portalTitleEn}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, portalTitleEn: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        पोर्टल का नाम (हिन्दी)
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={VALIDATION_LIMITS.portalTitleHiMax}
                        value={settingsForm.portalTitleHi}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, portalTitleHi: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        Edition Tagline (English)
                      </label>
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.editionTaglineEnMax}
                        value={settingsForm.editionTaglineEn}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, editionTaglineEn: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        संस्करण टैगलाइन (हिन्दी)
                      </label>
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.editionTaglineHiMax}
                        value={settingsForm.editionTaglineHi}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, editionTaglineHi: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-sm font-medium text-zinc-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.breakingEnabled}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, breakingEnabled: e.target.checked }))
                        }
                        className="rounded border-stone-300"
                      />
                      <span>
                        {language === 'hi'
                          ? 'ब्रेकिंग न्यूज़ बार दिखाएं'
                          : 'Show Breaking News Ticker Bar'}
                      </span>
                    </label>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Custom Breaking Flash (English — leave blank for auto headlines)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.breakingCustomEnMax}
                          value={settingsForm.breakingCustomEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, breakingCustomEn: e.target.value }))
                          }
                          placeholder="Optional urgent breaking alert..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          कस्टम ब्रेकिंग न्यूज़ (हिन्दी — ऑटो हेडलाइन के लिए खाली छोड़ें)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.breakingCustomHiMax}
                          value={settingsForm.breakingCustomHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, breakingCustomHi: e.target.value }))
                          }
                          placeholder="वैकल्पिक ताज़ा अलर्ट..."
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-sm font-medium text-zinc-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.liveEnabled}
                        onChange={(e) =>
                          setSettingsForm((f) => ({ ...f, liveEnabled: e.target.checked }))
                        }
                        className="rounded border-stone-300"
                      />
                      <span>
                        {language === 'hi'
                          ? 'लाइव न्यूज़ हाइलाइट सेक्शन दिखाएं'
                          : 'Show Live News Highlight Section'}
                      </span>
                    </label>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Live Section Heading (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.liveHeadingEnMax}
                          value={settingsForm.liveHeadingEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, liveHeadingEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          लाइव सेक्शन शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.liveHeadingHiMax}
                          value={settingsForm.liveHeadingHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, liveHeadingHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Live Section Subtitle (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.liveSubEnMax}
                          value={settingsForm.liveSubEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, liveSubEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          लाइव सेक्शन उप-शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.liveSubHiMax}
                          value={settingsForm.liveSubHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, liveSubHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Logo, Footer & Page Sections */}
                  <div className="pt-4 border-t border-stone-200 space-y-4">
                    <h3 className="font-serif text-base font-semibold text-zinc-900">
                      {language === 'hi'
                        ? 'लोगो, फ़ुटर और वेबसाइट सेक्शन संपादन'
                        : 'Logo, Footer & Website Section Copy'}
                    </h3>

                    <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                      <div className="w-12 h-12 rounded-full border border-stone-300 overflow-hidden bg-stone-100 shrink-0 flex items-center justify-center">
                        <img
                          src={
                            sanitizeSafeUrl(settingsForm.logoUrl, VALIDATION_LIMITS.photoUrlMax, {
                              allowRelative: true,
                            }) || BRAND_LOGO_URL
                          }
                          alt="Portal Logo Preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          {language === 'hi'
                            ? 'पोर्टल लोगो URL (https://... या डिफ़ॉल्ट /assets/logo-portal.png)'
                            : 'Portal Logo URL (https://... or default /assets/logo-portal.png)'}
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.photoUrlMax}
                          value={settingsForm.logoUrl}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, logoUrl: e.target.value }))
                          }
                          placeholder={BRAND_LOGO_URL}
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Video Desk Heading (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionHeadingEnMax}
                          value={settingsForm.videoDeskHeadingEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, videoDeskHeadingEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          वीडियो डेस्क शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionHeadingHiMax}
                          value={settingsForm.videoDeskHeadingHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, videoDeskHeadingHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Video Desk Subtitle (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionSubEnMax}
                          value={settingsForm.videoDeskSubEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, videoDeskSubEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          वीडियो डेस्क उप-शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionSubHiMax}
                          value={settingsForm.videoDeskSubHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, videoDeskSubHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Share Banner Heading (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionHeadingEnMax}
                          value={settingsForm.sharePortalHeadingEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, sharePortalHeadingEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          शेयर बैनर शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionHeadingHiMax}
                          value={settingsForm.sharePortalHeadingHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, sharePortalHeadingHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Share Banner Subtitle (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionSubEnMax}
                          value={settingsForm.sharePortalSubEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, sharePortalSubEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          शेयर बैनर उप-शीर्षक (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.sectionSubHiMax}
                          value={settingsForm.sharePortalSubHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, sharePortalSubHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          Footer Tagline (English)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.footerTaglineEnMax}
                          value={settingsForm.footerTaglineEn}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, footerTaglineEn: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">
                          फ़ुटर टैगलाइन (हिन्दी)
                        </label>
                        <input
                          type="text"
                          maxLength={VALIDATION_LIMITS.footerTaglineHiMax}
                          value={settingsForm.footerTaglineHi}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, footerTaglineHi: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Homepage Layout Visibility Toggles */}
                  <div className="pt-4 border-t border-stone-200 space-y-2.5">
                    <h3 className="font-serif text-base font-semibold text-zinc-900">
                      {language === 'hi'
                        ? 'होमपेज सेक्शन दृश्यता नियंत्रण'
                        : 'Homepage Section Visibility'}
                    </h3>
                    <div className="flex flex-wrap gap-6 text-sm text-zinc-800">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsForm.showElectionStrip}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, showElectionStrip: e.target.checked }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span>
                          {language === 'hi'
                            ? 'चुनाव डेस्क पट्टी दिखाएं'
                            : 'Show Election Desk Strip'}
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsForm.showReportersStrip}
                          onChange={(e) =>
                            setSettingsForm((f) => ({
                              ...f,
                              showReportersStrip: e.target.checked,
                            }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span>
                          {language === 'hi'
                            ? 'मान्यता प्राप्त पत्रकार सूची दिखाएं'
                            : 'Show Accredited Reporters Strip'}
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsForm.showShareBanner}
                          onChange={(e) =>
                            setSettingsForm((f) => ({ ...f, showShareBanner: e.target.checked }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span>
                          {language === 'hi'
                            ? 'सोशल शेयर बैनर दिखाएं'
                            : 'Show Social Share Banner'}
                        </span>
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm({
                          portalTitleEn: UI_TEXT.en.brandName,
                          portalTitleHi: UI_TEXT.hi.brandName,
                          editionTaglineEn: UI_TEXT.en.editionLabel,
                          editionTaglineHi: UI_TEXT.hi.editionLabel,
                          logoUrl: BRAND_LOGO_URL,
                          breakingEnabled: true,
                          breakingCustomEn: '',
                          breakingCustomHi: '',
                          liveEnabled: true,
                          liveHeadingEn: UI_TEXT.en.liveHighlightHeading,
                          liveHeadingHi: UI_TEXT.hi.liveHighlightHeading,
                          liveSubEn: UI_TEXT.en.liveHighlightSub,
                          liveSubHi: UI_TEXT.hi.liveHighlightSub,
                          videoDeskHeadingEn: UI_TEXT.en.videoDeskHeading,
                          videoDeskHeadingHi: UI_TEXT.hi.videoDeskHeading,
                          videoDeskSubEn: UI_TEXT.en.videoDeskSubheading,
                          videoDeskSubHi: UI_TEXT.hi.videoDeskSubheading,
                          sharePortalHeadingEn: UI_TEXT.en.sharePortalHeading,
                          sharePortalHeadingHi: UI_TEXT.hi.sharePortalHeading,
                          sharePortalSubEn: UI_TEXT.en.sharePortalSub,
                          sharePortalSubHi: UI_TEXT.hi.sharePortalSub,
                          footerTaglineEn: UI_TEXT.en.footerTagline,
                          footerTaglineHi: UI_TEXT.hi.footerTagline,
                          showElectionStrip: true,
                          showReportersStrip: true,
                          showShareBanner: true,
                        })
                      }
                      className="px-4 py-2 text-xs font-medium border border-stone-300 rounded-lg text-zinc-700 hover:bg-stone-50 cursor-pointer"
                    >
                      {language === 'hi' ? 'डिफ़ॉल्ट टेक्स्ट लोड करें' : 'Load Default Copy'}
                    </button>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg cursor-pointer"
                    >
                      {savingSettings
                        ? '...'
                        : language === 'hi'
                        ? 'सभी वेबसाइट बदलाव सहेजें'
                        : 'Save All Website Edits'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* SECTION 6: AUDIT LOG & PORTAL SEED TOOL */}
          {section === 'audit' && (
            <div className="space-y-6">
              {isAdmin && (
                <div className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <h2 className="font-serif text-lg font-semibold text-zinc-900">
                      {t.seedStarterButton}
                    </h2>
                    <p className="text-sm text-zinc-600">{t.seedStarterDesc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeedStarterStories()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    {seeding ? '...' : t.seedStarterButton}
                  </button>
                </div>
              )}

              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h2 className="font-serif text-xl font-semibold text-zinc-900">
                  {language === 'hi' ? 'संपादकीय ऑडिट लॉग' : 'Editorial Moderation Audit Log'}
                </h2>

                {moderationLogs.length === 0 ? (
                  <p className="text-sm text-zinc-500">No moderation events logged yet.</p>
                ) : (
                  <div className="divide-y divide-stone-100">
                    {moderationLogs.map((log) => (
                      <div
                        key={log.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                      >
                        <div>
                          <span className="font-medium text-zinc-900">{log.actorName}</span>
                          <span className="text-zinc-500 mx-1.5">·</span>
                          <span className="font-mono text-xs text-orange-700">
                            {log.actionType}
                          </span>
                          <span className="text-zinc-500 mx-1.5">·</span>
                          <span className="text-zinc-800">{log.targetTitle}</span>
                          {log.note && (
                            <p className="text-xs text-zinc-500 mt-0.5">{log.note}</p>
                          )}
                        </div>
                        <span className="font-mono text-xs text-zinc-400 tabular-nums shrink-0">
                          {log.createdAt?.toDate
                            ? log.createdAt.toDate().toLocaleString()
                            : 'Just now'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
