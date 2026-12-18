import { ChatMessage, GeminiModel } from '../types';
import { supabase } from '../lib/supabase';

export interface GeminiChatOptions {
  messages: ChatMessage[];
  model?: GeminiModel;
  systemInstruction?: string;
}

export interface GeminiReceiptOcrResult {
  vendor: string;
  amount: number;
  category: 'مصاعد' | 'كهرباء' | 'مياه ومضخات' | 'نظافة' | 'أمن وبوابين' | 'صيانة عامة' | 'أخرى';
  date: string;
  notes: string;
}

// Map models to valid model aliases
const FREE_GEMINI_MODEL: GeminiModel = 'gemini-3.1-flash-lite';

/**
 * Determine the backend base URL.
 * In the browser the API is same-origin, so '' is correct. The Android WebView
 * loads from https://localhost and needs an explicit deployment address, which
 * comes from VITE_AI_BACKEND_URL at build time. There is deliberately no
 * hard-coded fallback: an unset value must fail visibly instead of quietly
 * spending the quota of a forgotten deployment.
 */
function getBackendBaseUrl(): string {
  const configured = (import.meta.env.VITE_AI_BACKEND_URL || '').trim();
  return configured.replace(/\/+$/, '');
}

/** Build an absolute Gemini API URL that works in browser and Capacitor Android. */
export function getGeminiApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${getBackendBaseUrl()}${normalizedPath}`;
}

/**
 * Send chat messages directly and securely to the backend Gemini service.
 * The server securely holds the GEMINI_API_KEY without exposing it to the client.
 */
export async function sendGeminiChatMessage(options: GeminiChatOptions): Promise<string> {
  const { messages, systemInstruction } = options;
  const { data, error } = await supabase.functions.invoke('gemini-chat', {
    body: {
      messages: messages.map((message) => ({ role: message.role, text: message.text })),
      systemInstruction,
    },
  });

  if (error) {
    let detail = error.message || 'تعذر الاتصال بخدمة المساعد.';
    // Supabase wraps non-2xx Edge Function responses; read the actual JSON
    // body so the user sees whether the API key, model, quota, or auth failed.
    try {
      const context = (error as any).context;
      if (context && typeof context.json === 'function') {
        const payload = await context.json();
        if (typeof payload?.error === 'string' && payload.error.trim()) {
          detail = payload.error;
        } else if (typeof payload?.message === 'string' && payload.message.trim()) {
          detail = payload.message;
        }
      }
    } catch {
      // Keep the original Supabase error if the response body is unavailable.
    }
    throw new Error(detail);
  }
  if (!data?.text || typeof data.text !== 'string') {
    throw new Error(data?.error || 'لم تصل إجابة من Gemini. حاول مرة أخرى.');
  }
  return data.text;
}

/**
 * Scan receipt via Gemini OCR through the secure backend
 */
export async function analyzeReceiptWithGemini(
  base64Image: string,
  mimeType: string = 'image/jpeg'
): Promise<GeminiReceiptOcrResult> {
  const cleanBase64 = base64Image.replace(/^data:image\/[a-zA-Z0-9]+;base64,/, '');
  const endpoint = `${getBackendBaseUrl()}/api/gemini/analyze-receipt`;

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('سجّل الدخول تاني لقراءة الفاتورة.');
  }

  const body = JSON.stringify({ base64Image: cleanBase64, mimeType });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body,
    });

    if (res.ok) {
      const data = await res.json();
      return {
        vendor: data.vendor || 'مورد محلي',
        amount: Number(data.amount) || 0,
        category: data.category || 'صيانة عامة',
        date: data.date || new Date().toISOString().split('T')[0],
        notes: data.notes || 'فاتورة صيانة',
      };
    }

    throw new Error('تعذر قراءة الفاتورة عبر الخادم');
  } catch {
    throw new Error('تعذر استخراج بيانات الفاتورة حالياً. يرجى إدخال البيانات يدوياً.');
  }
}
