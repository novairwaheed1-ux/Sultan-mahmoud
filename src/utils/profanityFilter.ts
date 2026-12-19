const BLOCKED_WORDS = [
  'احا',
  'أحا',
  'كس',
  'كسم',
  'عرص',
  'متناك',
  'منيك',
  'شرموط',
  'شرموطة',
  'خول',
  'قحبة',
  'زبي',
  'طيز',
  'وسخ',
  'ابن الكلب',
  'يا كلب',
  'حيوان',
  'زبالة',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'dick',
  'pussy',
];

function normalizeArabicForFilter(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function containsProfanity(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeArabicForFilter(text);
  const tokens = normalized.split(' ');

  return BLOCKED_WORDS.some((rawWord) => {
    const word = normalizeArabicForFilter(rawWord);
    if (word.includes(' ')) {
      return normalized.includes(word);
    }
    return tokens.includes(word);
  });
}
