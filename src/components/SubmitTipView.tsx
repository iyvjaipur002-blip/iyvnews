import React, { useState } from 'react';
import { CheckCircle2, Clock, Send, Trash2 } from 'lucide-react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  SUBMISSION_STATUS_LABELS,
  SUBMISSION_TYPE_LABELS,
  UI_TEXT,
} from '../i18n/translations';
import {
  db,
  generateSafeId,
  handleFirestoreError,
  OperationType,
  sanitizeSafeUrl,
  sanitizeText,
  VALIDATION_LIMITS,
} from '../lib/firebase';
import { Language, Submission, SubmissionType } from '../types/portal';

interface SubmitTipViewProps {
  language: Language;
  user: User | null;
  displayName: string;
  mySubmissions: Submission[];
  onSignIn: () => Promise<void>;
}

const SUBMISSION_TYPES: SubmissionType[] = [
  'news_tip',
  'campus_report',
  'video_pitch',
  'opinion',
];

export const SubmitTipView: React.FC<SubmitTipViewProps> = ({
  language,
  user,
  displayName,
  mySubmissions,
  onSignIn,
}) => {
  const t = UI_TEXT[language];

  const [headline, setHeadline] = useState('');
  const [city, setCity] = useState('');
  const [submissionType, setSubmissionType] = useState<SubmissionType>('news_tip');
  const [subLang] = useState<'en' | 'hi' | 'bilingual'>('hi');
  const [details, setDetails] = useState('');
  const [mediaLink, setMediaLink] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanHeadline = sanitizeText(headline, VALIDATION_LIMITS.headlineMax);
    const cleanCity = sanitizeText(city, VALIDATION_LIMITS.cityMax);
    const cleanDetails = sanitizeText(details, VALIDATION_LIMITS.detailsMax);
    const cleanMediaLink = sanitizeSafeUrl(mediaLink, VALIDATION_LIMITS.videoUrlMax);
    const cleanName = sanitizeText(
      displayName || user.displayName || 'Youth Contributor',
      VALIDATION_LIMITS.displayNameMax
    );

    if (mediaLink.trim() && !cleanMediaLink) {
      setFeedback({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया मीडिया लिंक के लिए मान्य https:// URL दर्ज करें।'
            : 'Please enter a valid https:// URL for the media link.',
      });
      return;
    }

    if (!cleanHeadline || !cleanCity || !cleanDetails) {
      setFeedback({
        type: 'error',
        text:
          language === 'hi'
            ? 'कृपया शीर्षक, शहर और विवरण भरें।'
            : 'Please fill in headline, city, and report details.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    const submissionId = generateSafeId('sub');
    const path = `submissions/${submissionId}`;

    try {
      await setDoc(doc(db, 'submissions', submissionId), {
        id: submissionId,
        submitterId: user.uid,
        submitterName: cleanName,
        city: cleanCity,
        submissionType,
        language: subLang,
        headline: cleanHeadline,
        details: cleanDetails,
        mediaLink: cleanMediaLink,
        status: 'pending',
        reviewerNote: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setHeadline('');
      setCity('');
      setDetails('');
      setMediaLink('');
      setFeedback({
        type: 'success',
        text:
          language === 'hi'
            ? 'आपका सबमिशन संपादकीय मॉडरेशन कतार में भेज दिया गया है।'
            : 'Your submission has been sent to the editorial moderation queue.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (submissionId: string) => {
    try {
      await deleteDoc(doc(db, 'submissions', submissionId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `submissions/${submissionId}`);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <header className="border-b border-stone-200 pb-6">
        <h1 className="font-serif text-3xl font-semibold text-zinc-900 mb-2">
          {t.submitPageTitle}
        </h1>
        <p className="text-base text-zinc-600 max-w-2xl">{t.submitPageDesc}</p>
      </header>

      {!user ? (
        <section className="bg-white border border-stone-200 rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-serif text-xl font-semibold text-zinc-900">
              {t.reporterLogin}
            </h2>
            <p className="text-sm text-zinc-600">{t.submitSignInPrompt}</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="px-5 py-2.5 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.reporterLogin}
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Submission Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 md:p-8 space-y-5"
          >
            {feedback && (
              <div
                className={`p-3.5 rounded-lg text-sm border flex items-center gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                {t.headlineLabel}
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.headlineMax}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.cityLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.cityMax}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Jaipur, RJ"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.submissionTypeLabel}
                </label>
                <select
                  value={submissionType}
                  onChange={(e) => setSubmissionType(e.target.value as SubmissionType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
                >
                  {SUBMISSION_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {SUBMISSION_TYPE_LABELS[st][language]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                  {t.submissionLangLabel}
                </label>
                <div className="w-full px-3 py-2 text-sm bg-stone-100 border border-stone-200 rounded-lg text-zinc-700">
                  हिन्दी (केवल हिन्दी)
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                {t.detailsLabel}
              </label>
              <textarea
                rows={5}
                required
                maxLength={VALIDATION_LIMITS.detailsMax}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5">
                {t.mediaLinkLabel}
              </label>
              <input
                type="url"
                maxLength={VALIDATION_LIMITS.videoUrlMax}
                value={mediaLink}
                onChange={(e) => setMediaLink(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? language === 'hi'
                  ? 'भेजा जा रहा है...'
                  : 'Submitting...'
                : t.submitForModeration}
            </button>
          </form>

          {/* My Submissions Tracker */}
          <aside className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-900 border-b border-stone-200 pb-3">
              {t.mySubmissionsTitle}
            </h2>

            {mySubmissions.length === 0 ? (
              <p className="text-sm text-zinc-500 py-4">{t.noSubmissionsYet}</p>
            ) : (
              <div className="divide-y divide-stone-200">
                {mySubmissions.map((sub) => (
                  <div key={sub.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-500">
                        {SUBMISSION_TYPE_LABELS[sub.submissionType][language]} · {sub.city}
                      </span>
                      <span
                        className={`font-medium inline-flex items-center gap-1 ${
                          sub.status === 'approved'
                            ? 'text-emerald-700'
                            : sub.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {SUBMISSION_STATUS_LABELS[sub.status][language]}
                      </span>
                    </div>

                    <p className="font-medium text-sm text-zinc-900">{sub.headline}</p>
                    <p className="text-xs text-zinc-600 line-clamp-2">{sub.details}</p>

                    {sub.reviewerNote && (
                      <p className="text-xs bg-stone-100 border border-stone-200 rounded-md p-2 text-zinc-700">
                        {sub.reviewerNote}
                      </p>
                    )}

                    {sub.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleWithdraw(sub.id)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {language === 'hi' ? 'वापस लें' : 'Withdraw'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
