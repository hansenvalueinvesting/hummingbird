<img src="docs/logo.svg" width="96" alt="">

# Hummingbird

![Words transcribed by everyone using Hummingbird](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fuhnvmozjjjgpgaltsbwz.supabase.co%2Frest%2Fv1%2Frpc%2Fhummingbird_stats%3Fapikey%3Dsb_publishable_0GmClbONuhRyEoH588ArXQ__IxXW3YS&query=%24.formatted&label=words%20transcribed&color=0f6f6b&cacheSeconds=300)

Dictation for the Mac that cleans up what you say. Hold a shortcut, talk, let go, and tidy text is pasted where your cursor is. "Um, let's meet Tuesday, no wait, Wednesday" becomes "Let's meet Wednesday."

Free, open source, and no usage limit. Speech recognition and cleanup both run on your Mac; the internet is only used to download the two models the first time, to look for updates on GitHub, and to add each dictation's word count to the total above. Only that number is sent, never what you said or who you are.

## Download

Get the `.dmg` from [Releases](https://github.com/hansenvalueinvesting/hummingbird/releases). It needs a Mac with Apple silicon (M1 or newer) and macOS 12 or later.

The app isn't registered with Apple, so macOS blocks it the first time. Open it once, then go to System Settings > Privacy & Security and click **Open Anyway**. Setup downloads about 3 GB of models.

## Settings

There are two: the shortcut (Option+Space to start with) and the languages you speak (all of them to start with). The window also shows which speech and cleanup models are in use.

## History

The clock in the top right corner opens your past dictations: when, the raw text, the polished text with the changes marked, and the recording. They stay on your Mac, and each is deleted after a week.

## Statistics

The chart next to the clock shows how many words and recordings you have dictated, and a heat map of words per day. Only the daily counts are kept, so they stay after the dictations themselves are deleted.

## Updates

The settings window shows an **Update** button when there is a new version. macOS treats each version as a new app, so it asks for the microphone and Accessibility again.

To release one:

1. Raise `version` in `src-tauri/tauri.conf.json` and `package.json`, commit, and push a tag like `v0.1.1`. GitHub builds it and adds it to Releases.
2. Run `scripts/publish-update.sh 0.1.1 "What changed"`, then commit and push `latest.json`. Installed apps see the update from then on.

Step 2 needs the signing key at `~/.tauri/hummingbird.key`. Without that key, installed apps refuse updates.

## Building

You need [Rust](https://rustup.rs), [Bun](https://bun.sh), CMake and the Xcode Command Line Tools.

```bash
bun install
mkdir -p src-tauri/resources/models
curl -L -o src-tauri/resources/models/silero-vad-v6.2-F32.gguf https://huggingface.co/handy-computer/silero-vad-v6.2-gguf/resolve/main/silero-vad-v6.2-F32.gguf
scripts/build-llama-server.sh
CMAKE_POLICY_VERSION_MINIMUM=3.5 bun run tauri build
```

## Changing the built-in models

- Speech: `SPEECH_MODEL_ID` in `src-tauri/src/cleanup.rs`
- Cleanup: `MODEL` in the same file, and the prompt in `cleanup-eval/prompt.json`
- Ids and sizes shown during setup: `src/components/simple/builtinModels.ts`

Test a cleanup model before switching to it:

```bash
python3 cleanup-eval/run.py LLAMA_SERVER MODEL.gguf --show
```

## Credits

This is a modified version of [Handy](https://github.com/cjpais/Handy) by CJ Pais, used under the MIT licence (see `LICENSE`). It is a separate project, not made or endorsed by Handy.

- Speech model: NVIDIA Parakeet TDT 0.6B v3, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), converted to GGUF by Handy
- Cleanup model: Qwen3 4B by the Qwen team, Apache 2.0
- Cleanup runs on [llama.cpp](https://github.com/ggml-org/llama.cpp), MIT
