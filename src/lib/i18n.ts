/** chrome.i18n wrapper. Placeholders are written {1}, {2}, ... in messages.json. */
export function t(key: string, ...args: (string | number)[]): string {
  const msg = chrome.i18n.getMessage(key) || key;
  return msg.replace(/\{(\d)\}/g, (_, n: string) => String(args[Number(n) - 1] ?? ''));
}

/** Like t(), but uses `${key}_one` when count is 1 and that message exists. */
export function tn(key: string, count: number, ...rest: (string | number)[]): string {
  if (count === 1 && chrome.i18n.getMessage(`${key}_one`)) return t(`${key}_one`, count, ...rest);
  return t(key, count, ...rest);
}
