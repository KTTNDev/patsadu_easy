const THAI_TO_ARABIC: Record<string, string> = {
  '๐': '0',
  '๑': '1',
  '๒': '2',
  '๓': '3',
  '๔': '4',
  '๕': '5',
  '๖': '6',
  '๗': '7',
  '๘': '8',
  '๙': '9',
};

/**
 * Guarantees Western Arabic digits (0-9) on interactive UI screens.
 * Printed A4 official forms use `toThaiDigits` separately.
 */
export function toArabicDigits(value: string | number): string {
  return String(value).replace(/[๐-๙]/g, ch => THAI_TO_ARABIC[ch] ?? ch);
}
