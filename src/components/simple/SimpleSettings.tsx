import React from "react";
import { useTranslation } from "react-i18next";
import SecureInputWarning from "@/components/SecureInputWarning";
import { ShortcutInput } from "@/components/settings/ShortcutInput";
import { useSettings } from "@/hooks/useSettings";
import { useOsType } from "@/hooks/useOsType";
import { formatKeyCombination } from "@/lib/utils/keyboard";
import { useModelStore } from "@/stores/modelStore";
import { languageName, languagesOf } from "@/lib/constants/languages";
import { HummingbirdMark } from "./HummingbirdMark";
import { CLEANUP_MODEL, SPEECH_MODEL } from "./builtinModels";
import { PillRow, type PillOption } from "./PillRow";
import { UpdateButton } from "./UpdateButton";

const pill = ({ id, name }: { id: string; name: string }): PillOption => ({
  id,
  label: name,
});

/** The whole settings window. The models are built in, so they only show. */
export const SimpleSettings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { getSetting, updateSetting } = useSettings();
  const osType = useOsType();
  const model = useModelStore((s) =>
    s.models.find((m) => m.id === SPEECH_MODEL.id),
  );
  const shortcut = getSetting("bindings")?.transcribe?.current_binding;

  const languages: PillOption[] = languagesOf(
    model?.supported_languages ?? [],
  ).map(({ code }) => ({ id: code, label: languageName(code, i18n.language) }));

  return (
    <main className="flex min-h-screen flex-col justify-center gap-5 px-10 py-7 select-none cursor-default">
      <SecureInputWarning />
      <header>
        <HummingbirdMark className="mb-3 h-9 text-logo-primary" />
        <h1 className="font-display text-title leading-tight font-[650]">
          {t("app.name")}
        </h1>
        {shortcut && (
          <p className="mt-1 text-sm text-ink-2">
            {t("simpleSettings.hint", {
              shortcut: formatKeyCombination(shortcut, osType),
            })}
          </p>
        )}
      </header>
      <div className="divide-y divide-line rounded-xl border border-line [&>*]:py-3">
        <ShortcutInput shortcutId="transcribe" grouped />
        <PillRow
          title={t("simpleSettings.languages")}
          hint={t("simpleSettings.languagesHint")}
          options={languages}
          selected={getSetting("spoken_languages") ?? []}
          onChange={(codes) => updateSetting("spoken_languages", codes)}
        />
        <PillRow
          title={t("simpleSettings.speechModel")}
          options={[pill(SPEECH_MODEL)]}
          selected={[SPEECH_MODEL.id]}
        />
        <PillRow
          title={t("simpleSettings.cleanupModel")}
          options={[pill(CLEANUP_MODEL)]}
          selected={[CLEANUP_MODEL.id]}
        />
      </div>
      <footer className="flex min-h-6 items-center justify-between gap-4">
        <p className="text-xs text-ink-3">{t("simpleSettings.privacy")}</p>
        <UpdateButton />
      </footer>
    </main>
  );
};
