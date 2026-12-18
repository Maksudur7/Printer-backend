import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

const BANGLA_TO_ENGLISH_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

/**
 * Converts Bengali digits (০-৯) to standard English ASCII digits (0-9).
 */
export function convertBanglaDigitsToEnglish(input: string): string {
  return input.replace(/[০-৯]/g, (digit) => BANGLA_TO_ENGLISH_DIGITS[digit] || digit);
}

/**
 * Normalizes any Bangladeshi phone number input into standard 11-digit '01XXXXXXXXX' format.
 * Supports:
 * - Bengali digits: ০১৭১২৩৪৫৬৭৮
 * - International: +8801712345678, 8801712345678
 * - Formatted: 01712-345678, 01712 345678, (017) 12345678
 */
export function normalizeBdPhoneNumber(rawPhone: string): string {
  if (!rawPhone || typeof rawPhone !== 'string') {
    throw new BadRequestException('মোবাইল নম্বর প্রদান করা আবশ্যক');
  }

  // 1. Convert Bangla digits to English
  const englishDigits = convertBanglaDigitsToEnglish(rawPhone.trim());

  // 2. Strip non-digits (+, -, space, brackets)
  let digits = englishDigits.replace(/\D/g, '');

  // 3. Remove country codes
  if (digits.startsWith('00880')) {
    digits = digits.slice(4); // '008801...' -> '01...'
  } else if (digits.startsWith('880')) {
    digits = digits.slice(2); // '8801...' -> '01...'
  } else if (digits.startsWith('88')) {
    digits = digits.slice(2);
  }

  // 4. Handle missing leading zero (e.g. 1712345678 -> 01712345678)
  if (digits.length === 10 && digits.startsWith('1')) {
    digits = '0' + digits;
  }

  // 5. Validate standard 11 digits with BD telecom prefixes (013, 014, 015, 016, 017, 018, 019)
  const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
  if (!BD_PHONE_REGEX.test(digits)) {
    throw new BadRequestException('ভুল মোবাইল নম্বর। সঠিক ১১ ডিজিটের নম্বর দিন।');
  }

  return digits;
}

/**
 * Masks the middle digits of a phone number for user privacy on public kiosk screens.
 * Example: 01712345678 -> "017****5678"
 */
export function maskPhoneNumber(phone: string): string {
  if (phone.length !== 11) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(7)}`;
}

/**
 * Hashes customer 4-digit PIN using bcrypt
 */
export async function hashCustomerPin(rawPin: string): Promise<string> {
  rawPin = normalizePin(rawPin);
  if (!/^\d{4}$/.test(rawPin)) {
    throw new BadRequestException('পিন অবশ্যই ৪ সংখ্যার হতে হবে');
  }
  return bcrypt.hash(rawPin, 10);
}

/**
 * Verifies customer 4-digit PIN
 */
export async function verifyCustomerPin(rawPin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(normalizePin(rawPin), hash);
}

/** Non-throwing normalize: normalized 01XXXXXXXXX or null. */
export function tryNormalizeBdPhoneNumber(raw: unknown): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  try {
    return normalizeBdPhoneNumber(String(raw));
  } catch {
    return null;
  }
}

export function isBdPhone(raw: unknown): boolean {
  return tryNormalizeBdPhoneNumber(raw) !== null;
}

/**
 * class-transformer @Transform helper for DTO phone fields: accepts
 * +880 / 880 / spaces / dashes / Bengali digits and stores the
 * canonical 01XXXXXXXXX. Empty stays undefined (optional fields);
 * an unparseable value is passed through untouched so the DTO's
 * @Matches(BD_PHONE_PATTERN) rejects it with a clear 400 instead of
 * silently dropping the customer's number.
 */
export const BD_PHONE_PATTERN = /^01[3-9]\d{8}$/;
export function transformBdPhone({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || String(value).trim() === '') {
    return undefined;
  }
  return tryNormalizeBdPhoneNumber(value) ?? String(value).trim();
}

/** PINs typed with Bengali digits (১২৩৪) mean the same PIN as 1234. */
export function normalizePin(raw: unknown): string {
  return convertBanglaDigitsToEnglish(String(raw ?? '')).replace(/\D/g, '');
}
export function transformPin({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || String(value).trim() === '') {
    return undefined;
  }
  return normalizePin(value);
}
