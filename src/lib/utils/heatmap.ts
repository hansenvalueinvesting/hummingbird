import type { DailyStats } from "@/bindings";

/** How many weeks fit the window with squares big enough to point at. */
export const WEEKS = 26;

/** Shades above "nothing". */
export const LEVELS = 4;

export interface HeatmapDay {
  date: Date;
  words: number;
  /** 0 for no words, up to `LEVELS` for days near the busiest one shown. */
  level: number;
}

/** The local date as the backend writes it, `YYYY-MM-DD`. */
const dayKey = (date: Date) =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

/** The last `WEEKS` weeks, each from Sunday; this week stops at `today`. */
export const heatmapWeeks = (
  stats: DailyStats[],
  today: Date,
): HeatmapDay[][] => {
  const wordsOn = new Map(stats.map(({ day, words }) => [day, words]));
  const dayCount = (WEEKS - 1) * 7 + today.getDay() + 1;
  const days = Array.from({ length: dayCount }, (_, i) => {
    // By calendar day, not by hours: some days have 23 or 25.
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (dayCount - 1 - i),
    );
    return { date, words: wordsOn.get(dayKey(date)) ?? 0 };
  });
  const most = Math.max(1, ...days.map(({ words }) => words));
  const leveled = days.map((day) => ({
    ...day,
    level: Math.ceil((day.words / most) * LEVELS),
  }));
  return Array.from({ length: WEEKS }, (_, i) =>
    leveled.slice(i * 7, i * 7 + 7),
  );
};
