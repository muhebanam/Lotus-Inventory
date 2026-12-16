const EN_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function enBelow100(n: number): string {
  if (n < 20) return EN_ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${EN_TENS[t]} ${EN_ONES[o]}` : EN_TENS[t];
}

function enBelow1000(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h && rest) return `${EN_ONES[h]} Hundred ${enBelow100(rest)}`;
  if (h) return `${EN_ONES[h]} Hundred`;
  return enBelow100(rest);
}

/**
 * Converts a non-negative integer taka amount into South Asian lakh/crore words.
 * Supports English ('en') and Bangla ('bn').
 */
export function amountInWords(amount: number, lang: 'en' | 'bn'): string {
  const n = Math.round(Math.abs(Number(amount) || 0));
  if (n === 0) {
    return lang === 'bn' ? 'শূন্য টাকা মাত্র' : 'Taka Zero Only';
  }

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (lang === 'en') {
    const parts: string[] = [];
    if (crore) parts.push(`${enBelow1000(crore)} Crore`);
    if (lakh) parts.push(`${enBelow100(lakh)} Lakh`);
    if (thousand) parts.push(`${enBelow100(thousand)} Thousand`);
    if (rest) parts.push(enBelow1000(rest));
    return `Taka ${parts.join(' ')} Only`;
  }

  // Clean, readable Bangla words using standard Bangladeshi grouping
  const BN_DIGITS: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
  };
  const toBnNum = (v: number) => String(v).replace(/\d/g, (d) => BN_DIGITS[d] ?? d);

  const bnParts: string[] = [];
  if (crore) bnParts.push(`${toBnNum(crore)} কোটি`);
  if (lakh) bnParts.push(`${toBnNum(lakh)} লক্ষ`);
  if (thousand) bnParts.push(`${toBnNum(thousand)} হাজার`);
  const hundred = Math.floor(rest / 100);
  const rem = rest % 100;
  if (hundred) bnParts.push(`${toBnNum(hundred)} শত`);
  if (rem) bnParts.push(toBnNum(rem));
  return `${bnParts.join(' ')} টাকা মাত্র`;
}
