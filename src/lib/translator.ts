import { StoryCategory, StoryMediaType } from '../types/portal';

export interface HindiTranslationPayload {
  rawHindiNews?: string;
  titleHi?: string;
  summaryHi?: string;
  bodyHi?: string;
  mediaType?: StoryMediaType;
}

export interface HindiTranslationResponse {
  titleHi: string;
  summaryHi: string;
  bodyHi: string;
  titleEn: string;
  summaryEn: string;
  bodyEn: string;
  suggestedCategory: StoryCategory;
  suggestedReadTime: string;
}

export async function translateHindiNewsToEnglish(
  payload: HindiTranslationPayload
): Promise<HindiTranslationResponse> {
  const response = await fetch('/api/translate-hindi-news', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<HindiTranslationResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `Translation failed (${response.status})`);
  }

  return {
    titleHi: data.titleHi || '',
    summaryHi: data.summaryHi || '',
    bodyHi: data.bodyHi || '',
    titleEn: data.titleEn || '',
    summaryEn: data.summaryEn || '',
    bodyEn: data.bodyEn || '',
    suggestedCategory: data.suggestedCategory || 'civic',
    suggestedReadTime: data.suggestedReadTime || '4 min read',
  };
}
