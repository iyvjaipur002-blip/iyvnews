import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  ImagePlus,
  Upload,
  X,
} from 'lucide-react';
import {
  getDownloadURL,
  ref,
  uploadBytesResumable,
  UploadTask,
} from 'firebase/storage';
import {
  formatFileSize,
  MAX_NEWS_MEDIA_BYTES,
  storage,
  VALIDATION_LIMITS,
} from '../lib/firebase';

interface MediaUploadFieldProps {
  kind: 'photo' | 'video';
  value: string;
  onChange: (url: string) => void;
  userId: string;
  namespace?: 'news_media' | 'ad_media';
  label?: string;
  disabled?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  onUploaded?: (meta: { fileName: string; size: number; url: string }) => void;
}

function buildSafeFileName(rawName: string, kind: 'photo' | 'video'): string {
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? rawName.slice(dotIdx + 1).toLowerCase() : '';
  const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8);
  const fallbackExt = kind === 'photo' ? 'jpg' : 'mp4';
  const baseName = (dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `${baseName || kind}.${safeExt || fallbackExt}`;
}

function getStorageErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (code === 'storage/canceled') {
    return 'अपलोड रद्द कर दिया गया।';
  }
  if (code === 'storage/unauthorized') {
    return 'फ़ायरबेस स्टोरेज में अपलोड की अनुमति नहीं है। कृपया Firebase Console में storage.rules लागू करें और सत्यापित अकाउंट से लॉगिन करें।';
  }
  if (code === 'storage/bucket-not-found') {
    return 'Firebase Storage सक्रिय नहीं मिला। कृपया Firebase Console (skilful-almanac-71w5c) में Storage चालू करें (5 GB फ़ाइलों के लिए Blaze प्लान आवश्यक है)।';
  }
  if (code === 'storage/quota-exceeded') {
    return 'स्टोरेज कोटा सीमा समाप्त हो गई है। 5 GB फ़ाइल अपलोड करने के लिए Firebase Console में Blaze प्लान सक्षम करें।';
  }
  if (code === 'storage/retry-limit-exceeded') {
    return 'नेटवर्क कनेक्शन के कारण अपलोड पूरा नहीं हो सका। कृपया पुनः प्रयास करें।';
  }
  return 'अपलोड विफल रहा। कृपया जांचें कि Firebase Storage चालू है (5 GB फ़ाइलों के लिए Blaze प्लान व storage.rules ज़रूरी हैं) या नीचे सीधा https:// लिंक पेस्ट करें।';
}

