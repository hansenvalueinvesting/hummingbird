import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  checkAccessibilityPermission,
  checkMicrophonePermission,
} from "tauri-plugin-macos-permissions-api";
import "./App.css";
import { commands } from "@/bindings";
import { NoticePanel } from "@/components/notices/NoticePanel";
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
  const { i18n } = useTranslation();
  const [screen, setScreen] = useState<Screen | null>(null);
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
        <SimpleSettings />
      )}
      <NoticePanel />
    </div>
  );
}

export default App;
