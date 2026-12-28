export const hyphenated = (lang: string) => lang.replace(/_/g, '-');

export function languageTag(lang: unknown): string | undefined {
  if (typeof lang !== 'string') return undefined;
  try {
    return Intl.getCanonicalLocales(hyphenated(lang))[0];
  } catch {
    return undefined;
  }
}

export const languageOf = (tag: string) => tag.split('-')[0];
