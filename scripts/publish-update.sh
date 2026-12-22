#!/bin/bash
# Offers a finished GitHub release to people who already have the app.
#
#   scripts/publish-update.sh 0.1.1 "What changed, in a line"
#
# Signs the build here, so the signing key never leaves this Mac, and writes
# latest.json. The app reads that file from the main branch: commit and push it
# to send the update out.
set -euo pipefail
cd "$(dirname "$0")/.."

version=${1:?version, like 0.1.1}
notes=${2:-}
key=${HUMMINGBIRD_UPDATE_KEY:-$HOME/.tauri/hummingbird.key}
url=https://github.com/hansenvalueinvesting/hummingbird/releases/download/v$version/Hummingbird_aarch64.app.tar.gz

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
file=$work/Hummingbird_aarch64.app.tar.gz
curl -fL --retry 3 -o "$file" "$url"

# A build with another version inside would be offered again and again.
tar -xzf "$file" -C "$work"
built=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$work/Hummingbird.app/Contents/Info.plist")
[ "$built" = "$version" ] || { echo "The release holds version $built, not $version" >&2; exit 1; }
codesign --verify --deep --strict "$work/Hummingbird.app"

bun run tauri signer sign -f "$key" -p "" "$file" >/dev/null
VERSION=$version NOTES=$notes URL=$url SIG=$(cat "$file.sig") python3 -I - <<'PY'
import datetime, json, os

e = os.environ
with open("latest.json", "w") as f:
    json.dump(
        {
            "version": e["VERSION"],
            "notes": e["NOTES"],
            "pub_date": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "platforms": {"darwin-aarch64": {"signature": e["SIG"], "url": e["URL"]}},
        },
        f,
        indent=2,
    )
    f.write("\n")
PY
echo "latest.json now offers $version. Commit and push it to send the update out."
