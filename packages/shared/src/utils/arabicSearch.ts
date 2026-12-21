export function normalizeArabicText(text: string): string {
  if (!text) return '';
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ـ/g, '')
    .replace(/\s+/g, ' ');
}

export function levenshteinDistance(a: string, b: string): number {
  const matrix = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

export function matchesArabicSearch(itemText: string, query: string): boolean {
  if (!query.trim()) return true;
  const normText = normalizeArabicText(itemText);
  const normQuery = normalizeArabicText(query);

  if (normText.includes(normQuery)) return true;

  const queryTokens = normQuery.split(' ').filter((w) => w.length > 0);
  const textWords = normText.split(' ').filter((w) => w.length > 0);

  return queryTokens.every((qToken) => {
    if (normText.includes(qToken)) return true;
    if (qToken.length >= 3) {
      return textWords.some((tWord) => {
        if (Math.abs(tWord.length - qToken.length) > 2) return false;
        const dist = levenshteinDistance(tWord, qToken);
        const maxAllowed = qToken.length >= 5 ? 2 : 1;
        return dist <= maxAllowed;
      });
    }
    return false;
  });
}
