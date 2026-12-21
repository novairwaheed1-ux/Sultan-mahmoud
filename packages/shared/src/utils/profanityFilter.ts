const NORMALIZE_REGEX = /[\u064B-\u065F\u0670\u0640\s_\-.*•·!؟?.,،'"()]/g;

function normalizeForModeration(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(NORMALIZE_REGEX, '');
}

const BLOCKED_ARABIC_ROOTS = [
  'كسامك',
  'كسمك',
  'شرموط',
  'شرموطه',
  'منيوك',
  'منيوكه',
  'متناك',
  'متناكه',
  'ابنالكلب',
  'ابنالوسخه',
  'عرس',
  'معرص',
  'خول',
  'قحبه',
  'زبي',
  'طيز',
  'يلعنابوك',
  'يلعنكسم',
  'احا',
  'نيك',
  'ينيك',
  'انيكك',
  'ياخول',
  'ياشرموط',
  'وسخ',
  'حقير',
  'تافه',
  'بهايم',
];

const BLOCKED_ENGLISH_WORDS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'motherfucker',
  'dick',
  'pussy',
  'whore',
  'slut',
  'cunt',
];

export function containsProfanity(text: string): boolean {
  if (!text || !text.trim()) return false;

  const lowerRaw = text.toLowerCase();
  for (const en of BLOCKED_ENGLISH_WORDS) {
    const wordRe = new RegExp(`\\b${en}\\b`, 'i');
    if (wordRe.test(lowerRaw)) {
      return true;
    }
  }

  const normalizedFull = normalizeForModeration(text);
  for (const bad of BLOCKED_ARABIC_ROOTS) {
    if (normalizedFull.includes(normalizeForModeration(bad))) {
      return true;
    }
  }

  return false;
}
