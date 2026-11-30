/** "понедельник, 30 ноября 2026 г." for a local YYYY-MM-DD date (parsed as local midnight, so the weekday stays right). */
export function dayTitle(date: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', options)
}
