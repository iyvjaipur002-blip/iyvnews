import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Megaphone,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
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
import { AdMediaType, AdPlacement, AdStatus, Advertisement } from '../types/portal';
import { LocalAdBanner } from './LocalAdBanner';
import { MediaUploadField } from './MediaUploadField';

interface AdvertisementPortalViewProps {
  user: User | null;
  activeAds: Advertisement[];
  manageAds: Advertisement[];
  highlightedAdId?: string | null;
  onSignIn: () => Promise<void>;
  onAdClick: (ad: Advertisement) => void;
}

const PLACEMENT_LABELS: Record<AdPlacement, string> = {
  every_news: 'हर समाचार के अंदर दिखाएं (Every News)',
  homepage_banner: 'केवल होमपेज बैनर पर दिखाएं',
  sidebar: 'विज्ञापन सूची व साइडबार में दिखाएं',
};

const STATUS_LABELS: Record<AdStatus, { label: string; style: string }> = {
  pending: { label: 'समीक्षाधीन', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  active: { label: 'लाइव प्रकाशित', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  paused: { label: 'रोका गया', style: 'bg-stone-100 text-zinc-700 border-stone-300' },
  rejected: { label: 'अस्वीकृत', style: 'bg-red-50 text-red-800 border-red-200' },
};

export const AdvertisementPortalView: React.FC<AdvertisementPortalViewProps> = ({
  user,
  activeAds,
  manageAds,
  highlightedAdId = null,
  onSignIn,
  onAdClick,
}) => {
  const isRootAdmin =
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const [businessName, setBusinessName] = useState('');
  const [city, setCity] = useState('जयपुर, राजस्थान');
  const [mediaType, setMediaType] = useState<AdMediaType>('photo');
  const [mediaUrl, setMediaUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [description, setDescription] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [placement, setPlacement] = useState<AdPlacement>('every_news');
  const [publishNowAdmin, setPublishNowAdmin] = useState(true);

  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | AdStatus>('all');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const highlightedAd = useMemo(() => {
    if (!highlightedAdId) return null;
    return (
      activeAds.find((a) => a.id === highlightedAdId) ||
      manageAds.find((a) => a.id === highlightedAdId) ||
      null
    );
  }, [highlightedAdId, activeAds, manageAds]);

  const displayedManageAds = useMemo(() => {
    const base = isRootAdmin ? manageAds : manageAds.filter((a) => a.ownerId === user?.uid);
    if (statusFilter === 'all') return base;
    return base.filter((a) => a.status === statusFilter);
  }, [isRootAdmin, manageAds, user?.uid, statusFilter]);

  const previewAd: Advertisement = useMemo(
    () => ({
      id: 'preview',
      ownerId: user?.uid || 'preview',
      businessName: businessName.trim() || 'आपकी दुकान / व्यवसाय का नाम',
      city: city.trim() || 'जयपुर, राजस्थान',
      mediaType,
      mediaUrl: mediaUrl.trim(),
      headline: headline.trim() || 'आपका आकर्षक स्थानीय विज्ञापन शीर्षक यहाँ दिखेगा',
      description:
        description.trim() ||
        'हर समाचार और होमपेज पर अपने ऑफ़र, पता और संपर्क जानकारी साझा करें।',
      targetUrl: targetUrl.trim(),
      contactPhone: contactPhone.trim(),
      placement,
      status: 'active',
      viewCount: 0,
      clickCount: 0,
    }),
    [businessName, city, mediaType, mediaUrl, headline, description, targetUrl, contactPhone, placement, user?.uid]
  );

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || submitting) return;
    if (uploadingMedia) {
      setNotice({ type: 'error', text: 'कृपया फ़ोटो/वीडियो अपलोड पूरा होने दें, फिर सबमिट करें।' });
      return;
    }

    const cleanBusiness = sanitizeText(businessName, VALIDATION_LIMITS.adBusinessNameMax);
    const cleanCity = sanitizeText(city, VALIDATION_LIMITS.cityMax);
    const cleanHeadline = sanitizeText(headline, VALIDATION_LIMITS.adHeadlineMax);
    const cleanDesc = sanitizeText(description, VALIDATION_LIMITS.adDescriptionMax);
    const cleanPhone = sanitizeText(contactPhone, VALIDATION_LIMITS.adPhoneMax);
    const cleanMedia = sanitizeSafeUrl(mediaUrl, VALIDATION_LIMITS.adUrlMax, {
      allowRelative: true,
    });
    const cleanTarget = sanitizeSafeUrl(targetUrl, VALIDATION_LIMITS.adUrlMax);

    if (!cleanBusiness || !cleanCity || !cleanHeadline) {
      setNotice({ type: 'error', text: 'कृपया व्यवसाय का नाम, शहर और विज्ञापन शीर्षक भरें।' });
      return;
    }
    if (mediaUrl.trim() && !cleanMedia) {
      setNotice({
        type: 'error',
        text: 'अमान्य मीडिया लिंक: कृपया फ़ोटो/वीडियो अपलोड करें या मान्य https:// लिंक डालें।',
      });
      return;
    }
    if (targetUrl.trim() && !cleanTarget) {
      setNotice({ type: 'error', text: 'वेबसाइट लिंक मान्य https:// से शुरू होना चाहिए।' });
      return;
    }

    const adId = generateSafeId('ad');
    const nextStatus: AdStatus = isRootAdmin && publishNowAdmin ? 'active' : 'pending';

    setSubmitting(true);
    setNotice(null);
    try {
      await setDoc(doc(db, 'advertisements', adId), {
        id: adId,
        ownerId: user.uid,
        businessName: cleanBusiness,
        city: cleanCity,
        mediaType,
        mediaUrl: cleanMedia,
        headline: cleanHeadline,
        description: cleanDesc,
        targetUrl: cleanTarget,
        contactPhone: cleanPhone,
        placement,
        status: nextStatus,
        viewCount: 0,
        clickCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setBusinessName('');
      setHeadline('');
      setDescription('');
      setMediaUrl('');
      setContactPhone('');
      setTargetUrl('');
      setNotice({
        type: 'success',
        text:
          nextStatus === 'active'
            ? 'विज्ञापन लाइव प्रकाशित हो गया है और अब हर समाचार में दिखाई देगा।'
            : 'आपका विज्ञापन अनुरोध भेज दिया गया है। एडमिन समीक्षा के बाद यह हर समाचार में दिखेगा।',
      });
    } catch (error) {
      setNotice({ type: 'error', text: 'विज्ञापन सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।' });
      handleFirestoreError(error, OperationType.CREATE, `advertisements/${adId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateAdStatus = async (ad: Advertisement, nextStatus: AdStatus) => {
    if (!isRootAdmin || busyId) return;
    setBusyId(ad.id);
    try {
      await updateDoc(doc(db, 'advertisements', ad.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice({
        type: 'success',
        text: `विज्ञापन स्थिति अपडेट हुई: ${STATUS_LABELS[nextStatus].label}`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `advertisements/${ad.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAd = async (ad: Advertisement) => {
    if (busyId) return;
    if (!isRootAdmin && !(ad.ownerId === user?.uid && ad.status === 'pending')) return;
    setBusyId(ad.id);
    try {
      await deleteDoc(doc(db, 'advertisements', ad.id));
      setNotice({ type: 'success', text: 'विज्ञापन हटाया गया।' });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `advertisements/${ad.id}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Header */}
      <header className="border-b border-stone-200 pb-6 space-y-2 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-orange-700">
          <Megaphone className="w-4 h-4" />
          स्थानीय विज्ञापन पोर्टल · Local Ads Network
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-zinc-900 tracking-tight">
          अपना स्थानीय फ़ोटो व वीडियो विज्ञापन हर खबर में चलाएं
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
          दुकान, कोचिंग, इवेंट, या स्थानीय ब्रांड का फ़ोटो/वीडियो विज्ञापन (5 GB तक) अपलोड करें।
          सत्यापन के बाद यह पोर्टल की हर खबर, होमपेज बैनर और सोशल शेयर कार्ड के साथ दिखेगा।
        </p>
      </header>

      {highlightedAd && (
        <section className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500">साझा किया गया विज्ञापन</p>
          <LocalAdBanner
            ads={[highlightedAd]}
            placement="every_news"
            onAdClick={onAdClick}
          />
        </section>
      )}

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {notice.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload Form + Live Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
            <h2 className="font-serif text-xl font-semibold text-zinc-900 inline-flex items-center gap-2">
              <Plus className="w-5 h-5 text-orange-700" />
              नया विज्ञापन अपलोड करें
            </h2>
            <span className="text-[11px] font-medium text-zinc-500">
              {isRootAdmin ? 'एडमिन डायरेक्ट प्रकाशन' : 'एडमिन स्वीकृति के बाद लाइव'}
            </span>
          </div>

          {!user ? (
            <div className="py-8 text-center space-y-4">
              <p className="text-sm text-zinc-600">
                विज्ञापन अपलोड करने और उसकी स्थिति देखने के लिए सत्यापित Google खाते से लॉगिन करें।
              </p>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                Google से लॉगिन करें
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitAd} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    व्यवसाय / संस्थान का नाम *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.adBusinessNameMax}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="जैसे: श्रीराम डिजिटल स्टूडियो"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    शहर / क्षेत्र *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.cityMax}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="जैसे: जयपुर, राजस्थान"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  विज्ञापन शीर्षक (Headline) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.adHeadlineMax}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="जैसे: त्योहार विशेष — सभी सेवाओं पर 20% छूट!"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  संक्षिप्त विवरण / ऑफ़र जानकारी
                </label>
                <textarea
                  rows={3}
                  maxLength={VALIDATION_LIMITS.adDescriptionMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="पता, समय, ऑफ़र की वैधता या विशेष सुविधा लिखें..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    विज्ञापन प्रारूप
                  </label>
                  <select
                    value={mediaType}
                    onChange={(e) => setMediaType(e.target.value as AdMediaType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  >
                    <option value="photo">फ़ोटो विज्ञापन (Image Banner)</option>
                    <option value="video">वीडियो विज्ञापन (Video Ad)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    दिखाने का स्थान (Placement)
                  </label>
                  <select
                    value={placement}
                    onChange={(e) => setPlacement(e.target.value as AdPlacement)}
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
                  >
                    <option value="every_news">{PLACEMENT_LABELS.every_news}</option>
                    <option value="homepage_banner">{PLACEMENT_LABELS.homepage_banner}</option>
                    <option value="sidebar">{PLACEMENT_LABELS.sidebar}</option>
                  </select>
                </div>
              </div>

              {/* 5 GB Resumable Photo or Video Upload */}
              <MediaUploadField
                kind={mediaType}
                namespace="ad_media"
                label={mediaType === 'photo' ? 'विज्ञापन फ़ोटो अपलोड' : 'विज्ञापन वीडियो अपलोड'}
                value={mediaUrl}
                onChange={(url) => setMediaUrl(url)}
                userId={user.uid}
                disabled={submitting}
                onUploadingChange={setUploadingMedia}
              />

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  या सीधा फ़ोटो/वीडियो लिंक (https://...)
                </label>
                <input
                  type="url"
                  maxLength={VALIDATION_LIMITS.adUrlMax}
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://... (YouTube, MP4, या इमेज URL)"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    कॉल / WhatsApp नंबर (सार्वजनिक)
                  </label>
                  <input
                    type="tel"
                    maxLength={VALIDATION_LIMITS.adPhoneMax}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                    वेबसाइट / Instagram / Google Map लिंक
                  </label>
                  <input
                    type="url"
                    maxLength={VALIDATION_LIMITS.adUrlMax}
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30"
                  />
                </div>
              </div>

              {isRootAdmin && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={publishNowAdmin}
                    onChange={(e) => setPublishNowAdmin(e.target.checked)}
                    className="rounded border-stone-300"
                  />
                  <span>तुरंत सभी समाचारों में लाइव प्रकाशित करें (केवल एडमिन)</span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting || uploadingMedia}
                className="w-full sm:w-auto px-6 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {uploadingMedia
                  ? 'मीडिया अपलोड जारी...'
                  : submitting
                  ? 'सहेजा जा रहा है...'
                  : isRootAdmin && publishNowAdmin
                  ? 'विज्ञापन लाइव प्रकाशित करें'
                  : 'समीक्षा के लिए विज्ञापन भेजें'}
              </button>
            </form>
          )}
        </div>

        {/* Live Preview */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-zinc-900">
            लाइव पूर्वावलोकन (हर समाचार में ऐसा दिखेगा)
          </h2>
          <LocalAdBanner ads={[previewAd]} placement="every_news" />
          <p className="text-xs text-zinc-500">
            प्रकाशन अधिकार केवल एडमिन (`iyvjaipur002@gmail.com`) के पास सुरक्षित है। सक्रिय विज्ञापन
            सीधे हर समाचार लेख, वीडियो रिपोर्ट और होमपेज बैनर पर दिखाई देंगे और पाठक उन्हें
            WhatsApp, Facebook, X और Telegram पर शेयर कर सकेंगे।
          </p>
        </div>
      </section>

      {/* Admin / Owner Management Queue */}
      {user && displayedManageAds.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-stone-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-2xl font-semibold text-zinc-900">
              {isRootAdmin ? 'सभी विज्ञापन प्रबंधन (एडमिन)' : 'मेरे भेजे गए विज्ञापन'}
            </h2>
            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
              {(['all', 'pending', 'active', 'paused'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    statusFilter === st ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  {st === 'all' ? 'सभी' : STATUS_LABELS[st].label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {displayedManageAds.map((ad) => {
              const badge = STATUS_LABELS[ad.status];
              return (
                <div
                  key={ad.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`px-2 py-0.5 rounded border font-semibold ${badge.style}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-zinc-900">{ad.businessName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-500">{ad.city}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-500">
                        {ad.mediaType === 'video' ? 'वीडियो' : 'फ़ोटो'} ·{' '}
                        {PLACEMENT_LABELS[ad.placement]}
                      </span>
                    </div>
                    <h3 className="font-serif text-lg font-semibold text-zinc-900 truncate">
                      {ad.headline}
                    </h3>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      क्लिक: {ad.clickCount || 0} {ad.contactPhone ? `· संपर्क: ${ad.contactPhone}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isRootAdmin && ad.status !== 'active' && (
                      <button
                        type="button"
                        disabled={busyId === ad.id}
                        onClick={() => void handleUpdateAdStatus(ad, 'active')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        प्रकाशित करें
                      </button>
                    )}
                    {isRootAdmin && ad.status === 'active' && (
                      <button
                        type="button"
                        disabled={busyId === ad.id}
                        onClick={() => void handleUpdateAdStatus(ad, 'paused')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 border border-stone-300 text-zinc-800 rounded-lg cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        रोकें
                      </button>
                    )}
                    {isRootAdmin && ad.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === ad.id}
                        onClick={() => void handleUpdateAdStatus(ad, 'rejected')}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer"
                      >
                        अस्वीकार करें
                      </button>
                    )}
                    {(isRootAdmin || (ad.ownerId === user?.uid && ad.status === 'pending')) && (
                      <button
                        type="button"
                        disabled={busyId === ad.id}
                        onClick={() => void handleDeleteAd(ad)}
                        className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="विज्ञापन हटाएं"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Public Ads Showcase */}
      <section className="space-y-4 pt-4 border-t border-stone-200">
        <h2 className="font-serif text-2xl font-semibold text-zinc-900">
          सक्रिय स्थानीय विज्ञापन ({activeAds.length})
        </h2>
        {activeAds.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-zinc-500">
            अभी कोई सक्रिय विज्ञापन प्रकाशित नहीं है। ऊपर दिए गए फ़ॉर्म से पहला विज्ञापन जोड़ें।
          </div>
        ) : (
          <div className="space-y-5">
            {activeAds.map((ad) => (
              <LocalAdBanner
                key={ad.id}
                ads={[ad]}
                placement="every_news"
                onAdClick={onAdClick}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
