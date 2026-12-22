import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { commands, events, type HistoryEntry } from "@/bindings";
import { type DiffPart, wordDiff } from "@/lib/utils/wordDiff";
import { useNoticeStore } from "@/stores/noticeStore";
import { RecordingPlayer } from "./RecordingPlayer";

const COPIED_MS = 1500;

/** What was pasted: the cleaned text, or the plain one if cleanup didn't run. */
const polishedOf = (entry: HistoryEntry) =>
  entry.post_processed_text ?? entry.transcription_text;

/** What the speech model wrote. Entries from before it was kept lack it. */
const rawOf = (entry: HistoryEntry) =>
  entry.raw_text ?? entry.transcription_text;

/** One version of the text, with what the other one lacks highlighted. */
const Version: React.FC<{
  label: string;
  parts: DiffPart[];
  mark: "del" | "ins";
}> = ({ label, parts, mark: Mark }) => (
  <div>
    <h3 className="text-xs text-ink-3">{label}</h3>
    <p
      dir="auto"
      className="text-sm break-words whitespace-pre-wrap select-text cursor-text"
    >
      {parts.map(({ text, changed }, i) =>
        changed ? (
          <Mark
            key={i}
            className={`rounded-[3px] box-decoration-clone px-0.5 no-underline ${
              Mark === "del"
                ? "bg-error-wash text-error"
                : "bg-moss-wash text-moss"
            }`}
          >
            {text}
          </Mark>
        ) : (
          <React.Fragment key={i}>{text}</React.Fragment>
        ),
      )}
    </p>
  </div>
);

const HistoryItem: React.FC<{ entry: HistoryEntry }> = ({ entry }) => {
  const { t, i18n } = useTranslation();
  const notify = useNoticeStore((s) => s.notify);
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  const raw = rawOf(entry);
  const polished = polishedOf(entry);
  const diff = useMemo(() => wordDiff(raw, polished), [raw, polished]);
  const date = new Date(entry.timestamp * 1000);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await writeText(polished);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    } catch (e) {
      notify({ title: t("settings.history.copyError"), detail: String(e) });
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <time
          dateTime={date.toISOString()}
          className="text-xs font-medium text-ink-2 tabular-nums"
        >
          {date.toLocaleString(i18n.language, {
            dateStyle: "long",
            timeStyle: "medium",
          })}
        </time>
        <button
          type="button"
          aria-label={t("settings.history.copyToClipboard")}
          onClick={copy}
          className="-me-1 shrink-0 rounded-md p-1 text-ink-3 transition-colors hover:text-text cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </div>
      <Version label={t("historyScreen.raw")} parts={diff.before} mark="del" />
      <Version
        label={t("historyScreen.polished")}
        parts={diff.after}
        mark="ins"
      />
      <RecordingPlayer fileName={entry.file_name} />
    </li>
  );
};

/** Past dictations, newest first. The backend deletes each after a week. */
export const HistoryScreen: React.FC = () => {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const result = await commands.getHistoryEntries(null, null);
      // A newer load may have started while this one ran.
      if (!current || request !== latest) return;
      if (result.status === "ok") {
        // A dictation that heard nothing has no text to show.
        setEntries(result.data.entries.filter((e) => polishedOf(e).trim()));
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
        {t("settings.history.title")}
      </h1>
      {error !== null && (
        <p role="alert" className="text-sm text-error break-words">
          {error}
        </p>
      )}
      {error === null && entries?.length === 0 && (
        <p className="text-sm text-ink-2">{t("settings.history.empty")}</p>
      )}
      {entries !== null && entries.length > 0 && (
        <ul className="flex flex-col gap-4">
          {entries.map((entry) => (
            <HistoryItem key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </main>
  );
};
