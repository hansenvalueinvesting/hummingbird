import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartColumn, History, type LucideIcon, X } from "lucide-react";
import {
  checkAccessibilityPermission,
  checkMicrophonePermission,
} from "tauri-plugin-macos-permissions-api";
import "./App.css";
import { commands } from "@/bindings";
import { NoticePanel } from "@/components/notices/NoticePanel";
import { HistoryScreen } from "@/components/simple/HistoryScreen";
import { SetupScreen } from "@/components/simple/SetupScreen";
import { SimpleSettings } from "@/components/simple/SimpleSettings";
import { StatsScreen } from "@/components/simple/StatsScreen";
import { getLanguageDirection, initializeRTL } from "@/lib/utils/rtl";
import { useSettingsStore } from "@/stores/settingsStore";

type Screen = "setup" | "settings";
/** What the corner buttons open over the settings. */
type Page = "history" | "stats";

/** Setup shows on first run, and again if a permission or a model is gone. */
const needsSetup = async (): Promise<boolean> => {
  const settings = await commands.getAppSettings();
  if (settings.status !== "ok" || !settings.data.onboarding_completed)
    return true;
  const [models, accessibility, microphone] = await Promise.all([
    commands.getBuiltinModels(),
    checkAccessibilityPermission(),
    checkMicrophonePermission(),
  ]);
  return !(models.speech && models.cleanup && accessibility && microphone);
};

/** The loading screen is in index.html, so it shows before this code loads. */
const hideLoadingScreen = () => {
  const loading = document.getElementById("loading");
  if (!loading) return;
  loading.classList.add("done");
  setTimeout(() => loading.remove(), 200);
};

const CornerButton: React.FC<{
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}> = ({ icon: Icon, label, onClick }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    className="rounded-md bg-background p-1.5 text-ink-3 transition-colors hover:text-text cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
  >
    <Icon className="size-5" />
  </button>
);

function App() {
  const { t, i18n } = useTranslation();
  const [screen, setScreen] = useState<Screen | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const initialized = useRef(false);
  const refreshAudioDevices = useSettingsStore((s) => s.refreshAudioDevices);
  const refreshOutputDevices = useSettingsStore((s) => s.refreshOutputDevices);

  useEffect(() => {
    needsSetup()
      .catch((e) => {
        console.error("Failed to check setup:", e);
        return true;
      })
      .then((setup) => {
        setScreen(setup ? "setup" : "settings");
        // The app may have started hidden; setup needs the person.
        if (setup) commands.showMainWindowCommand();
      });
  }, []);

  useEffect(() => {
    if (screen !== null) hideLoadingScreen();
  }, [screen]);

  useEffect(() => {
    initializeRTL(i18n.language);
  }, [i18n.language]);

  // Input needs the permissions setup asks for, so it starts after setup.
  useEffect(() => {
    if (screen !== "settings" || initialized.current) return;
    initialized.current = true;
    Promise.all([
      commands.initializeEnigo(),
      commands.initializeShortcuts(),
    ]).catch((e) => console.warn("Failed to initialize:", e));
    refreshAudioDevices();
    refreshOutputDevices();
  }, [screen, refreshAudioDevices, refreshOutputDevices]);

  const openPage = (next: Page | null) => {
    setPage(next);
    window.scrollTo(0, 0);
  };

  if (screen === null) return null;
  return (
    <div dir={getLanguageDirection(i18n.language)}>
      {screen === "setup" ? (
        <SetupScreen onDone={() => setScreen("settings")} />
      ) : (
        <>
          {page === "history" && <HistoryScreen />}
          {page === "stats" && <StatsScreen />}
          {page === null && <SimpleSettings />}
          <div className="fixed end-4 top-4 flex gap-1">
            {page === null ? (
              <>
                <CornerButton
                  icon={ChartColumn}
                  label={t("statsScreen.title")}
                  onClick={() => openPage("stats")}
                />
                <CornerButton
                  icon={History}
                  label={t("settings.history.title")}
                  onClick={() => openPage("history")}
                />
              </>
            ) : (
              <CornerButton
                icon={X}
                label={t("common.close")}
                onClick={() => openPage(null)}
              />
            )}
          </div>
        </>
      )}
      <NoticePanel pinned={screen === "settings" && page === null} />
    </div>
  );
}

export default App;
