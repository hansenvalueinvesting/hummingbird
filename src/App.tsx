import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { History, X } from "lucide-react";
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
import { getLanguageDirection, initializeRTL } from "@/lib/utils/rtl";
import { useSettingsStore } from "@/stores/settingsStore";

type Screen = "setup" | "settings";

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

function App() {
  const { t, i18n } = useTranslation();
  const [screen, setScreen] = useState<Screen | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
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

  if (screen === null) return null;
  return (
    <div dir={getLanguageDirection(i18n.language)}>
      {screen === "setup" ? (
        <SetupScreen onDone={() => setScreen("settings")} />
      ) : (
        <>
          {historyOpen ? <HistoryScreen /> : <SimpleSettings />}
          <button
            type="button"
            aria-label={
              historyOpen ? t("common.close") : t("settings.history.title")
            }
            onClick={() => {
              setHistoryOpen(!historyOpen);
              window.scrollTo(0, 0);
            }}
            className="fixed end-4 top-4 rounded-md bg-background p-1.5 text-ink-3 transition-colors hover:text-text cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
          >
            {historyOpen ? (
              <X className="size-5" />
            ) : (
              <History className="size-5" />
            )}
          </button>
        </>
      )}
      <NoticePanel />
    </div>
  );
}

export default App;
