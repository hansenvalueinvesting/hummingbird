#!/bin/sh
# Build the llama-server that runs the cleanup model, as a Tauri sidecar.
#   scripts/build-llama-server.sh [aarch64-apple-darwin|x86_64-apple-darwin]
# Needs git, cmake and the Xcode Command Line Tools.
set -eu

VERSION=v1.2.0
COMMIT=7b923e60af99239b876f33c192b736623ab573cf

root=$(cd "$(dirname "$0")/.." && pwd)
target=${1:-$(uname -m | sed 's/arm64/aarch64/')-apple-darwin}
case $target in
  aarch64-apple-darwin) arch=arm64 metal=ON ;;
  # CPU only, as for speech: shader compilation hangs on some AMD GPUs.
  x86_64-apple-darwin) arch=x86_64 metal=OFF ;;
  *) echo "unsupported target: $target" >&2; exit 2 ;;
esac

work=$root/src-tauri/target/llama
if [ ! -d "$work/src/.git" ]; then
  git clone --quiet --depth 1 --branch "$VERSION" https://github.com/ggml-org/llama.cpp.git "$work/src"
fi
if [ "$(git -C "$work/src" rev-parse HEAD)" != "$COMMIT" ]; then
  echo "llama.cpp $VERSION is not the expected commit" >&2
  exit 1
fi

# GGML_NATIVE=OFF: run on every Mac of this kind, not just the build machine's.
cmake -S "$work/src" -B "$work/$target" -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_ARCHITECTURES="$arch" -DCMAKE_SYSTEM_PROCESSOR="$arch" \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0 \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_METAL="$metal" \
  -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF
cmake --build "$work/$target" --target llama-server -j "$(sysctl -n hw.ncpu)"

mkdir -p "$root/src-tauri/binaries"
cp "$work/$target/bin/llama-server" "$root/src-tauri/binaries/llama-server-$target"
strip -x "$root/src-tauri/binaries/llama-server-$target"
