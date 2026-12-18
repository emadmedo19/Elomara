import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import express, { Request, Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();
process.env.DISABLE_HMR = process.env.DISABLE_HMR || 'true';

// Normalize VITE_SUPABASE_URL if misconfigured with JWT token in environment
if (process.env.VITE_SUPABASE_URL && !process.env.VITE_SUPABASE_URL.startsWith('http')) {
  try {
    const parts = process.env.VITE_SUPABASE_URL.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
      if (payload.ref) {
        if (!process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY.startsWith('sb_secret_')) {
          process.env.VITE_SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_URL;
        }
        process.env.VITE_SUPABASE_URL = `https://${payload.ref}.supabase.co`;
      }
    }
  } catch {}
  if (!process.env.VITE_SUPABASE_URL.startsWith('http')) {
    process.env.VITE_SUPABASE_URL = 'https://yvoylicirtdarroqcxoq.supabase.co';
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '20mb' }));

// Only these origins may call the API from another origin. The Capacitor
// Android WebView always reports https://localhost. Same-origin browser calls
// need no CORS header at all, so an unlisted origin is simply left without one.
const allowedOrigins = new Set(
  ['https://localhost', ...(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin.replace(/\/+$/, ''))) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(origin && !allowedOrigins.has(origin.replace(/\/+$/, '')) ? 403 : 200);
  }
  next();
});

// Per-user AI quota. The process-local map is a first line of defence; the
// provider quota remains the hard cap.
const aiQuota = new Map<string, { count: number; expires: number }>();
function takeQuota(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  for (const [id, entry] of aiQuota) if (entry.expires <= now) aiQuota.delete(id);
  const entry = aiQuota.get(key);
  if (entry) {
    if (entry.count >= limit) return false;
    entry.count += 1;
    return true;
  }
  if (aiQuota.size >= 10000) return false;
  aiQuota.set(key, { count: 1, expires: now + windowMs });
  return true;
}

// Every /api/gemini/* route spends the owner's Gemini quota, so it requires a
// signed-in member of an approved building. The same checks run in
// neon/functions/handlers/gemini-chat.ts.
const requireAiMember = async (req: Request, res: Response, next: () => void) => {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error('AI routes are disabled: VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY are not configured.');
    return res.status(503).json({ error: 'AI service is not configured on the server.' });
  }
  try {
    const client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await client.auth.getUser(token);
    if (authError || !user) {
      return res.status(401).json({ error: 'Invalid session.' });
    }
    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('approved,disabled_at,building_id,role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) {
      return res.status(503).json({ error: 'Unable to verify account.' });
    }
    const profileRow = profile as { approved?: boolean; disabled_at?: string | null; building_id?: string | null; role?: string } | null;
    if (!profileRow?.approved || profileRow.disabled_at || !profileRow.building_id
      || !['building_admin', 'owner', 'tenant'].includes(String(profileRow.role))) {
      return res.status(403).json({ error: 'An active approved building account is required.' });
    }
    if (!takeQuota(`user:${user.id}`, 20, 60_000) || !takeQuota('daily', 1000, 86_400_000)) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({ error: 'AI usage limit reached.' });
    }
    next();
  } catch (error) {
    console.error('AI authorization failed:', error);
    return res.status(503).json({ error: 'Unable to verify account.' });
  }
};

app.use('/api/gemini', requireAiMember);

// Initialize Gemini SDK with telemetry header
const getAIClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

// API: Multi-turn Chat Endpoint
app.post('/api/gemini/chat', async (req: Request, res: Response) => {
  try {
    const { messages, model, systemInstruction } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    const ai = getAIClient();

    // Map allowed model names
    let selectedModel = 'gemini-3.1-flash-lite';
    if (model === 'gemini-4-argon' || model === 'gemini-3.1-flash-lite' || model === 'gemini-3.8-flash') {
      selectedModel = model;
    }

    // Prepare contents array for multi-turn chat
    const contents = messages.map((m: { role: string; text: string }) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));

    const systemPrompt = systemInstruction || 'أنت «مساعد بُنيان الذكي»، مساعد متخصص في إدارة العمارات السكنية، حسابات الخزينة والمصروفات، اتحادات الشاغلين في مصر، وحل مشكلات الصيانة والمرافق بأسلوب مهني وموجز وموثوق.';

    let responseText = '';
    try {
      const response = await ai.models.generateContent({
        model: selectedModel,
        contents,
        config: {
          systemInstruction: systemPrompt,
        },
      });
      responseText = response.text || '';
    } catch (primaryError: any) {
      console.warn(`Primary model ${selectedModel} failed (${primaryError.message}), retrying with fallback model...`);
      const fallbackModel = selectedModel === 'gemini-3.1-flash-lite' ? 'gemini-3.8-flash' : 'gemini-3.1-flash-lite';
      const fallbackResponse = await ai.models.generateContent({
        model: fallbackModel,
        contents,
        config: {
          systemInstruction: systemPrompt,
        },
      });
      responseText = fallbackResponse.text || '';
    }

    return res.json({ text: responseText });
  } catch (error: any) {
    console.error('Error in /api/gemini/chat:', error);
    return res.status(500).json({
      error: error.message || 'Failed to generate response from Gemini API',
    });
  }
});

