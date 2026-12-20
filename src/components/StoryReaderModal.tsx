import React, { useEffect, useState } from 'react';
import { ExternalLink, Eye, Heart, Play, X } from 'lucide-react';
import { CATEGORY_LABELS, MEDIA_LABELS, UI_TEXT } from '../i18n/translations';
import { Advertisement, Language, Story } from '../types/portal';
import { EditorialImage } from './EditorialImage';
import { LocalAdBanner } from './LocalAdBanner';
import { SocialShareBar } from './SocialShareBar';

interface StoryReaderModalProps {
  story: Story | null;
  language: Language;
  hasLiked: boolean;
  isSignedIn: boolean;
  onClose: () => void;
  onLike: (story: Story) => Promise<void>;
  onRequireSignIn: () => void;
  onViewTracked: (story: Story) => void;
  onSelectAuthor?: (authorId: string, authorName: string) => void;
  advertisements?: Advertisement[];
  onOpenAdPortal?: () => void;
  onAdClick?: (ad: Advertisement) => void;
}

function isAllowedHost(hostname: string, rootDomain: string): boolean {
  const host = hostname.toLowerCase();
  return host === rootDomain || host.endsWith(`.${rootDomain}`);
}

function getEmbedVideoUrl(
  url: string
): { type: 'iframe' | 'video' | 'social_link' | 'none'; src: string; platform?: string } {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('//') || /\s/.test(trimmed)) {
    return { type: 'none', src: '' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { type: 'none', src: '' };
    }

    const host = parsed.hostname.toLowerCase();
    const safeExternalUrl = parsed.toString();

    if (isAllowedHost(host, 'youtube.com') || isAllowedHost(host, 'youtube-nocookie.com')) {
      const videoId = parsed.searchParams.get('v');
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${videoId}` };
      }
      if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        const segmentId = parsed.pathname.split('/')[2] || '';
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(segmentId)) {
          return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${segmentId}` };
        }
      }
    }

    if (host === 'youtu.be') {
      const videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${videoId}` };
      }
    }

    if (isAllowedHost(host, 'vimeo.com')) {
      const id = parsed.pathname.replace(/^\/+/, '').split('/').pop() || '';
      if (/^[0-9]{1,20}$/.test(id)) {
        return { type: 'iframe', src: `https://player.vimeo.com/video/${id}` };
      }
    }

    if (isAllowedHost(host, 'instagram.com')) {
      const cleanPath = parsed.pathname.replace(/\/$/, '');
      if (/^\/(p|reel|tv)\/[a-zA-Z0-9_.-]+$/.test(cleanPath)) {
        return {
          type: 'iframe',
          src: `https://www.instagram.com${cleanPath}/embed`,
          platform: 'Instagram',
        };
      }
      return { type: 'social_link', src: safeExternalUrl, platform: 'Instagram' };
    }

    if (isAllowedHost(host, 'facebook.com') || host === 'fb.watch') {
      return {
        type: 'iframe',
        src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(safeExternalUrl)}&show_text=false`,
        platform: 'Facebook',
      };
    }

    if (isAllowedHost(host, 'x.com') || isAllowedHost(host, 'twitter.com')) {
      return { type: 'social_link', src: safeExternalUrl, platform: 'X (Twitter)' };
    }

    let decodedPath = parsed.pathname;
    try {
      decodedPath = decodeURIComponent(parsed.pathname);
    } catch {
      decodedPath = parsed.pathname;
    }

    if (
      parsed.protocol === 'https:' &&
      (/\.(mp4|webm|ogg|mov|m4v|mkv)$/i.test(decodedPath) ||
        (host === 'firebasestorage.googleapis.com' && decodedPath.includes('/news_media/videos/')))
    ) {
      return { type: 'video', src: safeExternalUrl };
    }

    return { type: 'social_link', src: safeExternalUrl, platform: host };
  } catch {
    return { type: 'none', src: '' };
  }
}

export const StoryReaderModal: React.FC<StoryReaderModalProps> = ({
  story,
  language,
  hasLiked,
  isSignedIn,
  onClose,
  onLike,
  onRequireSignIn,
  onViewTracked,
  onSelectAuthor,
  advertisements = [],
  onOpenAdPortal,
  onAdClick,
}) => {
  const [readerLang] = useState<Language>('hi');
  const [liking, setLiking] = useState(false);

  useEffect(() => {
    if (story && !story.isStarterFallback) {
      onViewTracked(story);
    }
  }, [story?.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (story) {
      window.addEventListener('keydown', handleKey);
    }
    return () => window.removeEventListener('keydown', handleKey);
  }, [story, onClose]);

  if (!story) return null;

  const t = UI_TEXT[readerLang];
  const title = readerLang === 'hi' ? story.titleHi : story.titleEn;
  const summary = readerLang === 'hi' ? story.summaryHi : story.summaryEn;
  const body = readerLang === 'hi' ? story.bodyHi : story.bodyEn;
  const categoryText = CATEGORY_LABELS[story.category][readerLang];
  const mediaText = MEDIA_LABELS[story.mediaType][readerLang];
  const hasVideo = story.mediaType === 'video' || Boolean(story.videoUrl?.trim());
  const videoEmbed: ReturnType<typeof getEmbedVideoUrl> = hasVideo
    ? getEmbedVideoUrl(story.videoUrl)
    : { type: 'none', src: '' };

  const handleLikeClick = async () => {
    if (story.isStarterFallback) return;
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    if (hasLiked || liking) return;
    setLiking(true);
    try {
      await onLike(story);
    } finally {
      setLiking(false);
    }
  };

  const paragraphs = body.split('\n\n').filter((p) => p.trim().length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4 md:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article className="bg-[#FAF8F5] border border-stone-300 rounded-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-stone-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-xs text-zinc-600 min-w-0">
            <span className="font-semibold text-orange-700 whitespace-nowrap">{mediaText}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{categoryText}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{story.authorCity}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="px-2.5 py-1 text-xs font-medium rounded-md bg-stone-200/70 text-zinc-800 whitespace-nowrap shrink-0">
              हिन्दी
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeReader}
              className="p-2 rounded-lg text-zinc-600 hover:text-zinc-900 hover:bg-stone-200/70 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 md:p-10">
          <header className="max-w-3xl mx-auto mb-8">
            <h1 className="font-serif text-3xl md:text-4xl font-semibold text-zinc-900 leading-tight text-balance mb-4">
              {title}
            </h1>
            <p className="text-lg text-zinc-600 leading-relaxed mb-6">{summary}</p>
            <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-y border-stone-200 text-sm text-zinc-600">
              <div className="flex items-center gap-2 flex-wrap">
                {onSelectAuthor ? (
                  <button
                    type="button"
                    onClick={() => onSelectAuthor(story.authorId, story.authorName)}
                    className="font-semibold text-zinc-900 hover:text-orange-700 underline underline-offset-2 decoration-stone-300 hover:decoration-orange-700 cursor-pointer"
                  >
                    {story.authorName}
                  </button>
                ) : (
                  <span className="font-semibold text-zinc-900">{story.authorName}</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{story.authorCity}</span>
                <span aria-hidden="true">·</span>
                <span>{story.readOrDuration}</span>
              </div>
              <div className="flex items-center gap-4 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-zinc-500" />
                  {story.viewCount.toLocaleString()} {t.viewsLabel}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Heart className={`w-4 h-4 ${hasLiked ? 'fill-orange-600 text-orange-600' : 'text-zinc-500'}`} />
                  {story.likeCount.toLocaleString()} {t.likesLabel}
                </span>
              </div>
            </div>
          </header>

          {hasVideo ? (
            <div className="max-w-3xl mx-auto mb-8">
              {videoEmbed.type === 'iframe' ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-stone-200 bg-zinc-900">
                  <iframe
                    src={videoEmbed.src}
                    title={title}
                    className="w-full h-full"
                    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : videoEmbed.type === 'video' ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-stone-200 bg-zinc-900">
                  <video
                    src={videoEmbed.src}
                    controls
                    controlsList="nodownload"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : videoEmbed.type === 'social_link' ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-stone-200 relative">
                  <EditorialImage
                    src={story.coverImageUrl}
                    alt={title}
                    mediaType="video"
                    title={title}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between p-6 gap-4">
                    <div className="flex items-center gap-3 text-white">
                      <span className="w-10 h-10 rounded-full bg-orange-600 flex items-center justify-center shrink-0">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </span>
                      <div>
                        <p className="text-xs text-orange-300 font-medium">{videoEmbed.platform}</p>
                        <p className="text-sm font-medium line-clamp-1">{title}</p>
                      </div>
                    </div>
                    <a
                      href={videoEmbed.src}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-white text-zinc-900 text-xs font-semibold rounded-lg hover:bg-stone-100 whitespace-nowrap shrink-0"
                    >
                      {readerLang === 'hi' ? 'वीडियो खोलें' : 'Watch on Platform'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-stone-200 relative">
                  <EditorialImage
                    src={story.coverImageUrl}
                    alt={title}
                    mediaType="video"
                    title={title}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-end p-6">
                    <div className="flex items-center gap-3 text-white">
                      <span className="w-10 h-10 rounded-full bg-orange-600 flex items-center justify-center shrink-0">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </span>
                      <span className="text-sm font-medium">
                        {story.videoUrl || (readerLang === 'hi' ? 'फील्ड वीडियो रिपोर्ट प्रतिलेख' : 'Field Video Report & Transcript')}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : story.coverImageUrl ? (
            <figure className="max-w-3xl mx-auto mb-8">
              <div className="aspect-video w-full rounded-xl overflow-hidden border border-stone-200">
                <EditorialImage
                  src={story.coverImageUrl}
                  alt={title}
                  mediaType="article"
                  title={title}
                />
              </div>
              <figcaption className="text-xs font-serif italic text-zinc-500 mt-2">
                {story.authorName} · {story.authorCity}
              </figcaption>
            </figure>
          ) : null}

          <div className="max-w-prose mx-auto space-y-5 text-zinc-800 text-base leading-relaxed">
            {paragraphs.map((para, idx) => (
              <p
                key={idx}
                className={
                  idx === 0 && story.mediaType === 'article'
                    ? 'first-letter:text-5xl first-letter:font-serif first-letter:font-semibold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-zinc-900'
                    : ''
                }
              >
                {para}
              </p>
            ))}
          </div>

          <div className="max-w-prose mx-auto mt-10 pt-6 border-t border-stone-200 space-y-6">
            <LocalAdBanner
              ads={advertisements}
              placement="every_news"
              contextStoryTitle={title}
              onAdClick={onAdClick}
              onOpenAdPortal={onOpenAdPortal}
            />

            <SocialShareBar
              title={title}
              summary={summary}
              storyId={story.id}
              language={readerLang}
              variant="full"
            />

            <footer className="pt-5 border-t border-stone-200 flex items-center justify-between gap-4">
              {!story.isStarterFallback ? (
                <button
                  type="button"
                  onClick={handleLikeClick}
                  disabled={hasLiked || liking}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    hasLiked
                      ? 'bg-orange-50 text-orange-800 border border-orange-200 cursor-default'
                      : 'bg-zinc-900 text-white hover:bg-zinc-800'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${hasLiked ? 'fill-orange-600 text-orange-600' : ''}`} />
                  {hasLiked ? t.appreciated : t.appreciateStory}
                  <span className="tabular-nums">({story.likeCount})</span>
                </button>
              ) : (
                <span className="text-xs text-zinc-500">
                  {readerLang === 'hi'
                    ? 'प्रारंभिक संपादकीय संस्करण · लाइव डेटाबेस से जोड़ने के लिए एडमिन डेस्क का उपयोग करें'
                    : 'Curated starter edition · Publish to Firestore in Admin Desk for live reader engagement'}
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 border border-stone-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.closeReader}
              </button>
            </footer>
          </div>
        </div>
      </article>
    </div>
  );
};
