const TAIPEI_DATE_FMT = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" });

export function taipeiToday(date: Date = new Date()): string {
  return TAIPEI_DATE_FMT.format(date);
}
