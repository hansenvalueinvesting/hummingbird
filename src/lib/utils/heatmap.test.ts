import { heatmapWeeks, LEVELS, WEEKS } from "./heatmap";

const check = (name: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
};

const day = (day: string, words: number) => ({ day, words, recordings: 1 });

// A Tuesday, so the last week holds Sunday to Tuesday.
const today = new Date(2026, 11, 22, 23, 30);
const weeks = heatmapWeeks(
  [
    day("2020-01-01", 9999), // too old to show, or to set the scale
    day("2026-12-20", 1),
    day("2026-12-21", 50),
    day("2026-12-22", 100),
  ],
  today,
);

check("weeks", weeks.length, WEEKS);
check(
  "full weeks",
  weeks.slice(0, -1).every((week) => week.length === 7),
  true,
);
check(
  "weeks start on Sunday",
  weeks.every(([first]) => first.date.getDay() === 0),
  true,
);
const last = weeks[WEEKS - 1];
check(
  "words this week",
  last.map(({ words }) => words),
  [1, 50, 100],
);
check(
  "levels this week",
  last.map(({ level }) => level),
  [1, 2, LEVELS],
);
check(
  "no words is level 0",
  heatmapWeeks([], today)
    .flat()
    .every(({ level }) => level === 0),
  true,
);

console.log("heatmap: all passed");