export const MediaUploadField: React.FC<MediaUploadFieldProps> = ({
  kind,
  value,
  onChange,
  userId,
  namespace = 'news_media',
  label,
  disabled = false,
  onUploadingChange,
  onUploaded,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const taskRef = useRef<UploadTask | null>(null);
  const onUploadingChangeRef = useRef(onUploadingChange);
  onUploadingChangeRef.current = onUploadingChange;

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [transferredBytes, setTransferredBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [activeFileName, setActiveFileName] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<{ name: string; size: number } | null>(null);

  useEffect(() => {
    return () => {
      if (taskRef.current) {
        taskRef.current.cancel();
        taskRef.current = null;
      }
      onUploadingChangeRef.current?.(false);
    };
  }, []);

  const isPhoto = kind === 'photo';
  const maxUrlLen = isPhoto
    ? VALIDATION_LIMITS.coverImageUrlMax
    : VALIDATION_LIMITS.videoUrlMax;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusError(null);
    setUploadedInfo(null);

    if (!userId) {
      setStatusError('फ़ाइल अपलोड करने के लिए कृपया पहले लॉगिन करें।');
      return;
    }

    const expectedPrefix = isPhoto ? 'image/' : 'video/';
    const validExt = isPhoto
      ? /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(file.name)
      : /\.(mp4|webm|ogg|mov|m4v|mkv|avi)$/i.test(file.name);

    if (!file.type.startsWith(expectedPrefix) && !validExt) {
      setStatusError(
        isPhoto
          ? 'कृपया केवल फ़ोटो फ़ाइल चुनें (JPG, PNG, WEBP, GIF)।'
          : 'कृपया केवल वीडियो फ़ाइल चुनें (MP4, MOV, WebM, MKV)।'
      );
      return;
    }

    if (file.size <= 0) {
      setStatusError('चयनित फ़ाइल खाली है। कृपया दूसरी फ़ाइल चुनें।');
      return;
    }

    if (file.size > MAX_NEWS_MEDIA_BYTES) {
      setStatusError(
        `फ़ाइल आकार 5 GB सीमा से अधिक है (${formatFileSize(file.size)})। कृपया 5 GB तक की फ़ाइल चुनें।`
      );
      return;
    }

    const folder = isPhoto ? 'photos' : 'videos';
    const safeName = buildSafeFileName(file.name, kind);
    const storagePath = `${namespace}/${folder}/${userId}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, storagePath);

    const contentType =
      file.type && file.type.startsWith(expectedPrefix)
        ? file.type
        : isPhoto
        ? 'image/jpeg'
        : 'video/mp4';

    const uploadTask = uploadBytesResumable(storageRef, file, { contentType });
    taskRef.current = uploadTask;
    setUploading(true);
    setProgress(0);
    setTransferredBytes(0);
    setTotalBytes(file.size);
    setActiveFileName(file.name);
    onUploadingChangeRef.current?.(true);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const pct =
          snapshot.totalBytes > 0
            ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
            : 0;
        setProgress(pct);
        setTransferredBytes(snapshot.bytesTransferred);
        setTotalBytes(snapshot.totalBytes);
      },
      (error) => {
        taskRef.current = null;
        setUploading(false);
        setProgress(0);
        onUploadingChangeRef.current?.(false);
        setStatusError(getStorageErrorMessage(error));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          if (downloadUrl.length > maxUrlLen) {
            setStatusError(
              `अपलोड किया गया लिंक ${maxUrlLen} अक्षरों की सीमा से अधिक है। कृपया छोटा फ़ाइल नाम उपयोग करें।`
            );
          } else {
            onChange(downloadUrl);
            setUploadedInfo({ name: file.name, size: file.size });
            onUploaded?.({ fileName: file.name, size: file.size, url: downloadUrl });
          }
        } catch (err) {
          setStatusError(getStorageErrorMessage(err));
        } finally {
          taskRef.current = null;
          setUploading(false);
          onUploadingChangeRef.current?.(false);
        }
      }
    );
  };

  const handleCancelUpload = () => {
    if (taskRef.current) {
      taskRef.current.cancel();
    }
  };

  return (
    <div className="bg-[#FAF8F5] border border-stone-300 rounded-lg p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isPhoto ? (
            <ImagePlus className="w-4 h-4 text-orange-700 shrink-0" />
          ) : (
            <Film className="w-4 h-4 text-blue-900 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-800 truncate">
              {label || (isPhoto ? 'समाचार फ़ोटो अपलोड' : 'समाचार वीडियो अपलोड')}
            </p>
            <p className="text-[11px] text-zinc-500">अधिकतम आकार: 5 GB प्रति फ़ाइल</p>
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={isPhoto ? 'image/*' : 'video/*'}
          onChange={handleFileChange}
          disabled={disabled || uploading}
          className="hidden"
        />

        {uploading ? (
          <button
            type="button"
            onClick={handleCancelUpload}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            रद्द करें
          </button>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-md cursor-pointer shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            {isPhoto ? 'फ़ोटो चुनें' : 'वीडियो चुनें'}
          </button>
        )}
      </div>

      {uploading && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-700">
            <span className="truncate font-medium">{activeFileName}</span>
            <span className="tabular-nums whitespace-nowrap shrink-0">
              {progress}% ({formatFileSize(transferredBytes)} / {formatFileSize(totalBytes)})
            </span>
          </div>
          <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-700 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {uploadedInfo && !uploading && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            अपलोड पूरा हुआ: {uploadedInfo.name} ({formatFileSize(uploadedInfo.size)})
          </span>
        </div>
      )}

      {statusError && (
        <div className="flex items-start gap-1.5 text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{statusError}</span>
        </div>
      )}

      {!uploading && value.trim() && isPhoto && (
        <div className="flex items-center gap-2.5 pt-1">
          <img
            src={value}
            alt="चयनित कवर फ़ोटो"
            className="w-16 h-11 object-cover rounded border border-stone-200 bg-stone-100 shrink-0"
          />
          <p className="text-[11px] text-zinc-500 truncate">{value}</p>
        </div>
      )}
    </div>
  );
};