// API: Generate Image Endpoint (for HOA notice boards, maintenance posters, etc.)
app.post('/api/gemini/generate-image', async (req: Request, res: Response) => {
  try {
    const { prompt, aspectRatio, model } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }

    const ai = getAIClient();

    // Use requested model or fallback
    const selectedModel = model === 'gemini-nano-banana-2.1' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

    const validAspectRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
    const selectedRatio = validAspectRatios.includes(aspectRatio) ? aspectRatio : '1:1';

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: selectedRatio,
          ...(selectedModel === 'gemini-nano-banana-2.1' ? { imageSize: '1K' } : {}),
        },
      },
    });

    let imageUrl = '';
    let textOutput = '';

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        const base64Data = part.inlineData.data;
        const mimeType = part.inlineData.mimeType || 'image/png';
        imageUrl = `data:${mimeType};base64,${base64Data}`;
      } else if (part.text) {
        textOutput += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(500).json({
        error: 'No image was generated by the model.',
        details: textOutput,
      });
    }

    return res.json({ imageUrl, text: textOutput });
  } catch (error: any) {
    console.error('Error in /api/gemini/generate-image:', error);
    return res.status(500).json({
      error: error.message || 'Failed to generate image',
    });
  }
});

// API: Edit Image Endpoint
app.post('/api/gemini/edit-image', async (req: Request, res: Response) => {
  try {
    const { prompt, base64Image, mimeType } = req.body;

    if (!prompt || !base64Image) {
      return res.status(400).json({ error: 'Both prompt and base64Image are required.' });
    }

    const ai = getAIClient();

    // Clean base64 string if it contains data URI prefix
    const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9]+;base64,/, '');

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: mimeType || 'image/png',
            },
          },
          { text: prompt },
        ],
      },
    });

    let imageUrl = '';
    let textOutput = '';

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData) {
        const data = part.inlineData.data;
        const outMime = part.inlineData.mimeType || 'image/png';
        imageUrl = `data:${outMime};base64,${data}`;
      } else if (part.text) {
        textOutput += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(500).json({
        error: 'No edited image was returned by the model.',
        details: textOutput,
      });
    }

    return res.json({ imageUrl, text: textOutput });
  } catch (error: any) {
    console.error('Error in /api/gemini/edit-image:', error);
    return res.status(500).json({
      error: error.message || 'Failed to edit image',
    });
  }
});

// API: OCR / Receipt Analysis
app.post('/api/gemini/analyze-receipt', async (req: Request, res: Response) => {
  try {
    const { base64Image, mimeType } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: 'base64Image is required.' });
    }

    const ai = getAIClient();
    const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9]+;base64,/, '');

    let rawText = '';
    const ocrContents = {
      parts: [
        {
          inlineData: {
            data: cleanBase64,
            mimeType: mimeType || 'image/jpeg',
          },
        },
        {
          text: `حلل صورة إيصال أو فاتورة الصيانة هذه الخاصة بالعمارة. استخرج البيانات التالية بصيغة JSON حصراً:
{
  "vendor": "اسم المورد أو المحل أو الفني",
  "amount": رقم المبلغ بالجنيه المصري (رقم فقط),
  "category": "كهرباء" أو "مياه ومضخات" أو "مصاعد" أو "نظافة" أو "أمن وبوابين" أو "صيانة عامة",
  "date": "YYYY-MM-DD",
  "notes": "وصف مقتضب للبند المالي"
}`,
        },
      ],
    };

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: ocrContents,
        config: {
          responseMimeType: 'application/json',
        },
      });
      rawText = response.text || '{}';
    } catch (primaryErr: any) {
      console.warn(`OCR primary model failed (${primaryErr.message}), falling back to gemini-3.1-flash-lite...`);
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: ocrContents,
        config: {
          responseMimeType: 'application/json',
        },
      });
      rawText = fallbackResponse.text || '{}';
    }

    const parsed = JSON.parse(rawText || '{}');
    return res.json(parsed);
  } catch (error: any) {
    console.error('Error in /api/gemini/analyze-receipt:', error);
    return res.status(500).json({
      error: error.message || 'Failed to analyze receipt',
    });
  }
});

// Serve Bunyan standalone zip archive
app.get('/bunyan-source-code.zip', (_req: Request, res: Response) => {
  const filePath = path.join(__dirname, 'public', 'bunyan-source-code.zip');
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="bunyan-source-code.zip"');
    return res.sendFile(filePath);
  }
  return res.status(404).send('ZIP file not found');
});

// Serve frontend in dev via Vite middlewares, or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      // Don't intercept API routes
      if (req.originalUrl.startsWith('/api')) {
        return next();
      }
      try {
        let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e: any) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bonyan Server running at http://localhost:${PORT}`);
  });
}

startServer();
