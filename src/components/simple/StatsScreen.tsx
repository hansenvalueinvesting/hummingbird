import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands, events, type DailyStats } from "@/bindings";
import { type HeatmapDay, heatmapWeeks } from "@/lib/utils/heatmap";

/** One hue, stronger with more words. The first is a day without any. */
const LEVEL_CLASSES = [
  "bg-line",
  "bg-logo-primary opacity-35",
  "bg-logo-primary opacity-55",
  "bg-logo-primary opacity-75",
  "bg-logo-primary",
];

const total = (stats: DailyStats[], key: "words" | "recordings") =>
  stats.reduce((sum, day) => sum + day[key], 0);

const BigNumber: React.FC<{ label: string; value: number }> = ({
  label,
  value,
}) => {
  const { i18n } = useTranslation();
  return (
    <div className="flex flex-col-reverse rounded-xl border border-line px-4 py-3">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="font-display text-4xl leading-tight font-[650] break-words">
        {value.toLocaleString(i18n.language)}
      </dd>
    </div>
  );
};

/** Words per day as a grid: a column per week, a row per weekday. */
const Heatmap: React.FC<{ stats: DailyStats[] }> = ({ stats }) => {
  const { t, i18n } = useTranslation();
  const [hovered, setHovered] = useState<HeatmapDay | null>(null);
  const weeks = useMemo(() => heatmapWeeks(stats, new Date()), [stats]);

  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString(i18n.language, options);
  const describe = ({ date, words }: HeatmapDay) =>
    t("statsScreen.day", {
      date: format(date, { dateStyle: "long" }),
      words: t("statsScreen.wordCount", {
        count: words,
        formatted: words.toLocaleString(i18n.language),
      }),
    });

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line px-4 py-3">
      <h2 className="text-sm text-ink-2">{t("statsScreen.wordsPerDay")}</h2>
      <div
        aria-hidden="true"
        className="flex text-tag leading-none text-ink-3"
        onMouseLeave={() => setHovered(null)}
      >
        <div className="flex flex-col pe-1.5 pt-4">
          {weeks[0].map(({ date }, weekday) => (
            <span
              key={weekday}
              className="flex flex-1 items-center whitespace-nowrap"
            >
              {weekday % 2 === 1 && format(date, { weekday: "short" })}
            </span>
          ))}
        </div>
        {weeks.map((week, i) => {
          const first = week[0].date;
          // The week a month's first Sunday falls in.
          const startsMonth = first.getDate() <= 7;
          return (
            <div key={i} className="min-w-0 flex-1">
              {/* Wider than its column, over the empty ones after it. */}
              <div className="h-4 w-0 whitespace-nowrap">
                {startsMonth && format(first, { month: "short" })}
              </div>
              {week.map((day) => (
                // The gap is padding, so there is no dead space between days.
                <div
                  key={day.date.getTime()}
                  className="p-px"
                  onMouseEnter={() => setHovered(day)}
                >
                  <div
                    className={`aspect-square rounded-[3px] ${LEVEL_CLASSES[day.level]} ${
                      hovered === day ? "outline outline-ink-2" : ""
                    }`}
                  />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <ul className="sr-only">
        {weeks
          .flat()
          .filter(({ words }) => words > 0)
          .map((day) => (
            <li key={day.date.getTime()}>{describe(day)}</li>
          ))}
      </ul>
      <div
        aria-hidden="true"
        className="flex min-h-4 items-center justify-between gap-4 text-xs text-ink-3"
      >
        <span className="text-ink-2 tabular-nums">
          {hovered && describe(hovered)}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {t("statsScreen.less")}
          {LEVEL_CLASSES.map((level) => (
            <span key={level} className={`size-3 rounded-[3px] ${level}`} />
          ))}
          {t("statsScreen.more")}
        </span>
      </div>
    </section>
  );
};

/** Totals of everything ever dictated, and the last months day by day. */
export const StatsScreen: React.FC = () => {
  const { t } = useTranslation();
  const [stats, setStats] = useState<DailyStats[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const result = await commands.getDailyStats();
      // A newer load may have started while this one ran.
      if (!current || request !== latest) return;
      if (result.status === "ok") {
        setStats(result.data);
        setError(null);
      } else {
        setError(result.error);
      }
    };
    const listening = events.historyUpdatePayload.listen(load);
    // Listen first so a dictation saved meanwhile isn't missed.
    listening.then(load).catch((e) => current && setError(String(e)));
    return () => {
      current = false;
      listening.then((stop) => stop()).catch(() => {});
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col gap-5 px-10 py-7 select-none cursor-default">
      <h1 className="pe-10 font-display text-title leading-tight font-[650]">
        {t("statsScreen.title")}
      </h1>
      {error !== null && (
        <p role="alert" className="text-sm text-error break-words">
          {error}
        </p>
      )}
      {stats !== null && (
        <>
          <dl className="grid grid-cols-2 gap-4">
            <BigNumber
              label={t("statsScreen.words")}
              value={total(stats, "words")}
            />
            <BigNumber
              label={t("statsScreen.recordings")}
              value={total(stats, "recordings")}
            />
          </dl>
          <Heatmap stats={stats} />
        </>
      )}
    </main>
  );
};
