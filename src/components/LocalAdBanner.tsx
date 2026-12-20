import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Link2,
  MapPin,
  Megaphone,
  Phone,
  Share2,
} from 'lucide-react';
import { sanitizeSafeUrl, VALIDATION_LIMITS } from '../lib/firebase';
import { Advertisement } from '../types/portal';

interface LocalAdBannerProps {
  ads: Advertisement[];
  placement: 'every_news' | 'homepage_banner';
  onAdClick?: (ad: Advertisement) => void;
  onOpenAdPortal?: () => void;
  contextStoryTitle?: string;
}

function resolveAdVideo(url: string): { type: 'iframe' | 'video' | 'link' | 'none'; src: string } {
  const safe = sanitizeSafeUrl(url, VALIDATION_LIMITS.adUrlMax);
  if (!safe) return { type: 'none', src: '' };
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${v}` };
      }
      if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        const seg = parsed.pathname.split('/')[2] || '';
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(seg)) {
          return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${seg}` };
        }
      }
    }
    if (host === 'youtu.be') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(seg)) {
        return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${seg}` };
      }
    }
    let decoded = parsed.pathname;
    try {
      decoded = decodeURIComponent(parsed.pathname);
    } catch {
      decoded = parsed.pathname;
    }
    if (
      parsed.protocol === 'https:' &&
      (/\.(mp4|webm|ogg|mov|m4v|mkv)$/i.test(decoded) ||
        (host === 'firebasestorage.googleapis.com' &&
          (decoded.includes('/ad_media/videos/') || decoded.includes('/news_media/videos/'))))
    ) {
      return { type: 'video', src: safe };
    }
    return { type: 'link', src: safe };
  } catch {
    return { type: 'none', src: '' };
  }
}

export function buildAdShareUrl(adId: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.searchParams.set('ad', adId);
  return url.toString();
}

export const LocalAdBanner: React.FC<LocalAdBannerProps> = ({
  ads,
  placement,
  onAdClick,
  onOpenAdPortal,
  contextStoryTitle,
}) => {
  const eligibleAds = useMemo(() => {
    const active = ads.filter((a) => a.status === 'active');
    if (placement === 'every_news') {
      const targeted = active.filter((a) => a.placement === 'every_news');
      return targeted.length > 0 ? targeted : active;
    }
    const home = active.filter(
      (a) => a.placement === 'homepage_banner' || a.placement === 'every_news'
    );
    return home.length > 0 ? home : active;
  }, [ads, placement]);

  const [index, setIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setIndex(0);
  }, [eligibleAds.length]);

  if (eligibleAds.length === 0) {
    if (!onOpenAdPortal) return null;
    return (
      <div className="bg-[#FAF8F5] border border-dashed border-stone-300 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-orange-100 text-orange-800 flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-900">
              स्थानीय विज्ञापन स्थान उपलब्ध
            </p>
            <p className="text-xs text-zinc-500">
              अपनी दुकान, कोचिंग, या व्यवसाय का फ़ोटो / वीडियो विज्ञापन हर खबर में दिखाएं।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAdPortal}
          className="px-4 py-2 text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          विज्ञापन अपलोड करें
        </button>
      </div>
    );
  }

  const ad = eligibleAds[index % eligibleAds.length];
  const safeTargetUrl = sanitizeSafeUrl(ad.targetUrl, VALIDATION_LIMITS.adUrlMax);
  const safePhotoUrl = sanitizeSafeUrl(ad.mediaUrl, VALIDATION_LIMITS.adUrlMax, {
    allowRelative: true,
  });
  const adVideo = ad.mediaType === 'video' ? resolveAdVideo(ad.mediaUrl) : null;
  const cleanDigits = ad.contactPhone.replace(/[^\d+]/g, '');
  const waDigits = ad.contactPhone.replace(/\D/g, '');
  const shareUrl = buildAdShareUrl(ad.id);
  const shareText = `${ad.businessName} (${ad.city}) — ${ad.headline}${
    contextStoryTitle ? `\n${contextStoryTitle}` : ''
  }\n${shareUrl}`;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(ad.id);
      window.setTimeout(() => setCopiedId((p) => (p === ad.id ? null : p)), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <aside
      aria-label="स्थानीय विज्ञापन"
      className="bg-white border border-stone-300 rounded-xl overflow-hidden"
    >
      {/* Clear Sponsored Label Header */}
      <div className="px-4 py-2 bg-stone-100 border-b border-stone-200 flex items-center justify-between gap-2 text-[11px] text-zinc-600">
        <span className="inline-flex items-center gap-1.5 font-semibold text-orange-800">
          <Megaphone className="w-3.5 h-3.5" />
          स्थानीय विज्ञापन · Sponsored
        </span>
        <div className="flex items-center gap-2">
          {eligibleAds.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="पिछला विज्ञापन"
                onClick={() =>
                  setIndex((p) => (p - 1 + eligibleAds.length) % eligibleAds.length)
                }
                className="p-0.5 rounded hover:bg-stone-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums">
                {(index % eligibleAds.length) + 1}/{eligibleAds.length}
              </span>
              <button
                type="button"
                aria-label="अगला विज्ञापन"
                onClick={() => setIndex((p) => (p + 1) % eligibleAds.length)}
                className="p-0.5 rounded hover:bg-stone-200 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {onOpenAdPortal && (
            <button
              type="button"
              onClick={onOpenAdPortal}
              className="text-zinc-700 hover:text-orange-700 font-medium cursor-pointer whitespace-nowrap"
            >
              अपना विज्ञापन दें
            </button>
          )}
        </div>
      </div>

      {/* Creative + Copy + CTA */}
      <div
        className={`grid grid-cols-1 ${
          ad.mediaUrl ? 'md:grid-cols-12' : ''
        } items-stretch`}
      >
        {ad.mediaUrl && (
          <div className="md:col-span-5 bg-zinc-900 flex items-center justify-center min-h-[190px]">
            {ad.mediaType === 'video' && adVideo ? (
              adVideo.type === 'iframe' ? (
                <div className="w-full aspect-video">
                  <iframe
                    src={adVideo.src}
                    title={ad.headline}
                    className="w-full h-full"
                    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
              ) : adVideo.type === 'video' ? (
                <video
                  src={adVideo.src}
                  controls
                  controlsList="nodownload"
                  preload="metadata"
                  className="w-full max-h-[260px] object-contain bg-black"
                />
              ) : (
                <a
                  href={adVideo.src}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  onClick={() => onAdClick?.(ad)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-700 rounded-lg hover:bg-orange-800"
                >
                  विज्ञापन वीडियो देखें
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )
            ) : safePhotoUrl ? (
              <img
                src={safePhotoUrl}
                alt={ad.headline}
                className="w-full h-full max-h-[260px] object-cover"
              />
            ) : null}
          </div>
        )}

        <div
          className={`${
            ad.mediaUrl ? 'md:col-span-7' : ''
          } p-5 flex flex-col justify-between gap-4`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span className="font-semibold text-zinc-900">{ad.businessName}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {ad.city}
              </span>
            </div>
            <h3 className="font-serif text-lg sm:text-xl font-semibold text-zinc-900 leading-snug">
              {ad.headline}
            </h3>
            {ad.description && (
              <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed line-clamp-3">
                {ad.description}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-stone-100">
            <div className="flex flex-wrap items-center gap-2">
              {cleanDigits && (
                <a
                  href={`tel:${cleanDigits}`}
                  onClick={() => onAdClick?.(ad)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg"
                >
                  <Phone className="w-3.5 h-3.5" />
                  कॉल करें
                </a>
              )}
              {waDigits && (
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                    `नमस्ते ${ad.businessName}, मैंने आपका विज्ञापन "${ad.headline}" इंडियाज़ यूथ वॉइस न्यूज़ पर देखा।`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onAdClick?.(ad)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg"
                >
                  WhatsApp संपर्क
                </a>
              )}
              {safeTargetUrl && (
                <a
                  href={safeTargetUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  onClick={() => onAdClick?.(ad)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-orange-700 hover:bg-orange-800 text-white rounded-lg"
                >
                  और जानें
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* Direct Ad Share Bar */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-zinc-500 mr-1">
                <Share2 className="w-3 h-3" />
                शेयर:
              </span>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 bg-stone-50 border border-stone-200 hover:bg-emerald-50 hover:border-emerald-300 rounded text-zinc-700"
              >
                WhatsApp
              </a>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 bg-stone-50 border border-stone-200 hover:bg-blue-50 hover:border-blue-300 rounded text-zinc-700"
              >
                Facebook
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                  `${ad.businessName} — ${ad.headline}`
                )}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 bg-stone-50 border border-stone-200 hover:bg-zinc-200 rounded text-zinc-700"
              >
                X
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(
                  shareUrl
                )}&text=${encodeURIComponent(ad.headline)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 bg-stone-50 border border-stone-200 hover:bg-sky-50 hover:border-sky-300 rounded text-zinc-700"
              >
                Telegram
              </a>
              <button
                type="button"
                onClick={() => void handleCopyShare()}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-stone-50 border border-stone-200 hover:bg-stone-100 rounded text-zinc-700 cursor-pointer"
              >
                {copiedId === ad.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-700" />
                    कॉपी हुआ
                  </>
                ) : (
                  <>
                    <Link2 className="w-3 h-3" />
                    लिंक
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
