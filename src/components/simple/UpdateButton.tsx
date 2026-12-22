import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";

const HOUR = 60 * 60 * 1000;
/** The app can stay open for weeks, so it looks again now and then. */
const CHECK_EVERY = 6 * HOUR;
/** "Up to date" is only true right after looking, so it doesn't stay. */
const SHOW_CURRENT_FOR = 5 * 1000;
/** Without a limit, a stalled connection would block every later check. */
const CHECK_TIMEOUT = 15 * 1000;

type Status =
  | "idle"
  | "checking"
  | "current"
  | "checkFailed"
  | "installing"
  | "installFailed";

/** The version in use, and a button that updates the app when there is a newer one. */
export const UpdateButton: React.FC = () => {
  const { t } = useTranslation();
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<Update | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [percent, setPercent] = useState(0);
  const busy = useRef(false);
  const lastCheck = useRef(0);

  const look = useCallback(async (asked: boolean) => {
    if (busy.current) return;
    busy.current = true;
    lastCheck.current = Date.now();
    if (asked) setStatus("checking");
    try {
      const found = await check({ timeout: CHECK_TIMEOUT });
      setUpdate(found);
      setStatus(asked && !found ? "current" : "idle");
    } catch (e) {
      console.warn("Failed to check for updates:", e);
      // Being offline is only worth mentioning to someone who asked.
      setStatus(asked ? "checkFailed" : "idle");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    getVersion().then(setVersion);
    look(false);
    const timer = setInterval(() => look(false), CHECK_EVERY);
    const onFocus = () => {
      if (Date.now() - lastCheck.current > HOUR) look(false);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [look]);

  useEffect(() => {
    if (status !== "current") return;
    const timer = setTimeout(() => setStatus("idle"), SHOW_CURRENT_FOR);
    return () => clearTimeout(timer);
  }, [status]);

  const install = async () => {
    if (!update || busy.current) return;
    busy.current = true;
    setPercent(0);
    setStatus("installing");
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress" && total > 0) {
          done += event.data.chunkLength;
          setPercent(Math.min(100, Math.round((done / total) * 100)));
        }
      });
      await relaunch();
    } catch (e) {
      console.error("Failed to install the update:", e);
      setStatus("installFailed");
    } finally {
      busy.current = false;
    }
  };

  if (status === "installing") {
    return (
      <span className="text-xs text-ink-2 tabular-nums" role="status">
        {t("simpleSettings.updating", { percent })}
      </span>
    );
  }
  if (update) {
    return (
      <span className="flex items-center gap-2">
        {status === "installFailed" && (
          <span className="text-xs text-ink-2" role="status">
            {t("simpleSettings.updateFailed")}
          </span>
        )}
        <button
          type="button"
          onClick={install}
          className="rounded-full bg-background-ui px-3 py-1 text-xs leading-4 font-medium text-white cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
        >
          {t("simpleSettings.update", { version: update.version })}
        </button>
      </span>
    );
  }
  const label = {
    idle: "simpleSettings.checkForUpdates",
    checking: "simpleSettings.checking",
    current: "simpleSettings.upToDate",
    checkFailed: "simpleSettings.checkFailed",
  }[status as "idle" | "checking" | "current" | "checkFailed"];
  return (
    <button
      type="button"
      onClick={() => look(true)}
      className="text-xs text-ink-3 hover:text-text transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
    >
      {version && `${t("simpleSettings.version", { version })} · `}
      {t(label)}
    </button>
  );
};
