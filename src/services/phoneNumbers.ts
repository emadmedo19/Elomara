// One place that decides what a resident's mobile number is before the app
// hands it to WhatsApp. wa.me only accepts a full international number, so a
// number stored the way it is written locally (01280720114) is refused by
// WhatsApp itself. Everything here is pure so it can be tested without a build.

export type PhoneNormalization =
  | { ok: true; e164: string }
  | { ok: false; reason: 'missing' | 'invalid'; shown: string };

const EGYPTIAN_MOBILE = /^\+201[0125]\d{8}$/;

/**
 * Accepts the forms a manager actually types and returns the +20 form WhatsApp
 * needs, or a refusal so the caller can show the number back instead of
 * opening a broken chat.
 *
 * 01280720114      -> +201280720114
 * 1280720114       -> +201280720114
 * +201280720114    -> +201280720114 (left alone)
 * 00201280720114   -> +201280720114
 */
export function normalizeEgyptianMobile(raw: string | null | undefined): PhoneNormalization {
  const shown = String(raw ?? '').trim();
  if (!shown) return { ok: false, reason: 'missing', shown };

  // Spaces, dashes, dots and brackets are formatting, never digits.
  const compact = shown.replace(/[\s\-.()[\]{}]/g, '');
  const digitsOnly = compact.replace(/\D/g, '');
  if (!digitsOnly) return { ok: false, reason: 'invalid', shown };

  let candidate: string;
  if (compact.startsWith('+')) {
    candidate = '+' + digitsOnly;
  } else {
    let digits = digitsOnly;
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.startsWith('20')) candidate = '+' + digits;
    else if (digits.startsWith('0')) candidate = '+20' + digits.slice(1);
    else candidate = '+20' + digits;
  }

  if (!EGYPTIAN_MOBILE.test(candidate)) return { ok: false, reason: 'invalid', shown };
  return { ok: true, e164: candidate };
}

/** The digits wa.me expects: no plus, no leading zeros. */
export function whatsappRecipient(normalized: PhoneNormalization): string | null {
  return normalized.ok ? normalized.e164.replace('+', '') : null;
}
