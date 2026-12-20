import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { LogOut, Menu, X } from 'lucide-react';
import { AdminModerationView } from './components/AdminModerationView';
import { AdvertisementPortalView } from './components/AdvertisementPortalView';
import { ElectionDeskView } from './components/ElectionDeskView';
import { NewsPortalView } from './components/NewsPortalView';
import {
  ProfileDirectoryFilter,
  ProfileDirectoryView,
} from './components/ProfileDirectoryView';
import { ReporterDeskView } from './components/ReporterDeskView';
import { StoryReaderModal } from './components/StoryReaderModal';
import { SubmitTipView } from './components/SubmitTipView';
import { STARTER_ELECTION_POLL, STARTER_ELECTION_RACES } from './data/starterElections';
import { STARTER_STORIES } from './data/starterStories';
import { BRAND_LOGO_URL, UI_TEXT } from './i18n/translations';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  formatAuthError,
  googleProvider,
  handleFirestoreError,
  OperationType,
  sanitizeSafeUrl,
  sanitizeText,
  VALIDATION_LIMITS,
} from './lib/firebase';
import {
  ActiveTab,
  Advertisement,
  ElectionPoll,
  ElectionRace,
  Language,
  ModerationLog,
  SiteSettings,
  Story,
  Submission,
  UserPrivate,
  UserPublic,
} from './types/portal';

function sortByTimeDesc<
  T extends { updatedAt?: { toMillis?: () => number }; createdAt?: { toMillis?: () => number } }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.updatedAt?.toMillis
      ? a.updatedAt.toMillis()
      : a.createdAt?.toMillis
      ? a.createdAt.toMillis()
      : 0;
    const tb = b.updatedAt?.toMillis
      ? b.updatedAt.toMillis()
      : b.createdAt?.toMillis
      ? b.createdAt.toMillis()
      : 0;
    return tb - ta;
  });
}

