/** Genuine Google reviews cleared for display, with their original attribution. */
export type Review = {
  name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  text: string;
  source: 'Google' | 'Google Maps';
  reviewUrl?: string;
  authorUrl?: string;
  visitDate?: string;
};

export const reviews: Review[] = [];

// Use the review request link copied from LD CONNECT's Google Business Profile.
export function googleReviewLink(value?: string): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    const profile = url.hostname === 'g.page' && /^\/r\/[\w-]+\/review\/?$/.test(url.pathname);
    const place = url.hostname === 'search.google.com' && url.pathname === '/local/writereview' &&
      /^[\w-]+$/.test(url.searchParams.get('placeid') ?? '');
    return profile || place ? url.href : null;
  } catch {
    return null;
  }
}

export const googleReviewUrl = googleReviewLink(process.env.GOOGLE_REVIEW_URL);
