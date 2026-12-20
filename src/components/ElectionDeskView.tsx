import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Film, Play, Radio, Vote } from 'lucide-react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  CATEGORY_LABELS,
  ELECTION_STATUS_LABELS,
  MEDIA_LABELS,
  UI_TEXT,
} from '../i18n/translations';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ElectionPoll,
  ElectionRace,
  Language,
  Story,
} from '../types/portal';
import { EditorialImage } from './EditorialImage';
import { SocialShareBar } from './SocialShareBar';

interface ElectionDeskViewProps {
  language: Language;
  races: ElectionRace[];
  polls: ElectionPoll[];
  stories: Story[];
  votedPollMap: Record<string, number>;
  user: User | null;
  onSelectStory: (story: Story) => void;
  onSignIn: () => Promise<void>;
  onLanguageChange?: (lang: Language) => void;
}

export const ElectionDeskView: React.FC<ElectionDeskViewProps> = ({
  language,
  races,
  polls,
  stories,
  votedPollMap,
  user,
  onSelectStory,
  onSignIn,
}) => {
  const t = UI_TEXT[language];
  const [selectedRaceId, setSelectedRaceId] = useState<string>('');
  const [votingBusyId, setVotingBusyId] = useState<string | null>(null);
  const [pollNotice, setPollNotice] = useState<string | null>(null);

  const activeRace = useMemo(() => {
    if (races.length === 0) return null;
    return races.find((r) => r.id === selectedRaceId) || races[0];
  }, [races, selectedRaceId]);

  const activePoll = useMemo(() => {
    if (polls.length === 0) return null;
    return polls.find((p) => p.isActive) || polls[0];
  }, [polls]);

  const electionStories = useMemo(() => {
    const tagged = stories.filter((s) => s.category === 'election');
    if (tagged.length > 0) return tagged;
    return stories.filter((s) => s.category === 'civic').slice(0, 4);
  }, [stories]);

  const handleVotePoll = async (poll: ElectionPoll, optionIndex: number) => {
    if (!user || !user.emailVerified) {
      await onSignIn();
      return;
    }
    if (poll.isStarterFallback) {
      setPollNotice(
        language === 'hi'
          ? 'लाइव मतदान सक्षम करने के लिए एडमिन को चुनाव डेस्क डेटाबेस से सिंक करना होगा।'
          : 'An Admin must initialize live Election Polls in Firestore before reader votes are recorded.'
      );
      return;
    }
    if (votedPollMap[poll.id] !== undefined) return;

    setVotingBusyId(poll.id);
    setPollNotice(null);
    const voteId = `${poll.id}_${user.uid}`;
    const nextOptionVotes = [...poll.optionVotes];
    nextOptionVotes[optionIndex] = (nextOptionVotes[optionIndex] || 0) + 1;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'election_votes', voteId), {
        pollId: poll.id,
        userId: user.uid,
        optionIndex,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'election_polls', poll.id), {
        optionVotes: nextOptionVotes,
        totalVotes: (poll.totalVotes || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `election_votes/${voteId}`);
    } finally {
      setVotingBusyId(null);
    }
  };

  const majorityMark = activeRace ? Math.floor(activeRace.totalSeats / 2) + 1 : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Election Desk Masthead */}
      <section className="border-y border-stone-200 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
              <Radio className="w-3.5 h-3.5" />
              {language === 'hi' ? 'लाइव चुनाव डेस्क' : 'Live Election Desk'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {language === 'hi'
                ? 'सीटें, मतदान प्रतिशत, युवा मतदाता पल्स और ग्राउंड रिपोर्ट्स'
                : 'Seat Tallies, Turnout Analytics, Youth Voter Pulse & Field Dispatches'}
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-zinc-900 text-balance">
            {language === 'hi'
              ? 'भारत चुनाव एवं युवा मतदाता केंद्र'
              : "India's Youth Election & Results Center"}
          </h1>
        </div>

        <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-200/70 text-zinc-800 whitespace-nowrap shrink-0 self-start md:self-auto">
          हिन्दी संस्करण
        </span>
      </section>

      {/* Race Selector Tabs */}
      {races.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {races.map((race) => {
            const isSelected = activeRace?.id === race.id;
            return (
              <button
                key={race.id}
                type="button"
                onClick={() => setSelectedRaceId(race.id)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-900 border-zinc-900 text-white'
                    : 'bg-white border-stone-200 text-zinc-700 hover:border-stone-400'
                }`}
              >
                {language === 'hi' ? race.titleHi : race.titleEn}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Race Dashboard */}
      {activeRace && (
        <section className="space-y-6">
          {/* Race Header & Live Bulletin */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 md:p-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-stone-200 pb-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <span
                    className={`font-semibold ${
                      activeRace.status === 'live_counting' || activeRace.status === 'voting_open'
                        ? 'text-red-700'
                        : activeRace.status === 'results_declared'
                        ? 'text-emerald-700'
                        : 'text-blue-900'
                    }`}
                  >
                    {ELECTION_STATUS_LABELS[activeRace.status][language]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{language === 'hi' ? activeRace.regionHi : activeRace.regionEn}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {language === 'hi' ? `बहुमत: ${majorityMark}` : `Majority: ${majorityMark}`}
                  </span>
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-zinc-900 text-balance">
                  {language === 'hi' ? activeRace.titleHi : activeRace.titleEn}
                </h2>
                <p className="text-sm text-zinc-600 max-w-3xl leading-relaxed">
                  {language === 'hi' ? activeRace.highlightHi : activeRace.highlightEn}
                </p>
              </div>

              <div className="shrink-0">
                <SocialShareBar
                  title={language === 'hi' ? activeRace.titleHi : activeRace.titleEn}
                  summary={language === 'hi' ? activeRace.highlightHi : activeRace.highlightEn}
                  language={language}
                  variant="compact"
                />
              </div>
            </div>

            {/* 4-Column Tabular KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg">
                <p className="text-xs text-zinc-500">
                  {language === 'hi' ? 'कुल सीटें / वार्ड' : 'Total Seats'}
                </p>
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-zinc-900 tabular-nums mt-1">
                  {activeRace.totalSeats}
                </p>
              </div>
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg">
                <p className="text-xs text-zinc-500">
                  {language === 'hi' ? 'घोषित परिणाम' : 'Declared Results'}
                </p>
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-orange-700 tabular-nums mt-1">
                  {activeRace.declaredSeats} / {activeRace.totalSeats}
                </p>
              </div>
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg">
                <p className="text-xs text-zinc-500">
                  {language === 'hi' ? 'कुल मतदान प्रतिशत' : 'Voter Turnout'}
                </p>
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-zinc-900 tabular-nums mt-1">
                  {activeRace.turnoutPercent.toFixed(1)}%
                </p>
              </div>
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-lg">
                <p className="text-xs text-zinc-500">
                  {language === 'hi' ? 'युवा मतदाता भागीदारी' : 'Youth Voter Share'}
                </p>
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-blue-900 tabular-nums mt-1">
                  {activeRace.youthVoterPercent.toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Stacked Seat Share Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-600">
                <span className="font-medium text-zinc-800">
                  {language === 'hi'
                    ? 'सीट वितरण (जीते + आगे)'
                    : 'Seat Tally Progress (Won + Leading)'}
                </span>
                <span className="font-mono tabular-nums">
                  {language === 'hi'
                    ? `बहुमत का आंकड़ा: ${majorityMark} सीटें`
                    : `Majority Mark: ${majorityMark} seats`}
                </span>
              </div>
              <div className="h-4 w-full bg-stone-100 rounded-md overflow-hidden flex border border-stone-200">
                {activeRace.contenders.map((c) => {
                  const totalForParty = c.seatsWon + c.seatsLeading;
                  const pct =
                    activeRace.totalSeats > 0
                      ? (totalForParty / activeRace.totalSeats) * 100
                      : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={c.partyCode + c.nameEn}
                      title={`${language === 'hi' ? c.nameHi : c.nameEn}: ${totalForParty}`}
                      style={{ width: `${pct}%`, backgroundColor: c.colorHex || '#C2410C' }}
                      className="h-full transition-all duration-300"
                    />
                  );
                })}
              </div>
            </div>

            {/* Contender Breakdown Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs text-zinc-500">
                    <th className="py-2.5 pr-4 font-medium">
                      {language === 'hi' ? 'गठबंधन / पैनल' : 'Party / Alliance'}
                    </th>
                    <th className="py-2.5 px-3 font-medium">
                      {language === 'hi' ? 'संकेत' : 'Code'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {language === 'hi' ? 'जीते' : 'Won'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {language === 'hi' ? 'आगे' : 'Leading'}
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      {language === 'hi' ? 'कुल' : 'Total'}
                    </th>
                    <th className="py-2.5 pl-3 font-medium text-right">
                      {language === 'hi' ? 'वोट शेयर' : 'Vote Share'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {activeRace.contenders.map((c) => {
                    const combined = c.seatsWon + c.seatsLeading;
                    return (
                      <tr key={c.partyCode + c.nameEn} className="hover:bg-stone-50">
                        <td className="py-3 pr-4 font-medium text-zinc-900">
                          <span className="inline-flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-4 rounded-xs shrink-0"
                              style={{ backgroundColor: c.colorHex || '#C2410C' }}
                            />
                            <span>{language === 'hi' ? c.nameHi : c.nameEn}</span>
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-zinc-500">
                          {c.partyCode}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-zinc-900 tabular-nums">
                          {c.seatsWon}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-600 tabular-nums">
                          {c.seatsLeading}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-orange-700 tabular-nums">
                          {combined}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-zinc-700 tabular-nums">
                          {c.voteSharePercent.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Youth Voter Priority Pulse Poll + Photo Feature */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-video w-full overflow-hidden bg-zinc-900">
            <EditorialImage
              src="/src/assets/images/election_youth_voters_1797597152933.jpg"
              alt={
                language === 'hi'
                  ? 'मतदान केंद्र के बाहर युवा मतदाता'
                  : 'Young first-time voters outside polling booth'
              }
              mediaType="article"
              title={language === 'hi' ? 'युवा मतदाता आवाज़' : 'Youth Voter Desk'}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-orange-700">
                {language === 'hi' ? 'मतदाता सत्यापन अभियान' : 'Youth Ballot Desk'}
              </p>
              <h3 className="font-serif text-xl font-semibold text-zinc-900">
                {language === 'hi'
                  ? 'पहली बार के मतदाताओं की ज़मीनी प्राथमिकताएं'
                  : 'What First-Time Voters Are Tracking This Season'}
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                {language === 'hi'
                  ? 'देश भर के कैंपस और नगर वार्डों से युवा संवाददाता मतदान प्रक्रिया, घोषणापत्र और स्थानीय मुद्दों की रिपोर्टिंग कर रहे हैं।'
                  : 'Student correspondents across India verify polling booth readiness, youth turnout trends, and constituency manifesto promises in real time.'}
              </p>
            </div>
            <p className="text-xs text-zinc-500 pt-3 border-t border-stone-100">
              {language === 'hi'
                ? 'डेटा सीधे संपादकीय डेस्क से लाइव सिंक होता है'
                : 'Synced in real time with the Editorial Election Desk'}
            </p>
          </div>
        </div>

        {/* Interactive Voter Poll */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-6 md:p-8 flex flex-col justify-between gap-5">
          {activePoll ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900">
                    <Vote className="w-3.5 h-3.5" />
                    {language === 'hi' ? 'युवा मतदाता जनमत' : 'Youth Voter Pulse Poll'}
                  </span>
                  <span className="font-mono tabular-nums">
                    {activePoll.totalVotes.toLocaleString()}{' '}
                    {language === 'hi' ? 'वोट' : 'votes'}
                  </span>
                </div>
                <h2 className="font-serif text-2xl font-semibold text-zinc-900 text-balance">
                  {language === 'hi' ? activePoll.questionHi : activePoll.questionEn}
                </h2>
              </div>

              {pollNotice && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  {pollNotice}
                </div>
              )}

              <div className="space-y-3">
                {activePoll.optionsEn.map((optEn, idx) => {
                  const optLabel = language === 'hi' ? activePoll.optionsHi[idx] || optEn : optEn;
                  const count = activePoll.optionVotes[idx] || 0;
                  const pct =
                    activePoll.totalVotes > 0
                      ? Math.round((count / activePoll.totalVotes) * 100)
                      : 0;
                  const myVotedIdx = votedPollMap[activePoll.id];
                  const isMyChoice = myVotedIdx === idx;
                  const hasVoted = myVotedIdx !== undefined;

                  return (
                    <button
                      key={optEn}
                      type="button"
                      disabled={votingBusyId === activePoll.id || hasVoted || !activePoll.isActive}
                      onClick={() => void handleVotePoll(activePoll, idx)}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                        isMyChoice
                          ? 'bg-orange-50/70 border-orange-600'
                          : 'bg-stone-50/60 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-sm mb-2">
                        <span className="font-medium text-zinc-900 flex items-center gap-2">
                          {isMyChoice && <CheckCircle2 className="w-4 h-4 text-orange-700 shrink-0" />}
                          <span>{optLabel}</span>
                        </span>
                        <span className="font-mono text-xs font-semibold text-zinc-700 tabular-nums shrink-0">
                          {pct}% ({count.toLocaleString()})
                        </span>
                      </div>
                      <div className="h-2 bg-stone-200/80 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isMyChoice ? 'bg-orange-700' : 'bg-zinc-800'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
                <span>
                  {!user
                    ? language === 'hi'
                      ? 'अपना एक सत्यापित वोट दर्ज करने के लिए किसी विकल्प पर क्लिक करके Google से साइन इन करें।'
                      : 'Click any option to sign in with Google and record your single verified vote.'
                    : votedPollMap[activePoll.id] !== undefined
                    ? language === 'hi'
                      ? 'आपका सत्यापित वोट लाइव आंकड़ों में जुड़ चुका है।'
                      : 'Your verified vote has been recorded in the live tally.'
                    : language === 'hi'
                    ? 'अपना वोट दर्ज करने के लिए ऊपर किसी विकल्प का चयन करें।'
                    : 'Select an option above to cast your verified vote.'}
                </span>
                {!user && (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="px-3.5 py-1.5 bg-zinc-900 text-white font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
                  >
                    {t.reporterLogin}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-zinc-500">
              {language === 'hi' ? 'कोई सक्रिय जनमत उपलब्ध नहीं है।' : 'No active election poll yet.'}
            </p>
          )}
        </div>
      </section>

      {/* Election Dispatches & Ground Reports */}
      {electionStories.length > 0 && (
        <section className="space-y-5">
          <div className="border-b border-stone-200 pb-3 flex items-center justify-between gap-4">
            <h2 className="font-serif text-2xl font-semibold text-zinc-900">
              {language === 'hi'
                ? 'चुनाव रिपोर्ट, विश्लेषण और वीडियो डिस्पैच'
                : 'Election Ground Reports & Video Dispatches'}
            </h2>
            <span className="text-xs text-zinc-500 font-mono tabular-nums">
              {electionStories.length} {language === 'hi' ? 'रिपोर्ट' : 'dispatches'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {electionStories.map((story) => {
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
                  <div className="aspect-video w-full relative overflow-hidden bg-zinc-900">
                    <EditorialImage
                      src={story.coverImageUrl}
                      alt={title}
                      mediaType={story.mediaType}
                      title={title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    {story.mediaType === 'video' && (
                      <div className="absolute bottom-3 left-3 inline-flex items-center gap-2 text-xs font-medium text-white bg-black/65 px-3 py-1 rounded-lg">
                        <Play className="w-3.5 h-3.5 fill-orange-500 text-orange-500" />
                        {story.readOrDuration}
                      </div>
                    )}
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-zinc-500 mb-2">
                        <span className="font-medium text-orange-700">
                          {CATEGORY_LABELS[story.category][language]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{story.authorCity}</span>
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
                      <h3 className="font-serif text-xl font-semibold text-zinc-900 group-hover:text-orange-700 transition-colors mb-2 text-balance">
                        {title}
                      </h3>
                      <p className="text-sm text-zinc-600 line-clamp-2">{summary}</p>
                    </div>
                    <div className="flex items-center justify-between text-xs text-zinc-500 pt-3 border-t border-stone-100">
                      <span className="font-medium text-zinc-800">{story.authorName}</span>
                      <span className="inline-flex items-center gap-1 text-orange-700 font-medium">
                        {story.mediaType === 'video' ? t.watchReport : t.readFullStory}
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