export default function App() {
  const [language] = useState<Language>('hi');
  const [activeTab, setActiveTab] = useState<ActiveTab>('portal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublic | null>(null);

  const [publishedStories, setPublishedStories] = useState<Story[]>([]);
  const [approvedReporters, setApprovedReporters] = useState<UserPublic[]>([]);
  const [myStories, setMyStories] = useState<Story[]>([]);
  const [mySubmissions, setMySubmissions] = useState<Submission[]>([]);
  const [likedStoryIds, setLikedStoryIds] = useState<Set<string>>(new Set());

  // Staff / Admin State
  const [allStories, setAllStories] = useState<Story[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([]);
  const [allUsersPublic, setAllUsersPublic] = useState<UserPublic[]>([]);
  const [allUsersPrivate, setAllUsersPrivate] = useState<UserPrivate[]>([]);
  const [moderationLogs, setModerationLogs] = useState<ModerationLog[]>([]);

  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);

  const [electionRaces, setElectionRaces] = useState<ElectionRace[]>([]);
  const [electionPolls, setElectionPolls] = useState<ElectionPoll[]>([]);
  const [adminElectionPolls, setAdminElectionPolls] = useState<ElectionPoll[]>([]);
  const [votedPollMap, setVotedPollMap] = useState<Record<string, number>>({});
  const [activeAds, setActiveAds] = useState<Advertisement[]>([]);
  const [myAds, setMyAds] = useState<Advertisement[]>([]);
  const [allAds, setAllAds] = useState<Advertisement[]>([]);
  const [highlightedAdId, setHighlightedAdId] = useState<string | null>(null);

  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [selectedAuthorFallbackName, setSelectedAuthorFallbackName] = useState<string | null>(null);
  const [profileFilter, setProfileFilter] = useState<ProfileDirectoryFilter>('all');
  const [authError, setAuthError] = useState<string | null>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const signingInRef = useRef(false);

  const t = UI_TEXT[language];

  const isRootAdminEmail =
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const isAdmin = isRootAdminEmail;
  const isStaff = isAdmin || profile?.role === 'moderator';

  const ensureUserProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) return null;

    const uid = firebaseUser.uid;
    const pubRef = doc(db, 'users_public', uid);
    try {
      const isRootAdmin =
        firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const shouldBeAdmin = isRootAdmin;

      const privRef = doc(db, 'users_private', uid);
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid,
          email: sanitizeText(firebaseUser.email || 'user@example.com', VALIDATION_LIMITS.emailMax),
          phone: '',
          portfolioUrl: '',
          applicationNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const snap = await getDoc(pubRef);
      if (snap.exists()) {
        const data = snap.data() as UserPublic;
        if (shouldBeAdmin && (data.role !== 'admin' || data.reporterStatus !== 'approved')) {
          await updateDoc(pubRef, {
            role: 'admin',
            reporterStatus: 'approved',
            updatedAt: serverTimestamp(),
          });
          const upgraded: UserPublic = {
            ...data,
            role: 'admin',
            reporterStatus: 'approved',
          };
          setProfile(upgraded);
          return upgraded;
        }
        if (!shouldBeAdmin && data.role === 'admin') {
          await updateDoc(pubRef, {
            role: 'reader',
            updatedAt: serverTimestamp(),
          });
          const downgraded: UserPublic = {
            ...data,
            role: 'reader',
          };
          setProfile(downgraded);
          return downgraded;
        }
        setProfile(data);
        return data;
      }

      const newPublic: UserPublic = {
        uid,
        displayName: sanitizeText(
          firebaseUser.displayName || 'Youth Journalist',
          VALIDATION_LIMITS.displayNameMax
        ),
        photoUrl: sanitizeText(firebaseUser.photoURL || '', VALIDATION_LIMITS.photoUrlMax),
        role: shouldBeAdmin ? 'admin' : 'reader',
        reporterStatus: shouldBeAdmin ? 'approved' : 'none',
        city: shouldBeAdmin ? 'Jaipur, Rajasthan' : '',
        beat: shouldBeAdmin ? 'Editorial Desk' : '',
        bio: '',
      };

      await setDoc(pubRef, {
        ...newPublic,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setProfile(newPublic);
      return newPublic;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users_public/${uid}`);
    }
  }, []);

  // Auth Subscription with Strict Verified-Email Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser && !currentUser.emailVerified) {
        setUser(null);
        setProfile(null);
        setAuthReady(true);
        setAuthError(
          language === 'hi'
            ? 'सुरक्षा नीति के अनुसार केवल सत्यापित (Verified) Google ईमेल खाते ही लॉगिन कर सकते हैं।'
            : 'Security policy requires a verified Google email address to sign in.'
        );
        void signOut(auth);
        return;
      }

      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setAuthError(null);
        void ensureUserProfile(currentUser);
      } else {
        setProfile(null);
        setMyStories([]);
        setMySubmissions([]);
        setLikedStoryIds(new Set());
        setVotedPollMap({});
        setAllStories([]);
        setAllSubmissions([]);
        setAllUsersPublic([]);
        setAllUsersPrivate([]);
        setModerationLogs([]);
        setAdminElectionPolls([]);
        setMyAds([]);
        setAllAds([]);
      }
    });
    return unsubscribe;
  }, [ensureUserProfile, language]);

  // Public Live Website Settings Listener
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'site_settings', 'main'),
      (snap) => {
        setSiteSettings(snap.exists() ? (snap.data() as SiteSettings) : null);
      },
      () => {
        // Fallback cleanly to default UI_TEXT when not yet initialized
      }
    );
    return unsubscribe;
  }, []);

  // Public Election Races & Youth Voter Polls Listeners
  useEffect(() => {
    const unsubRaces = onSnapshot(
      query(collection(db, 'election_races'), where('totalSeats', '>=', 1), limit(20)),
      (snap) => {
        setElectionRaces(sortByTimeDesc(snap.docs.map((d) => d.data() as ElectionRace)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'election_races')
    );

    const unsubPolls = onSnapshot(
      query(collection(db, 'election_polls'), where('isActive', '==', true), limit(10)),
      (snap) => {
        setElectionPolls(sortByTimeDesc(snap.docs.map((d) => d.data() as ElectionPoll)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'election_polls')
    );

    return () => {
      unsubRaces();
      unsubPolls();
    };
  }, []);

  // Public Published Stories Listener
  useEffect(() => {
    const q = query(
      collection(db, 'stories'),
      where('status', '==', 'published'),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => d.data() as Story);
        setPublishedStories(sortByTimeDesc(docs));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'stories');
      }
    );
    return unsubscribe;
  }, []);

  // Public Approved Reporters Directory (Real-time automatic updates)
  useEffect(() => {
    const q = query(
      collection(db, 'users_public'),
      where('reporterStatus', '==', 'approved'),
      limit(20)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setApprovedReporters(snap.docs.map((d) => d.data() as UserPublic));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'users_public');
      }
    );
    return unsubscribe;
  }, []);

  // Public Active Local Advertisements Listener
  useEffect(() => {
    const q = query(
      collection(db, 'advertisements'),
      where('status', '==', 'active'),
      limit(30)
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setActiveAds(sortByTimeDesc(snap.docs.map((d) => d.data() as Advertisement)));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'advertisements');
      }
    );
    return unsubscribe;
  }, []);

  // Authenticated User's Own Stories, Submissions & Likes
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubStories = onSnapshot(
      query(collection(db, 'stories'), where('authorId', '==', uid), limit(50)),
      (snap) => {
        setMyStories(sortByTimeDesc(snap.docs.map((d) => d.data() as Story)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'stories')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'submissions'), where('submitterId', '==', uid), limit(50)),
      (snap) => {
        setMySubmissions(sortByTimeDesc(snap.docs.map((d) => d.data() as Submission)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'submissions')
    );

    const unsubLikes = onSnapshot(
      query(collection(db, 'story_likes'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as { storyId?: string };
          if (data.storyId) ids.add(data.storyId);
        });
        setLikedStoryIds(ids);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'story_likes')
    );

    const unsubVotes = onSnapshot(
      query(collection(db, 'election_votes'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const nextMap: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { pollId?: string; optionIndex?: number };
          if (data.pollId && typeof data.optionIndex === 'number') {
            nextMap[data.pollId] = data.optionIndex;
          }
        });
        setVotedPollMap(nextMap);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'election_votes')
    );

    const unsubMyAds = onSnapshot(
      query(collection(db, 'advertisements'), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        setMyAds(sortByTimeDesc(snap.docs.map((d) => d.data() as Advertisement)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'advertisements')
    );

    return () => {
      unsubStories();
      unsubSubs();
      unsubLikes();
      unsubVotes();
      unsubMyAds();
    };
  }, [authReady, uid]);

  // Staff / Admin Real-Time Auto-Updating Listeners
  useEffect(() => {
    if (!authReady || !uid || !isStaff) return;

    const unsubAllStories = onSnapshot(
      query(collection(db, 'stories'), limit(100)),
      (snap) => {
        setAllStories(sortByTimeDesc(snap.docs.map((d) => d.data() as Story)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'stories')
    );

    const unsubAllSubs = onSnapshot(
      query(collection(db, 'submissions'), limit(100)),
      (snap) => {
        setAllSubmissions(sortByTimeDesc(snap.docs.map((d) => d.data() as Submission)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'submissions')
    );

    const unsubUsersPublic = onSnapshot(
      query(collection(db, 'users_public'), limit(100)),
      (snap) => {
        setAllUsersPublic(snap.docs.map((d) => d.data() as UserPublic));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users_public')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'moderation_logs'), limit(80)),
      (snap) => {
        setModerationLogs(sortByTimeDesc(snap.docs.map((d) => d.data() as ModerationLog)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'moderation_logs')
    );

    const unsubAdminPolls = onSnapshot(
      query(collection(db, 'election_polls'), limit(20)),
      (snap) => {
        setAdminElectionPolls(sortByTimeDesc(snap.docs.map((d) => d.data() as ElectionPoll)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'election_polls')
    );

    let unsubUsersPrivate: (() => void) | undefined;
    let unsubAllAds: (() => void) | undefined;
    if (isAdmin) {
      unsubUsersPrivate = onSnapshot(
        query(collection(db, 'users_private'), limit(100)),
        (snap) => {
          setAllUsersPrivate(snap.docs.map((d) => d.data() as UserPrivate));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'users_private')
      );
      unsubAllAds = onSnapshot(
        query(collection(db, 'advertisements'), limit(60)),
        (snap) => {
          setAllAds(sortByTimeDesc(snap.docs.map((d) => d.data() as Advertisement)));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'advertisements')
      );
    }

    return () => {
      unsubAllStories();
      unsubAllSubs();
      unsubUsersPublic();
      unsubLogs();
      unsubAdminPolls();
      if (unsubUsersPrivate) unsubUsersPrivate();
      if (unsubAllAds) unsubAllAds();
    };
  }, [authReady, uid, isStaff, isAdmin]);

  const loadAdminData = useCallback(async () => {
    // Live listeners automatically keep all admin collections synchronized
  }, []);

  const handleSignIn = async () => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        await signOut(auth);
        setAuthError(
          language === 'hi'
            ? 'सुरक्षा नीति के अनुसार केवल सत्यापित Google ईमेल खाते ही साइन इन कर सकते हैं।'
            : 'Security policy requires a verified Google email address to sign in.'
        );
      }
    } catch (error) {
      setAuthError(formatAuthError(error, language));
    } finally {
      signingInRef.current = false;
    }
  };

  const handleSignOut = async () => {
    viewedIdsRef.current.clear();
    await signOut(auth);
    if (selectedStory && selectedStory.status !== 'published') {
      setSelectedStory(null);
    }
    if (activeTab === 'admin' || activeTab === 'reporter') {
      setActiveTab('portal');
    }
  };

  const handleRefreshProfile = async () => {
    if (!user) return;
    await ensureUserProfile(user);
  };

  const handleLikeStory = async (story: Story) => {
    if (!user || !user.emailVerified || story.isStarterFallback) return;
    const likeId = `${story.id}_${user.uid}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'story_likes', likeId), {
        storyId: story.id,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'stories', story.id), {
        likeCount: (story.likeCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setSelectedStory((prev) =>
        prev && prev.id === story.id ? { ...prev, likeCount: (prev.likeCount || 0) + 1 } : prev
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `story_likes/${likeId}`);
    }
  };

  const handleViewTracked = useCallback(
    async (story: Story) => {
      if (story.isStarterFallback || viewedIdsRef.current.has(story.id)) return;
      viewedIdsRef.current.add(story.id);
      if (!user || !user.emailVerified) return;
      try {
        await updateDoc(doc(db, 'stories', story.id), {
          viewCount: (story.viewCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking view telemetry
      }
    },
    [user]
  );

  // Display Firestore published stories, or curated starter editions until seeded
  const portalStories = useMemo(() => {
    if (publishedStories.length > 0) return publishedStories;
    return STARTER_STORIES;
  }, [publishedStories]);

  const activeElectionRaces = useMemo(() => {
    if (electionRaces.length > 0) return electionRaces;
    return STARTER_ELECTION_RACES;
  }, [electionRaces]);

  const activeElectionPolls = useMemo(() => {
    if (electionPolls.length > 0) return electionPolls;
    return [STARTER_ELECTION_POLL];
  }, [electionPolls]);

  // Open shared story deep-link (?story=<id>) on load
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || portalStories.length === 0) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedStoryId = params.get('story');
    if (sharedStoryId) {
      const match = portalStories.find((s) => s.id === sharedStoryId);
      if (match) {
        setSelectedStory(match);
        deepLinkHandledRef.current = true;
      }
    } else {
      deepLinkHandledRef.current = true;
    }
  }, [portalStories]);

  const handleOpenStory = useCallback((story: Story) => {
    setSelectedStory(story);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('story', story.id);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  // Open shared profile or ad deep-link (?profile=<uid>, ?view=editors|reporters, ?ad=<id>) on load
  const profileLinkHandledRef = useRef(false);
  useEffect(() => {
    if (profileLinkHandledRef.current) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const adId = params.get('ad');
    const profileId = params.get('profile');
    const viewParam = params.get('view');
    if (adId) {
      setHighlightedAdId(adId);
      setActiveTab('ads');
      profileLinkHandledRef.current = true;
    } else if (profileId) {
      setSelectedProfileId(profileId);
      setSelectedAuthorFallbackName(null);
      setActiveTab('team');
      profileLinkHandledRef.current = true;
    } else if (viewParam === 'editors') {
      setProfileFilter('editor');
      setSelectedProfileId(null);
      setActiveTab('team');
      profileLinkHandledRef.current = true;
    } else if (viewParam === 'reporters') {
      setProfileFilter('reporter');
      setSelectedProfileId(null);
      setActiveTab('team');
      profileLinkHandledRef.current = true;
    } else {
      profileLinkHandledRef.current = true;
    }
  }, []);

  const handleOpenAds = useCallback(() => {
    setSelectedStory(null);
    setActiveTab('ads');
  }, []);

  const handleAdClick = useCallback(
    async (ad: Advertisement) => {
      if (!user || !user.emailVerified || ad.id === 'preview' || ad.status !== 'active') return;
      try {
        await updateDoc(doc(db, 'advertisements', ad.id), {
          clickCount: (ad.clickCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking ad click tracking
      }
    },
    [user]
  );

  const handleOpenTeam = useCallback((filter: ProfileDirectoryFilter = 'all') => {
    setProfileFilter(filter);
    setSelectedProfileId(null);
    setSelectedAuthorFallbackName(null);
    setSelectedStory(null);
    setActiveTab('team');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      url.searchParams.delete('story');
      if (filter === 'editor') url.searchParams.set('view', 'editors');
      else if (filter === 'reporter') url.searchParams.set('view', 'reporters');
      else url.searchParams.delete('view');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const handleSelectProfile = useCallback(
    (profileId: string | null, filter?: ProfileDirectoryFilter, authorFallbackName?: string | null) => {
      if (filter) setProfileFilter(filter);
      setSelectedProfileId(profileId);
      setSelectedAuthorFallbackName(authorFallbackName ?? null);
      setSelectedStory(null);
      setActiveTab('team');
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('story');
        url.searchParams.delete('view');
        if (profileId) {
          url.searchParams.set('profile', profileId);
        } else {
          url.searchParams.delete('profile');
        }
        window.history.replaceState({}, '', url.toString());
      }
    },
    []
  );

  const handleCloseStory = useCallback(() => {
    setSelectedStory(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('story');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  // Keep selectedStory synced with live snapshots
  const activeModalStory = useMemo(() => {
    if (!selectedStory) return null;
    const live =
      publishedStories.find((s) => s.id === selectedStory.id) ||
      allStories.find((s) => s.id === selectedStory.id);
    return live || selectedStory;
  }, [selectedStory, publishedStories, allStories]);

  const portalLogoUrl = useMemo(() => {
    const safe = sanitizeSafeUrl(
      siteSettings?.logoUrl || '',
      VALIDATION_LIMITS.photoUrlMax,
      { allowRelative: true }
    );
    return safe || BRAND_LOGO_URL;
  }, [siteSettings?.logoUrl]);

  const footerTaglineText = useMemo(() => {
    if (siteSettings) {
      const custom =
        language === 'hi' ? siteSettings.footerTaglineHi : siteSettings.footerTaglineEn;
      if (custom && custom.trim()) return custom;
    }
    return t.footerTagline;
  }, [siteSettings, language, t.footerTagline]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-zinc-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark + Logo */}
          <a
            href="#newsroom"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('portal');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-3 whitespace-nowrap shrink-0"
          >
            <img
              src={portalLogoUrl}
              alt="India's Youth Voice News Web Portal"
              className="w-9 h-9 rounded-full object-cover border border-stone-300 shrink-0"
            />
            <span className="font-serif text-lg sm:text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0">
              {siteSettings
                ? language === 'hi'
                  ? siteSettings.portalTitleHi
                  : siteSettings.portalTitleEn
                : t.brandName}
            </span>
          </a>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={() => setActiveTab('portal')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'portal' || activeTab === 'videos'
                  ? 'border-orange-700 text-zinc-900'
                  : 'border-transparent hover:text-zinc-900'
              }`}
            >
              {t.navNewsroom}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('elections')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'elections'
                  ? 'border-orange-700 text-zinc-900'
                  : 'border-transparent hover:text-zinc-900'
              }`}
            >
              {t.navElections}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'submit'
                  ? 'border-orange-700 text-zinc-900'
                  : 'border-transparent hover:text-zinc-900'
              }`}
            >
              {t.navSubmit}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reporter')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'reporter'
                  ? 'border-orange-700 text-zinc-900'
                  : 'border-transparent hover:text-zinc-900'
              }`}
            >
              {t.navReporter}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'admin'
                  ? 'border-orange-700 text-zinc-900'
                  : 'border-transparent hover:text-zinc-900'
              }`}
            >
              {t.navAdmin}
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="hidden md:inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-900 bg-white border border-stone-300 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[120px] truncate">
                  {profile?.displayName || user.displayName || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-zinc-500" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="hidden md:inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.reporterLogin}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="md:hidden p-2 rounded-lg text-zinc-700 hover:bg-stone-200/70 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-stone-200 bg-[#FAF8F5] px-4 py-4 space-y-2">
            {(
              [
                ['portal', t.navNewsroom],
                ['elections', t.navElections],
                ['videos', t.navVideos],
                ['submit', t.navSubmit],
                ['reporter', t.navReporter],
                ['team', 'संपादक व पत्रकार'],
                ['ads', 'विज्ञापन पोर्टल'],
                ['admin', t.navAdmin],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  setActiveTab(tabId);
                  setMobileMenuOpen(false);
                }}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                  activeTab === tabId ? 'bg-zinc-900 text-white' : 'text-zinc-700 hover:bg-stone-200/60'
                }`}
              >
                {label}
              </button>
            ))}

            <div className="pt-2 border-t border-stone-200">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    void handleSignOut();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-sm font-medium text-zinc-800 hover:bg-stone-200/60 rounded-lg cursor-pointer"
                >
                  {t.signOut} ({profile?.displayName || user.displayName})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void handleSignIn();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-center text-sm font-medium text-white bg-zinc-900 rounded-lg cursor-pointer"
                >
                  {t.reporterLogin}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Secondary Edition Bar for Dashboard Pages (Hindi Only) */}
      {activeTab !== 'portal' && activeTab !== 'videos' && activeTab !== 'elections' && (
        <div className="border-b border-stone-200 bg-white/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4">
            <span className="text-xs text-zinc-500 truncate">{t.editionLabel}</span>
            <span className="px-2.5 py-1 text-xs font-medium rounded-md bg-stone-200/70 text-zinc-800 shrink-0">
              हिन्दी संस्करण
            </span>
          </div>
        </div>
      )}

      {authError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="bg-red-50 border border-red-200 text-red-900 text-sm rounded-xl px-4 py-3 flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-red-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {(activeTab === 'portal' || activeTab === 'videos') && (
          <NewsPortalView
            stories={portalStories}
            approvedReporters={approvedReporters}
            siteSettings={siteSettings}
            leadElectionRace={activeElectionRaces[0] || null}
            language={language}
            initialMediaFilter={activeTab === 'videos' ? 'video' : 'all'}
            onSelectStory={handleOpenStory}
            onOpenElections={() => setActiveTab('elections')}
            onOpenTeam={handleOpenTeam}
            onSelectProfile={(uid, name) => handleSelectProfile(uid, undefined, name)}
            onLanguageChange={() => {}}
            canQuickPublish={isAdmin}
            onQuickPublish={() => setActiveTab('admin')}
            advertisements={activeAds}
            onOpenAdPortal={handleOpenAds}
            onAdClick={(ad) => void handleAdClick(ad)}
          />
        )}

        {activeTab === 'elections' && (
          <ElectionDeskView
            language={language}
            races={activeElectionRaces}
            polls={activeElectionPolls}
            stories={portalStories}
            votedPollMap={votedPollMap}
            user={user}
            onSelectStory={handleOpenStory}
            onSignIn={handleSignIn}
            onLanguageChange={() => {}}
          />
        )}

        {activeTab === 'submit' && (
          <SubmitTipView
            language={language}
            user={user}
            displayName={profile?.displayName || user?.displayName || ''}
            mySubmissions={mySubmissions}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'reporter' && (
          <ReporterDeskView
            language={language}
            user={user}
            profile={profile}
            myStories={myStories}
            onSignIn={handleSignIn}
            onRefreshProfile={handleRefreshProfile}
            onViewMyProfile={() => {
              if (user?.uid) {
                handleSelectProfile(user.uid, isStaff ? 'editor' : 'reporter', profile?.displayName);
              } else {
                handleOpenTeam('all');
              }
            }}
          />
        )}

        {activeTab === 'team' && (
          <ProfileDirectoryView
            language={language}
            user={user}
            currentProfile={profile}
            profiles={isStaff && allUsersPublic.length > 0 ? allUsersPublic.filter((u) => u.reporterStatus === 'approved' || u.role === 'admin' || u.role === 'moderator') : approvedReporters}
            stories={portalStories}
            selectedProfileId={selectedProfileId}
            selectedAuthorFallbackName={selectedAuthorFallbackName}
            initialFilter={profileFilter}
            onSelectProfile={(id, nextFilter) => handleSelectProfile(id, nextFilter)}
            onSelectStory={handleOpenStory}
            onProfileUpdated={handleRefreshProfile}
            onBackToPortal={() => setActiveTab('portal')}
          />
        )}

        {activeTab === 'ads' && (
          <AdvertisementPortalView
            user={user}
            activeAds={activeAds}
            manageAds={isAdmin ? allAds : myAds}
            highlightedAdId={highlightedAdId}
            onSignIn={handleSignIn}
            onAdClick={(ad) => void handleAdClick(ad)}
          />
        )}

        {activeTab === 'admin' && (
          <AdminModerationView
            language={language}
            user={user}
            profile={profile}
            allStories={allStories}
            allSubmissions={allSubmissions}
            allUsersPublic={allUsersPublic}
            allUsersPrivate={allUsersPrivate}
            moderationLogs={moderationLogs}
            siteSettings={siteSettings}
            electionRaces={electionRaces}
            electionPolls={adminElectionPolls.length > 0 ? adminElectionPolls : electionPolls}
            onPreviewStory={handleOpenStory}
            onRefreshAdminData={loadAdminData}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <img
              src={portalLogoUrl}
              alt="India's Youth Voice"
              className="w-7 h-7 rounded-full object-cover border border-stone-200"
            />
            <span>{footerTaglineText}</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('portal')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              {t.navNewsroom}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('elections')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              {t.navElections}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('videos')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              {t.navVideos}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              {t.navSubmit}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reporter')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              {t.navReporter}
            </button>
            <button
              type="button"
              onClick={() => handleOpenTeam('editor')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              संपादक मंडल
            </button>
            <button
              type="button"
              onClick={() => handleOpenTeam('reporter')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              पत्रकार प्रोफ़ाइल
            </button>
            <button
              type="button"
              onClick={handleOpenAds}
              className="hover:text-zinc-900 cursor-pointer font-medium text-orange-700"
            >
              विज्ञापन पोर्टल
            </button>
          </div>
        </div>
      </footer>

      <StoryReaderModal
        story={activeModalStory}
        language={language}
        hasLiked={activeModalStory ? likedStoryIds.has(activeModalStory.id) : false}
        isSignedIn={Boolean(user)}
        onClose={handleCloseStory}
        onLike={handleLikeStory}
        onRequireSignIn={() => void handleSignIn()}
        onViewTracked={(s) => void handleViewTracked(s)}
        onSelectAuthor={(authorId, authorName) =>
          handleSelectProfile(authorId, undefined, authorName)
        }
        advertisements={activeAds}
        onOpenAdPortal={handleOpenAds}
        onAdClick={(ad) => void handleAdClick(ad)}
      />
    </div>
  );
}
