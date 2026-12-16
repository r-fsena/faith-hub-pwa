/** Events use calendar dates in Studio; midnight serialization must not shift the selected day. */
export function eventCalendarDate(value?: string | null, options: Pick<Intl.DateTimeFormatOptions, 'dateStyle' | 'day' | 'month' | 'year' | 'weekday'> = { dateStyle: 'long' }): string {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(value);
  if (!match) return 'Data a confirmar';
  const [year, month, day] = match.slice(1).map(Number), date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return 'Data a confirmar';
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(date);
}
function luminance(hex: string): number {
  const values = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
export function eventTextPalette(background: string, accent: string) {
  const light = luminance(background);
  const contrast = (foreground: string) => { const value = luminance(foreground); return (Math.max(value, light) + 0.05) / (Math.min(value, light) + 0.05); };
  const choose = (dark: string, pale: string) => contrast(dark) >= 4.5 ? dark : contrast(pale) >= 4.5 ? pale : light > 0.179 ? '#000000' : '#ffffff';
  return { text: choose('#142d38', '#f1f5f9'), muted: choose('#526773', '#d0dce2'), accent: contrast(accent) >= 4.5 ? accent : choose('#174c52', '#d6f3ee'), border: light > 0.179 ? '#b3c2ca' : '#74858f' };
}
