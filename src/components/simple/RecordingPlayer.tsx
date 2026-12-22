import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Pause, Play } from "lucide-react";
import { commands } from "@/bindings";

/** The recording being heard; starting another pauses it. */
let playing: HTMLAudioElement | null = null;

const clock = (seconds: number) => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** Plays one dictation's recording. It loads once scrolled near. */
export const RecordingPlayer: React.FC<{ fileName: string }> = ({
  fileName,
}) => {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string>();
  const [missing, setMissing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);

  // A week can hold hundreds of recordings; only read the ones in view.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let current = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        commands.getAudioFilePath(fileName).then((result) => {
          if (!current) return;
          if (result.status === "ok") setSrc(convertFileSrc(result.data));
          else setMissing(true);
        });
      },
      { rootMargin: "300px" },
    );
    observer.observe(box);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [fileName]);

  // `timeupdate` only fires a few times a second, too jumpy for a short clip.
  useEffect(() => {
    if (!isPlaying) return;
    let frame = 0;
    const tick = () => {
      if (audioRef.current) setTime(audioRef.current.currentTime);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
      if (playing === audio) playing = null;
    };
  }, []);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (playing !== audio) playing?.pause();
    playing = audio;
    audio.play().catch((e) => console.error("Failed to play recording:", e));
  };

  const seek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const to = Number(event.target.value);
    if (audioRef.current) audioRef.current.currentTime = to;
    setTime(to);
  };

  if (missing)
    return (
      <p className="text-xs text-ink-3">{t("historyScreen.noRecording")}</p>
    );

  const percent = duration > 0 ? (time / duration) * 100 : 0;
  return (
    <div ref={boxRef} className="flex items-center gap-2.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setTime(0);
        }}
        onError={() => setMissing(true)}
      />
      <button
        type="button"
        aria-label={
          isPlaying ? t("historyScreen.pause") : t("historyScreen.play")
        }
        onClick={toggle}
        disabled={duration === 0}
        className="-ms-1 shrink-0 rounded-md p-1 text-logo-primary cursor-pointer disabled:opacity-50 disabled:cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
      >
        {isPlaying ? (
          <Pause className="size-4" fill="currentColor" />
        ) : (
          <Play className="size-4" fill="currentColor" />
        )}
      </button>
      <input
        type="range"
        aria-label={t("common.playbackPosition")}
        min={0}
        max={duration}
        step={0.01}
        value={time}
        disabled={duration === 0}
        onChange={seek}
        style={{
          background: `linear-gradient(to right, var(--color-logo-primary) ${percent}%, var(--color-line-strong) ${percent}%)`,
        }}
        className="recording-slider min-w-0 flex-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-logo-primary"
      />
      <span className="shrink-0 text-xs text-ink-3 tabular-nums">
        {`${clock(time)} / ${clock(duration)}`}
      </span>
    </div>
  );
};
