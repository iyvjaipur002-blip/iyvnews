import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const VALID_CATEGORIES = [
  'civic',
  'election',
  'campus',
  'tech',
  'climate',
  'culture',
  'careers',
] as const;

type StoryCategory = (typeof VALID_CATEGORIES)[number];

interface TranslationRequestBody {
  rawHindiNews?: string;
  titleHi?: string;
  summaryHi?: string;
  bodyHi?: string;
  mediaType?: 'article' | 'video';
}

interface TranslationResult {
  titleHi: string;
  summaryHi: string;
  bodyHi: string;
  titleEn: string;
  summaryEn: string;
  bodyEn: string;
  suggestedCategory: StoryCategory;
  suggestedReadTime: string;
}

const SYSTEM_INSTRUCTION = `You are a senior bilingual news editor for "India's Youth Voice News Portal" (https://www.iyvnews.com).
Your job is to take news input written ONLY in Hindi (either a single raw Hindi news block OR Hindi headline/summary/body fields) and:
1. Preserve/organize crisp, accurate Hindi newsroom fields (titleHi, summaryHi, bodyHi) in clean Devanagari script without distorting facts, quotes, names, dates, or numbers.
2. Translate and adapt them into clear, publication-grade journalistic English (titleEn, summaryEn, bodyEn) suitable for an Indian youth & civic newsroom.
3. Keep numbers, constituency names, schemes, institutions, and quotes faithful to the Hindi source.
4. Select the best matching beat category from: civic, election, campus, tech, climate, culture, careers.
5. Provide an appropriate readOrDuration string (e.g., "4 min read" for articles or "04:00" for videos).
6. Respect strict character limits:
   - titleEn <= 170 chars, titleHi <= 210 chars
   - summaryEn <= 480 chars, summaryHi <= 580 chars
   - bodyEn <= 14500 chars, bodyHi <= 14500 chars
Return ONLY valid JSON matching the schema.`;

function cleanInputString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/translate-hindi-news', async (req, res) => {
    try {
      const body = (req.body || {}) as TranslationRequestBody;
      const rawHindiNews = cleanInputString(body.rawHindiNews, 14500);
      const titleHi = cleanInputString(body.titleHi, 220);
      const summaryHi = cleanInputString(body.summaryHi, 600);
      const bodyHi = cleanInputString(body.bodyHi, 14500);
      const mediaType = body.mediaType === 'video' ? 'video' : 'article';

      if (!rawHindiNews && !titleHi && !summaryHi && !bodyHi) {
        res.status(400).json({
          error: 'Please enter Hindi news text before translating.',
        });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const prompt = rawHindiNews
        ? `Format and translate this Hindi news dispatch (${mediaType}) into clean structured Hindi fields and publication-grade English journalism fields:\n\n--- HINDI NEWS INPUT ---\n${rawHindiNews}`
        : `Translate these Hindi newsroom fields (${mediaType}) into accurate, natural journalistic English while keeping the Hindi fields clean and faithful:\n\nTitle (Hindi): ${titleHi || '(derive from body)'}\nSummary (Hindi): ${summaryHi || '(derive concise 2-sentence summary from body)'}\nBody (Hindi): ${bodyHi || summaryHi || titleHi}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              titleHi: {
                type: 'string',
                description: 'Hindi headline in Devanagari (max 210 chars).',
              },
              summaryHi: {
                type: 'string',
                description: 'Concise Hindi summary in Devanagari (max 580 chars).',
              },
              bodyHi: {
                type: 'string',
                description: 'Full Hindi article body with clear paragraphs.',
              },
              titleEn: {
                type: 'string',
                description: 'Publication-grade English headline (max 170 chars).',
              },
              summaryEn: {
                type: 'string',
                description: 'Concise English summary (max 480 chars).',
              },
              bodyEn: {
                type: 'string',
                description: 'Full English journalistic translation with matching paragraphs.',
              },
              suggestedCategory: {
                type: 'string',
                enum: [...VALID_CATEGORIES],
                description: 'Best matching news beat category.',
              },
              suggestedReadTime: {
                type: 'string',
                description: 'Estimated read time (e.g. "4 min read") or video duration (e.g. "04:00").',
              },
            },
            required: [
              'titleHi',
              'summaryHi',
              'bodyHi',
              'titleEn',
              'summaryEn',
              'bodyEn',
              'suggestedCategory',
              'suggestedReadTime',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Translation model returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as Partial<TranslationResult>;
      const resolvedCategory: StoryCategory = VALID_CATEGORIES.includes(
        parsed.suggestedCategory as StoryCategory
      )
        ? (parsed.suggestedCategory as StoryCategory)
        : 'civic';

      const result: TranslationResult = {
        titleHi: cleanInputString(titleHi || parsed.titleHi || '', 220),
        summaryHi: cleanInputString(summaryHi || parsed.summaryHi || '', 600),
        bodyHi: cleanInputString(bodyHi || parsed.bodyHi || '', 15000),
        titleEn: cleanInputString(parsed.titleEn || '', 180),
        summaryEn: cleanInputString(parsed.summaryEn || '', 500),
        bodyEn: cleanInputString(parsed.bodyEn || '', 15000),
        suggestedCategory: resolvedCategory,
        suggestedReadTime: cleanInputString(
          parsed.suggestedReadTime || (mediaType === 'video' ? '04:00' : '4 min read'),
          40
        ),
      };

      res.json(result);
    } catch (error) {
      console.error('Hindi translation API error:', error);
      const message =
        error instanceof Error ? error.message : 'Unable to translate Hindi news right now.';
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('503') || message.includes('UNAVAILABLE')
          ? 503
          : 500;
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
