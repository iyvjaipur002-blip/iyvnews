import { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'hi';

export type UserRole = 'reader' | 'reporter' | 'moderator' | 'admin';

export type ReporterStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type StoryMediaType = 'article' | 'video';

export type StoryCategory =
  | 'civic'
  | 'campus'
  | 'tech'
  | 'climate'
  | 'culture'
  | 'careers'
  | 'election';

export type StoryStatus =
  | 'pending_review'
  | 'changes_requested'
  | 'published'
  | 'rejected';

export type SubmissionType =
  | 'news_tip'
  | 'campus_report'
  | 'video_pitch'
  | 'opinion';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export type ModerationActionType =
  | 'approve_reporter'
  | 'reject_reporter'
  | 'change_role'
  | 'publish_story'
  | 'request_changes'
  | 'reject_story'
  | 'approve_submission'
  | 'reject_submission'
  | 'seed_portal'
  | 'update_settings'
  | 'update_admin_access'
  | 'update_election';

export interface UserPublic {
  uid: string;
  displayName: string;
  photoUrl: string;
  role: UserRole;
  reporterStatus: ReporterStatus;
  city: string;
  beat: string;
  bio: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone: string;
  portfolioUrl: string;
  applicationNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Story {
  id: string;
  authorId: string;
  authorName: string;
  authorCity: string;
  mediaType: StoryMediaType;
  category: StoryCategory;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  bodyEn: string;
  bodyHi: string;
  coverImageUrl: string;
  videoUrl: string;
  readOrDuration: string;
  isFeatured: boolean;
  status: StoryStatus;
  moderationNote: string;
  moderatedBy: string;
  likeCount: number;
  viewCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  isStarterFallback?: boolean;
}

export interface Submission {
  id: string;
  submitterId: string;
  submitterName: string;
  city: string;
  submissionType: SubmissionType;
  language: 'en' | 'hi' | 'bilingual';
  headline: string;
  details: string;
  mediaLink: string;
  status: SubmissionStatus;
  reviewerNote: string;
  reviewedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ModerationLog {
  id: string;
  actorId: string;
  actorName: string;
  actionType: ModerationActionType;
  targetType: 'user' | 'story' | 'submission' | 'system';
  targetId: string;
  targetTitle: string;
  note: string;
  createdAt?: Timestamp;
}

export interface SiteSettings {
  id: string;
  portalTitleEn: string;
  portalTitleHi: string;
  editionTaglineEn: string;
  editionTaglineHi: string;
  logoUrl?: string;
  breakingEnabled: boolean;
  breakingCustomEn: string;
  breakingCustomHi: string;
  liveEnabled: boolean;
  liveHeadingEn: string;
  liveHeadingHi: string;
  liveSubEn: string;
  liveSubHi: string;
  videoDeskHeadingEn?: string;
  videoDeskHeadingHi?: string;
  videoDeskSubEn?: string;
  videoDeskSubHi?: string;
  sharePortalHeadingEn?: string;
  sharePortalHeadingHi?: string;
  sharePortalSubEn?: string;
  sharePortalSubHi?: string;
  footerTaglineEn?: string;
  footerTaglineHi?: string;
  showElectionStrip?: boolean;
  showReportersStrip?: boolean;
  showShareBanner?: boolean;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface AdminAccessConfig {
  id: string;
  authorizedEmails: string[];
  updatedBy: string;
  updatedAt?: Timestamp;
}

export type ElectionRaceStatus =
  | 'upcoming'
  | 'voting_open'
  | 'live_counting'
  | 'results_declared';

export interface ElectionContender {
  nameEn: string;
  nameHi: string;
  partyCode: string;
  colorHex: string;
  seatsWon: number;
  seatsLeading: number;
  voteSharePercent: number;
}

export interface ElectionRace {
  id: string;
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
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  isStarterFallback?: boolean;
}

export interface ElectionPoll {
  id: string;
  questionEn: string;
  questionHi: string;
  optionsEn: string[];
  optionsHi: string[];
  optionVotes: number[];
  totalVotes: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  isStarterFallback?: boolean;
}

export type AdMediaType = 'photo' | 'video';

export type AdPlacement = 'every_news' | 'homepage_banner' | 'sidebar';

export type AdStatus = 'pending' | 'active' | 'paused' | 'rejected';

export interface Advertisement {
  id: string;
  ownerId: string;
  businessName: string;
  city: string;
  mediaType: AdMediaType;
  mediaUrl: string;
  headline: string;
  description: string;
  targetUrl: string;
  contactPhone: string;
  placement: AdPlacement;
  status: AdStatus;
  viewCount: number;
  clickCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ActiveTab =
  | 'portal'
  | 'elections'
  | 'videos'
  | 'submit'
  | 'reporter'
  | 'team'
  | 'ads'
  | 'admin';
