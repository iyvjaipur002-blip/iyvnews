import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Film,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Vote,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  ELECTION_STATUS_LABELS,
  MEDIA_LABELS,
  UI_TEXT,
} from '../i18n/translations';
import { sanitizeSafeUrl, VALIDATION_LIMITS } from '../lib/firebase';
import {
  Advertisement,
  ElectionRace,
  Language,
  SiteSettings,
  Story,
  StoryCategory,
  StoryMediaType,
  UserPublic,
} from '../types/portal';
import { EditorialImage } from './EditorialImage';
import { LocalAdBanner } from './LocalAdBanner';
import { SocialShareBar } from './SocialShareBar';

interface NewsPortalViewProps {
  stories: Story[];
  approvedReporters: UserPublic[];
  siteSettings?: SiteSettings | null;
  leadElectionRace?: ElectionRace | null;
  language: Language;
  initialMediaFilter?: 'all' | StoryMediaType;
  onSelectStory: (story: Story) => void;
  onOpenElections?: () => void;
  onOpenTeam?: (filter?: 'all' | 'editor' | 'reporter') => void;
  onSelectProfile?: (profileId: string, authorName?: string) => void;
  onLanguageChange?: (lang: Language) => void;
  canQuickPublish?: boolean;
  onQuickPublish?: () => void;
  advertisements?: Advertisement[];
  onOpenAdPortal?: () => void;
  onAdClick?: (ad: Advertisement) => void;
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

export const NewsPortalView: React.FC<NewsPortalViewProps> = ({
  stories,
  approvedReporters,
  siteSettings = null,
  leadElectionRace = null,
  language,
  initialMediaFilter = 'all',
  onSelectStory,
  onOpenElections,
  onOpenTeam,
  onSelectProfile,
  canQuickPublish = false,
  onQuickPublish,
  advertisements = [],
  onOpenAdPortal,
  onAdClick,
}) => {
  const [mediaFilter, setMediaFilter] = useState<'all' | StoryMediaType>(initialMediaFilter);
  const [categoryFilter, setCategoryFilter] = useState<'all' | StoryCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [isSlideshowPaused, setIsSlideshowPaused] = useState(false);
  const [breakingIndex, setBreakingIndex] = useState(0);
  const [isBreakingPaused, setIsBreakingPaused] = useState(false);

  useEffect(() => {
    setMediaFilter(initialMediaFilter);
  }, [initialMediaFilter]);

  const t = UI_TEXT[language];

  const breakingStories = useMemo(() => {
    const featured = stories.filter((s) => s.isFeatured);
    const others = stories.filter((s) => !s.isFeatured);
    return [...featured, ...others].slice(0, 6);
  }, [stories]);

  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stories.filter((s) => {
      if (mediaFilter !== 'all' && s.mediaType !== mediaFilter) return false;
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.titleEn.toLowerCase().includes(q) ||
        s.titleHi.toLowerCase().includes(q) ||
        s.summaryEn.toLowerCase().includes(q) ||
        s.summaryHi.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q) ||
        s.authorCity.toLowerCase().includes(q)
      );
    });
  }, [stories, mediaFilter, categoryFilter, searchQuery]);

  const slideshowStories = useMemo(() => {
    if (filteredStories.length === 0) return [];
    const featured = filteredStories.filter((s) => s.isFeatured);
    const rest = filteredStories.filter((s) => !s.isFeatured);
    return [...featured, ...rest].slice(0, 4);
  }, [filteredStories]);

  useEffect(() => {
    setActiveSlide(0);
  }, [slideshowStories.length, mediaFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    if (breakingStories.length <= 1 || isBreakingPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setBreakingIndex((prev) => (prev + 1) % breakingStories.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [breakingStories.length, isBreakingPaused]);

  useEffect(() => {
    if (slideshowStories.length <= 1 || isSlideshowPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slideshowStories.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slideshowStories.length, isSlideshowPaused]);

  const currentSlideStory =
    slideshowStories[activeSlide] || slideshowStories[0] || null;
  const activeBreakingStory =
    breakingStories[breakingIndex % Math.max(1, breakingStories.length)] || null;

  const liveHighlightStories = useMemo(() => {
    const videos = filteredStories.filter((s) => s.mediaType === 'video');
    const nonVideos = filteredStories.filter((s) => s.mediaType !== 'video');
    return [...videos, ...nonVideos].slice(0, 3);
  }, [filteredStories]);

  const leadStory = currentSlideStory;

  const videoStories = useMemo(
    () => filteredStories.filter((s) => s.mediaType === 'video' && s.id !== leadStory?.id),
    [filteredStories, leadStory]
  );

  const secondaryStories = useMemo(
    () =>
      filteredStories.filter(
        (s) => s.id !== leadStory?.id && (mediaFilter === 'video' ? false : s.mediaType === 'article')
      ),
    [filteredStories, leadStory, mediaFilter]
  );

  const topGridStories = secondaryStories.slice(0, 2);
  const archiveListStories = secondaryStories.slice(2);

  const formattedDate = useMemo(() => {
    return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  }, [language]);

  const showBreakingBar = siteSettings ? siteSettings.breakingEnabled : true;
  const customBreakingText = siteSettings
    ? (language === 'hi' ? siteSettings.breakingCustomHi : siteSettings.breakingCustomEn).trim()
    : '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Breaking News Bar */}
      {showBreakingBar && (customBreakingText || activeBreakingStory) && (
        <section
          onMouseEnter={() => setIsBreakingPaused(true)}
          onMouseLeave={() => setIsBreakingPaused(false)}
          aria-label={t.breakingNewsLabel}
          className="bg-zinc-900 text-white rounded-xl px-4 py-2.5 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-700 text-white text-xs font-semibold rounded-md whitespace-nowrap shrink-0">
              <Radio className="w-3.5 h-3.5" />
              {t.breakingNewsLabel}
            </span>
            {customBreakingText ? (
              <p className="text-sm font-medium text-zinc-100 truncate">
                {customBreakingText}
              </p>
            ) : (
              activeBreakingStory && (
                <button
                  type="button"
                  onClick={() => onSelectStory(activeBreakingStory)}
                  className="text-left text-sm font-medium text-zinc-100 hover:text-orange-300 transition-colors truncate cursor-pointer"
                >
                  <span className="text-orange-300 mr-2 font-mono text-xs">
                    [{activeBreakingStory.authorCity}]
                  </span>
                  {language === 'hi'
                    ? activeBreakingStory.titleHi
                    : activeBreakingStory.titleEn}
                </button>
              )
            )}
          </div>

          {!customBreakingText && breakingStories.length > 1 && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="hidden sm:inline font-mono text-xs text-zinc-400 mr-1.5 tabular-nums">
                {String((breakingIndex % breakingStories.length) + 1).padStart(2, '0')}/
                {String(breakingStories.length).padStart(2, '0')}
              </span>
              <button
                type="button"
                aria-label={t.slideshowPrev}
                onClick={() =>
                  setBreakingIndex(
                    (prev) => (prev - 1 + breakingStories.length) % breakingStories.length
                  )
                }
                className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isBreakingPaused ? t.slideshowPlay : t.slideshowPause}
                onClick={() => setIsBreakingPaused((p) => !p)}
                className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {isBreakingPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                aria-label={t.slideshowNext}
                onClick={() =>
                  setBreakingIndex((prev) => (prev + 1) % breakingStories.length)
                }
                className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Operational Masthead & Workspace Filter Bar */}
      <section className="border-y border-stone-200 py-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-900">{formattedDate}</span>
            <span aria-hidden="true">·</span>
            <span>
              {siteSettings &&
              (language === 'hi' ? siteSettings.editionTaglineHi : siteSettings.editionTaglineEn)
                ? language === 'hi'
                  ? siteSettings.editionTaglineHi
                  : siteSettings.editionTaglineEn
                : t.editionLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canQuickPublish && onQuickPublish && (
              <button
                type="button"
                onClick={onQuickPublish}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                समाचार भेजें व प्रकाशित करें
              </button>
            )}
            {/* Format Segmented Control */}
            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
              {(['all', 'article', 'video'] as const).map((fmt) => {
                const label =
                  fmt === 'all' ? t.allMedia : fmt === 'article' ? t.articlesOnly : t.videosOnly;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setMediaFilter(fmt)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mediaFilter === fmt
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Category Filter & Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2 border-t border-stone-200/70">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-stone-200/60'
              }`}
            >
              {t.allCategories}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-900 hover:bg-stone-200/60'
                }`}
              >
                {CATEGORY_LABELS[cat][language]}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
            />
          </div>
        </div>
      </section>

      {filteredStories.length === 0 ? (
        <section className="bg-white border border-stone-200 rounded-xl p-12 text-center">
          <p className="font-serif text-xl text-zinc-800 mb-4">{t.noStoriesMatch}</p>
          <button
            type="button"
            onClick={() => {
              setMediaFilter('all');
              setCategoryFilter('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {t.resetFilters}
          </button>
        </section>
      ) : (
        <>
          {/* Tier 1: Interactive Lead Story Slideshow */}
          {leadStory && (
            <section
              onMouseEnter={() => setIsSlideshowPaused(true)}
              onMouseLeave={() => setIsSlideshowPaused(false)}
              className="bg-white border border-stone-200 rounded-xl overflow-hidden"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7 relative min-h-[280px] lg:min-h-[430px] bg-zinc-900">
                  <EditorialImage
                    key={leadStory.id}
                    src={leadStory.coverImageUrl}
                    alt={language === 'hi' ? leadStory.titleHi : leadStory.titleEn}
                    mediaType={leadStory.mediaType}
                    title={language === 'hi' ? leadStory.titleHi : leadStory.titleEn}
                    className="w-full h-full object-cover transition-opacity duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent pointer-events-none" />

                  {/* Slide Controls Overlay */}
                  <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      {leadStory.mediaType === 'video' && (
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-white bg-black/50 backdrop-blur-xs px-3 py-1.5 rounded-lg">
                          <Play className="w-3.5 h-3.5 fill-orange-500 text-orange-500" />
                          {leadStory.readOrDuration}
                        </span>
                      )}
                    </div>

                    {slideshowStories.length > 1 && (
                      <div className="flex items-center gap-1.5 bg-black/65 backdrop-blur-xs rounded-lg p-1 text-white">
                        <button
                          type="button"
                          aria-label={t.slideshowPrev}
                          onClick={() =>
                            setActiveSlide(
                              (prev) => (prev - 1 + slideshowStories.length) % slideshowStories.length
                            )
                          }
                          className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={isSlideshowPaused ? t.slideshowPlay : t.slideshowPause}
                          onClick={() => setIsSlideshowPaused((p) => !p)}
                          className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                        >
                          {isSlideshowPaused ? (
                            <Play className="w-3.5 h-3.5" />
                          ) : (
                            <Pause className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="px-2 font-mono text-xs tabular-nums">
                          {String(activeSlide + 1).padStart(2, '0')} /{' '}
                          {String(slideshowStories.length).padStart(2, '0')}
                        </span>
                        <button
                          type="button"
                          aria-label={t.slideshowNext}
                          onClick={() =>
                            setActiveSlide((prev) => (prev + 1) % slideshowStories.length)
                          }
                          className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-5 p-6 md:p-10 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-zinc-500 mb-3">
                      <span className="font-semibold text-orange-700">{t.leadStoryKicker}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[leadStory.category][language]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{leadStory.authorCity}</span>
                    </div>

                    <h1 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-zinc-900 leading-tight text-balance mb-4">
                      {language === 'hi' ? leadStory.titleHi : leadStory.titleEn}
                    </h1>

                    <p className="text-base text-zinc-600 leading-relaxed">
                      {language === 'hi' ? leadStory.summaryHi : leadStory.summaryEn}
                    </p>
                  </div>

                  <div className="space-y-4 pt-5 border-t border-stone-200">
                    <div className="flex items-center justify-between gap-4">
                      <div className="text-xs text-zinc-600">
                        <span className="font-semibold text-zinc-900">{leadStory.authorName}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{leadStory.readOrDuration}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectStory(leadStory)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {leadStory.mediaType === 'video' ? t.watchReport : t.readFullStory}
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                    <SocialShareBar
                      title={language === 'hi' ? leadStory.titleHi : leadStory.titleEn}
                      summary={language === 'hi' ? leadStory.summaryHi : leadStory.summaryEn}
                      storyId={leadStory.id}
                      language={language}
                      variant="compact"
                    />
                  </div>
                </div>
              </div>

              {/* Slide Selector Strip */}
              {slideshowStories.length > 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-stone-200 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 bg-stone-50/70">
                  {slideshowStories.map((slide, idx) => {
                    const isCurrent = idx === activeSlide;
                    const slideTitle = language === 'hi' ? slide.titleHi : slide.titleEn;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setActiveSlide(idx)}
                        className={`text-left p-4 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-white border-t-2 border-t-orange-700'
                            : 'hover:bg-white/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 mb-1">
                          <span className="font-mono font-medium text-orange-700 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{CATEGORY_LABELS[slide.category][language]}</span>
                        </div>
                        <p
                          className={`text-sm font-medium line-clamp-2 ${
                            isCurrent ? 'text-zinc-900' : 'text-zinc-600'
                          }`}
                        >
                          {slideTitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Local Advertisement Banner (Homepage) */}
          <LocalAdBanner
            ads={advertisements}
            placement="homepage_banner"
            onAdClick={onAdClick}
            onOpenAdPortal={onOpenAdPortal}
          />

          {/* Live News Highlight Strip */}
          {(siteSettings ? siteSettings.liveEnabled : true) && liveHighlightStories.length > 0 && (
            <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-700 text-white text-xs font-semibold rounded-md whitespace-nowrap shrink-0">
                    <Radio className="w-3.5 h-3.5" />
                    {t.liveNowLabel}
                  </span>
                  <h2 className="font-serif text-xl font-semibold text-zinc-900">
                    {siteSettings &&
                    (language === 'hi' ? siteSettings.liveHeadingHi : siteSettings.liveHeadingEn)
                      ? language === 'hi'
                        ? siteSettings.liveHeadingHi
                        : siteSettings.liveHeadingEn
                      : t.liveHighlightHeading}
                  </h2>
                </div>
                <p className="text-xs text-zinc-500">
                  {siteSettings &&
                  (language === 'hi' ? siteSettings.liveSubHi : siteSettings.liveSubEn)
                    ? language === 'hi'
                      ? siteSettings.liveSubHi
                      : siteSettings.liveSubEn
                    : t.liveHighlightSub}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-stone-200">
                {liveHighlightStories.map((item, idx) => {
                  const title = language === 'hi' ? item.titleHi : item.titleEn;
                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectStory(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectStory(item);
                        }
                      }}
                      className={`group cursor-pointer space-y-2 ${
                        idx > 0 ? 'pt-4 md:pt-0 md:pl-6' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <span className="font-medium text-red-700">
                          {MEDIA_LABELS[item.mediaType][language]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.authorCity}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{item.readOrDuration}</span>
                      </div>
                      <h3 className="font-serif text-base font-semibold text-zinc-900 group-hover:text-orange-700 transition-colors line-clamp-2">
                        {title}
                      </h3>
                      <p className="text-xs text-zinc-600 line-clamp-2">
                        {language === 'hi' ? item.summaryHi : item.summaryEn}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Live Election Desk Summary Strip */}
          {(siteSettings?.showElectionStrip ?? true) && leadElectionRace && onOpenElections && (
            <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                      <Vote className="w-3.5 h-3.5" />
                      {ELECTION_STATUS_LABELS[leadElectionRace.status][language]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {language === 'hi'
                        ? leadElectionRace.regionHi
                        : leadElectionRace.regionEn}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {leadElectionRace.declaredSeats}/{leadElectionRace.totalSeats}{' '}
                      {language === 'hi' ? 'घोषित' : 'declared'}
                    </span>
                  </div>
                  <h2 className="font-serif text-xl font-semibold text-zinc-900">
                    {language === 'hi'
                      ? leadElectionRace.titleHi
                      : leadElectionRace.titleEn}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onOpenElections}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {language === 'hi' ? 'चुनाव डेस्क खोलें' : 'Open Election Desk'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {leadElectionRace.contenders.slice(0, 4).map((c) => (
                  <div
                    key={c.partyCode + c.nameEn}
                    className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-900 truncate">
                        {language === 'hi' ? c.nameHi : c.nameEn}
                      </span>
                      <span className="font-mono text-zinc-500 shrink-0">{c.partyCode}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-xl font-semibold text-zinc-900 tabular-nums">
                        {c.seatsWon + c.seatsLeading}
                      </span>
                      <span className="font-mono text-xs text-zinc-600 tabular-nums">
                        {c.voteSharePercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            leadElectionRace.totalSeats > 0
                              ? ((c.seatsWon + c.seatsLeading) / leadElectionRace.totalSeats) * 100
                              : 0
                          )}%`,
                          backgroundColor: c.colorHex || '#C2410C',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tier 2A: Video Broadcast Desk */}
          {videoStories.length > 0 && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 pb-3">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-zinc-900">
                    {siteSettings &&
                    (language === 'hi'
                      ? siteSettings.videoDeskHeadingHi
                      : siteSettings.videoDeskHeadingEn)
                      ? language === 'hi'
                        ? siteSettings.videoDeskHeadingHi
                        : siteSettings.videoDeskHeadingEn
                      : t.videoDeskHeading}
                  </h2>
                  <p className="text-sm text-zinc-600 mt-1">
                    {siteSettings &&
                    (language === 'hi'
                      ? siteSettings.videoDeskSubHi
                      : siteSettings.videoDeskSubEn)
                      ? language === 'hi'
                        ? siteSettings.videoDeskSubHi
                        : siteSettings.videoDeskSubEn
                      : t.videoDeskSubheading}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {videoStories.map((video) => {
                  const title = language === 'hi' ? video.titleHi : video.titleEn;
                  const summary = language === 'hi' ? video.summaryHi : video.summaryEn;
                  return (
                    <div
                      key={video.id}
                      onClick={() => onSelectStory(video)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectStory(video);
                        }
                      }}
                      className="group bg-white border border-stone-200 rounded-xl overflow-hidden hover:border-stone-400 transition-colors cursor-pointer flex flex-col"
                    >
                      <div className="aspect-video w-full relative overflow-hidden bg-zinc-900">
                        <EditorialImage
                          src={video.coverImageUrl}
                          alt={title}
                          mediaType="video"
                          title={title}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end justify-between p-4">
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-white">
                            <span className="w-9 h-9 rounded-full bg-orange-600 flex items-center justify-center">
                              <Play className="w-4 h-4 fill-white ml-0.5" />
                            </span>
                            {MEDIA_LABELS.video[language]}
                          </span>
                          <span className="font-mono text-xs text-white/90 tabular-nums">
                            {video.readOrDuration}
                          </span>
                        </div>
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-zinc-500 mb-2">
                            <span className="font-medium text-blue-900">
                              {CATEGORY_LABELS[video.category][language]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{video.authorCity}</span>
                          </div>
                          <h3 className="font-serif text-xl font-semibold text-zinc-900 leading-snug text-balance group-hover:text-orange-700 transition-colors mb-2">
                            {title}
                          </h3>
                          <p className="text-sm text-zinc-600 line-clamp-2">{summary}</p>
                        </div>
                        <div className="flex items-center justify-between text-xs text-zinc-500 pt-3 border-t border-stone-100 tabular-nums">
                          <span>{video.authorName}</span>
                          <span>
                            {video.viewCount.toLocaleString()} {t.viewsLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Tier 2B: Secondary Editorial Articles */}
          {topGridStories.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {topGridStories.map((story) => {
                const title = language === 'hi' ? story.titleHi : story.titleEn;
                const summary = language === 'hi' ? story.summaryHi : story.summaryEn;
                return (
                  <div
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
                    <div className="aspect-[4/3] w-full overflow-hidden">
                      <EditorialImage
                        src={story.coverImageUrl}
                        alt={title}
                        mediaType={story.mediaType}
                        title={title}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-zinc-500 mb-2">
                          <span className="font-medium text-orange-700">
                            {CATEGORY_LABELS[story.category][language]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{story.authorCity}</span>
                          <span aria-hidden="true">·</span>
                          <span>{story.readOrDuration}</span>
                        </div>
                        <h3 className="font-serif text-xl font-semibold text-zinc-900 leading-snug text-balance group-hover:text-orange-700 transition-colors mb-2">
                          {title}
                        </h3>
                        <p className="text-sm text-zinc-600 line-clamp-3 leading-relaxed">
                          {summary}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-zinc-500 pt-3 border-t border-stone-100 tabular-nums">
                        <span className="font-medium text-zinc-800">{story.authorName}</span>
                        <span>
                          {story.viewCount.toLocaleString()} {t.viewsLabel} · {story.likeCount} {t.likesLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Tier 3: Text-Led Department & Campus Dispatches */}
          {archiveListStories.length > 0 && (
            <section className="bg-white border border-stone-200 rounded-xl p-6 md:p-8">
              <h2 className="font-serif text-xl font-semibold text-zinc-900 pb-4 border-b border-stone-200">
                {t.latestDispatches}
              </h2>
              <div className="divide-y divide-stone-200">
                {archiveListStories.map((story) => {
                  const title = language === 'hi' ? story.titleHi : story.titleEn;
                  const summary = language === 'hi' ? story.summaryHi : story.summaryEn;
                  return (
                    <div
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
                      className="py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 group cursor-pointer"
                    >
                      <div className="space-y-1.5 max-w-3xl">
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <span className="font-medium text-orange-700">
                            {CATEGORY_LABELS[story.category][language]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{story.authorCity}</span>
                          <span aria-hidden="true">·</span>
                          <span>{story.readOrDuration}</span>
                          {story.mediaType === 'video' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-blue-900 font-medium">
                                <Film className="w-3.5 h-3.5" />
                                {MEDIA_LABELS.video[language]}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-serif text-lg font-semibold text-zinc-900 group-hover:text-orange-700 transition-colors">
                          {title}
                        </h3>
                        <p className="text-sm text-zinc-600 line-clamp-2">{summary}</p>
                      </div>

                      <div className="flex items-center gap-4 text-xs text-zinc-500 shrink-0 tabular-nums">
                        <span>{story.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {story.viewCount.toLocaleString()} {t.viewsLabel}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Accredited Editors & Youth Correspondents Strip */}
      {(siteSettings?.showReportersStrip ?? true) && (
        <section className="border-t border-stone-200 pt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-xl font-semibold text-zinc-900">
              {t.accreditedReporters} व संपादक मंडल
            </h2>
            {onOpenTeam && (
              <div className="flex items-center gap-3 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => onOpenTeam('editor')}
                  className="text-zinc-700 hover:text-orange-700 cursor-pointer"
                >
                  संपादक प्रोफ़ाइल
                </button>
                <span aria-hidden="true" className="text-stone-300">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => onOpenTeam('reporter')}
                  className="text-orange-700 hover:text-orange-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  सभी पत्रकार प्रोफ़ाइल
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {approvedReporters.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {approvedReporters.map((rep) => {
                const safeAvatar = sanitizeSafeUrl(rep.photoUrl, VALIDATION_LIMITS.photoUrlMax);
                const isEd = rep.role === 'admin' || rep.role === 'moderator';
                return (
                  <button
                    key={rep.uid}
                    type="button"
                    onClick={() => onSelectProfile?.(rep.uid, rep.displayName)}
                    className={`text-left rounded-xl p-4 flex items-start gap-3 border transition-colors cursor-pointer ${
                      isEd
                        ? 'bg-zinc-900 text-white border-zinc-800 hover:border-orange-500'
                        : 'bg-white text-zinc-900 border-stone-200 hover:border-orange-700'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-sm font-semibold ${
                        isEd
                          ? 'bg-zinc-800 text-orange-300'
                          : 'bg-orange-50 text-orange-800'
                      }`}
                    >
                      {safeAvatar ? (
                        <img
                          src={safeAvatar}
                          alt={rep.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        rep.displayName.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-[11px] font-semibold ${
                          isEd ? 'text-orange-400' : 'text-orange-700'
                        }`}
                      >
                        {rep.role === 'admin'
                          ? 'मुख्य संपादक'
                          : rep.role === 'moderator'
                          ? 'संपादक'
                          : 'पत्रकार'}
                      </p>
                      <p
                        className={`text-sm font-semibold truncate ${
                          isEd ? 'text-white' : 'text-zinc-900'
                        }`}
                      >
                        {rep.displayName}
                      </p>
                      <p
                        className={`text-xs truncate ${
                          isEd ? 'text-zinc-400' : 'text-zinc-500'
                        }`}
                      >
                        {rep.beat || 'सामान्य डेस्क'} · {rep.city || 'भारत'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Portal-Wide Social Media Sharing Section */}
      {(siteSettings?.showShareBanner ?? true) && (
        <section className="bg-white border border-stone-200 rounded-xl p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1 max-w-xl">
            <h2 className="font-serif text-xl font-semibold text-zinc-900">
              {siteSettings &&
              (language === 'hi'
                ? siteSettings.sharePortalHeadingHi
                : siteSettings.sharePortalHeadingEn)
                ? language === 'hi'
                  ? siteSettings.sharePortalHeadingHi
                  : siteSettings.sharePortalHeadingEn
                : t.sharePortalHeading}
            </h2>
            <p className="text-sm text-zinc-600">
              {siteSettings &&
              (language === 'hi'
                ? siteSettings.sharePortalSubHi
                : siteSettings.sharePortalSubEn)
                ? language === 'hi'
                  ? siteSettings.sharePortalSubHi
                  : siteSettings.sharePortalSubEn
                : t.sharePortalSub}
            </p>
          </div>
          <SocialShareBar
            title="इंडियाज़ यूथ वॉइस न्यूज़ वेब पोर्टल — भारत के युवा पत्रकारों की हिन्दी आवाज़"
            language={language}
            variant="full"
          />
        </section>
      )}
    </div>
  );
};
