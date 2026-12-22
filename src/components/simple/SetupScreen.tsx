import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Download, Keyboard, Mic } from "lucide-react";
import { commands } from "@/bindings";
import { Button } from "@/components/ui/Button";
import { usePermissions } from "@/components/onboarding/usePermissions";
import { useModelStore } from "@/stores/modelStore";
import { formatModelSize, BYTES_PER_MB } from "@/lib/utils/format";
import { HummingbirdMark } from "./HummingbirdMark";
import { CLEANUP_MODEL, SPEECH_MODEL } from "./builtinModels";

type DownloadStep = "idle" | "running" | "failed" | "done";

interface RowProps {
  icon: React.ReactNode;
  title: string;
  detail: string;
  done: boolean;
  children?: React.ReactNode;
}

const Row: React.FC<RowProps> = ({ icon, title, detail, done, children }) => (
  <li className="flex min-h-[72px] items-center gap-4 px-4 py-3">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-wash text-ink-2">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="text-xs leading-5 tabular-nums text-ink-2">{detail}</p>
    </div>
    {done ? <Check className="size-5 text-moss" aria-hidden /> : children}
  </li>
);

/** Everything the app needs before the first dictation, on one screen. */
export const SetupScreen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const permissions = usePermissions(false);
  const progress = useModelStore((s) => s.downloadProgress);
  const [step, setStep] = useState<DownloadStep>("idle");
  const [speechReady, setSpeechReady] = useState(false);
  const started = useRef(false);

  const download = useCallback(async () => {
    setStep("running");
    try {
      const result = await commands.downloadBuiltinModels();
      const ready = await commands.getBuiltinModels();
      setStep(
        result.status === "ok" && ready.speech && ready.cleanup
          ? "done"
          : "failed",
      );
    } catch (e) {
      console.error("Built-in model download failed:", e);
      setStep("failed");
    }
  }, []);

  // The download needs no decision, so it runs while permissions are granted.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    commands.getBuiltinModels().then((ready) => {
      setSpeechReady(ready.speech);
      download();
    });
  }, [download]);

  const ready = permissions.allGranted && step === "done";

  const finish = async () => {
    await commands.completeOnboarding();
    onDone();
  };

  const size = (bytes: number) => formatModelSize(bytes / BYTES_PER_MB);
  const total = (speechReady ? 0 : SPEECH_MODEL.bytes) + CLEANUP_MODEL.bytes;
  const cleanup = progress[CLEANUP_MODEL.id]?.downloaded;
  const speech = progress[SPEECH_MODEL.id]?.downloaded ?? 0;
  // The two run one after the other: once cleanup reports, speech is in.
  const downloaded =
    cleanup === undefined
      ? speechReady
        ? 0
        : speech
      : cleanup + (speechReady ? 0 : SPEECH_MODEL.bytes);
  const fraction = Math.min(1, downloaded / total);
  const downloadDetail = {
    idle: t("setup.models.waiting"),
    running:
      downloaded > 0 && fraction < 1
        ? t("setup.models.progress", {
            done: size(downloaded),
            total: size(total),
          })
        : t("setup.models.waiting"),
    failed: t("setup.models.failed"),
    done: t("setup.models.done"),
  }[step];

  if (!permissions.checked) return null;

  return (
    <main className="flex h-screen flex-col justify-center gap-6 px-10 select-none cursor-default">
      <header>
        <HummingbirdMark className="mb-3 h-9 text-logo-primary" />
        <h1 className="font-display text-title leading-tight font-[650]">
          {t("setup.title", { app: t("app.name") })}
        </h1>
        <p className="mt-1 text-sm text-ink-2">{t("setup.subtitle")}</p>
      </header>
      <ul className="divide-y divide-line rounded-xl border border-line">
        <Row
          icon={<Mic className="size-5" aria-hidden />}
          title={t("setup.microphone.title")}
          detail={t("setup.microphone.detail")}
          done={permissions.microphone === "granted"}
        >
          <Button onClick={permissions.requestMicrophone}>
            {t("setup.allow")}
          </Button>
        </Row>
        <Row
          icon={<Keyboard className="size-5" aria-hidden />}
          title={t("setup.accessibility.title")}
          detail={t("setup.accessibility.detail", { app: t("app.name") })}
          done={permissions.accessibility === "granted"}
        >
          <Button onClick={permissions.requestAccessibility}>
            {t("setup.allow")}
          </Button>
        </Row>
        <Row
          icon={<Download className="size-5" aria-hidden />}
          title={t("setup.models.title")}
          detail={downloadDetail}
          done={step === "done"}
        >
          {step === "failed" ? (
            <Button onClick={download}>{t("setup.retry")}</Button>
          ) : (
            <progress
              className="setup-progress w-28"
              value={fraction}
              max={1}
              aria-label={t("setup.models.title")}
            />
          )}
        </Row>
      </ul>
      <Button size="lg" disabled={!ready} onClick={finish} className="self-end">
        {t("setup.start")}
      </Button>
    </main>
  );
};
