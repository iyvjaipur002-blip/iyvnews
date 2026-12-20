import React, { useState } from 'react';
import { Check, Copy, Link2, Share2 } from 'lucide-react';
import { Language } from '../types/portal';

interface SocialShareBarProps {
  title: string;
  summary?: string;
  storyId?: string;
  language: Language;
  variant?: 'full' | 'compact';
}

export function buildShareUrl(storyId?: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  if (storyId) {
    url.searchParams.set('story', storyId);
  } else {
    url.searchParams.delete('story');
  }
  return url.toString();
}

export const SocialShareBar: React.FC<SocialShareBarProps> = ({
  title,
  summary = '',
  storyId,
  language,
  variant = 'full',
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const shareUrl = buildShareUrl(storyId);
  const shareText = summary ? `${title} — ${summary}` : title;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${title} | India's Youth Voice`);
  const encodedWhatsapp = encodeURIComponent(`${title}\n\n${shareUrl}`);

  const platforms = [
    {
      name: 'WhatsApp',
      href: `https://wa.me/?text=${encodedWhatsapp}`,
      accent: 'hover:border-emerald-400 hover:text-emerald-800 hover:bg-emerald-50',
    },
    {
      name: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
      accent: 'hover:border-zinc-500 hover:text-zinc-950 hover:bg-zinc-100',
    },
    {
      name: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      accent: 'hover:border-blue-400 hover:text-blue-900 hover:bg-blue-50',
    },
    {
      name: 'LinkedIn',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
      accent: 'hover:border-sky-400 hover:text-sky-900 hover:bg-sky-50',
    },
    {
      name: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
      accent: 'hover:border-cyan-400 hover:text-cyan-900 hover:bg-cyan-50',
    },
  ];

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopySocialCaption = async () => {
    const caption = `${title}\n\n${shareText}\n\nRead / Watch on India's Youth Voice: ${shareUrl}\n#IndiasYouthVoice #YouthJournalism`;
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: shareText,
          url: shareUrl,
        });
      } catch {
        // User cancelled native share
      }
    }
  };

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  if (variant === 'compact') {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {platforms.map((p) => (
          <a
            key={p.name}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md transition-colors whitespace-nowrap shrink-0 ${p.accent}`}
          >
            {p.name}
          </a>
        ))}
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-stone-200 rounded-md hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedLink ? <Check className="w-3 h-3 text-emerald-700" /> : <Link2 className="w-3 h-3" />}
          {copiedLink
            ? language === 'hi'
              ? 'कॉपी हुआ'
              : 'Copied'
            : language === 'hi'
            ? 'लिंक'
            : 'Copy Link'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-zinc-700">
          {language === 'hi'
            ? 'सभी सोशल मीडिया पर साझा करें'
            : 'Share on Social Media'}
        </p>
        {canNativeShare && (
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {language === 'hi' ? 'डिवाइस से शेयर करें' : 'Quick Share'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {platforms.map((p) => (
          <a
            key={p.name}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-stone-300 rounded-lg transition-colors whitespace-nowrap shrink-0 ${p.accent}`}
          >
            {p.name}
          </a>
        ))}

        <button
          type="button"
          onClick={() => void handleCopySocialCaption()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedCaption ? (
            <Check className="w-3.5 h-3.5 text-emerald-700" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          {copiedCaption
            ? language === 'hi'
              ? 'Instagram कैप्शन कॉपी हुआ'
              : 'Caption Copied'
            : language === 'hi'
            ? 'Instagram / YouTube कैप्शन'
            : 'Instagram / Post Caption'}
        </button>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedLink ? (
            <Check className="w-3.5 h-3.5 text-emerald-700" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          {copiedLink
            ? language === 'hi'
              ? 'लिंक कॉपी हुआ'
              : 'Link Copied'
            : language === 'hi'
            ? 'लिंक कॉपी करें'
            : 'Copy Link'}
        </button>
      </div>
    </div>
  );
};
