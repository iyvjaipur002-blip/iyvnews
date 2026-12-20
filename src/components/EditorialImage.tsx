import React, { useState } from 'react';
import { Film, Newspaper } from 'lucide-react';
import { sanitizeSafeUrl, VALIDATION_LIMITS } from '../lib/firebase';
import { StoryMediaType } from '../types/portal';

interface EditorialImageProps {
  src: string;
  alt: string;
  mediaType: StoryMediaType;
  className?: string;
  title?: string;
}

export const EditorialImage: React.FC<EditorialImageProps> = ({
  src,
  alt,
  mediaType,
  className = 'w-full h-full object-cover',
  title,
}) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeSafeUrl(src, VALIDATION_LIMITS.coverImageUrlMax, { allowRelative: true });

  if (!safeSrc || failed) {
    return (
      <div
        className="w-full h-full bg-gradient-to-br from-stone-100 via-stone-200/70 to-orange-50 flex flex-col items-center justify-center p-6 text-center border border-stone-200/80"
        role="img"
        aria-label={alt}
      >
        <div className="w-11 h-11 rounded-full bg-white border border-stone-200 flex items-center justify-center text-zinc-700 mb-3">
          {mediaType === 'video' ? <Film className="w-5 h-5" /> : <Newspaper className="w-5 h-5" />}
        </div>
        {title && (
          <p className="font-serif text-sm font-medium text-zinc-700 line-clamp-2 max-w-xs">
            {title}
          </p>
        )}
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
