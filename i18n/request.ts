import { getRequestConfig } from 'next-intl/server';
import { cookies } from 'next/headers';
import { defaultLocale, isValidLocale, LOCALE_COOKIE } from '@/lib/i18n/config';
import { loadMessages } from '@/lib/i18n/loader';
import { getViewerTimeZone } from '@/lib/datetime/server';

export default getRequestConfig(async ({ requestLocale }) => {
  const cookieStore = await cookies();
  const raw = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isValidLocale(raw) ? raw : defaultLocale;

  const messages = await loadMessages(locale);

  // Fuseau du navigateur du lecteur (cookie `tz`) ; UTC tant qu'inconnu.
  const timeZone = (await getViewerTimeZone()) ?? 'UTC';

  return { locale, messages, timeZone };
});
