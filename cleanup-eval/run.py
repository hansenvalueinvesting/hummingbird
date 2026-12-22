#!/usr/bin/env python3
"""Score a cleanup model against cases.json.

    run.py LLAMA_SERVER MODEL.gguf [--cpu] [--show] [--languages "English, French"]

Starts llama-server on a free local port, sends every case through the prompt in
prompt.json, and reports pass/fail by kind and speed. Uses only the standard
library. Never train on these cases, or they stop measuring anything.
"""

import argparse
import json
import re
import socket
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def post(url, body):
    request = urllib.request.Request(
        url, json.dumps(body).encode(), {"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.load(response)


def wait_ready(process, base, limit=120):
    deadline = time.time() + limit
    while time.time() < deadline:
        if process.poll() is not None:
            sys.exit(f"llama-server exited with {process.returncode}")
        try:
            with urllib.request.urlopen(f"{base}/health", timeout=2) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, OSError):
            pass
        time.sleep(0.2)
    sys.exit("llama-server did not become ready")


def normalize(text):
    text = text.lower().replace("\u2019", "'")
    return " ".join(re.sub(r"[^\w\s'|-]", " ", text).split())


# Written without spaces, or with particles and articles joined to the word.
JOINED = re.compile(r"[\u0600-\u06ff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]")


def contains(text, phrase):
    # One Korean or Chinese syllable is inside many other words, so it must stand alone.
    if JOINED.search(phrase) and len(normalize(phrase)) > 1:
        return normalize(phrase) in text
    return re.search(rf"(?<!\w){re.escape(normalize(phrase))}(?!\w)", text) is not None


def problems(case, output):
    text = normalize(output)
    found = []
    if case.get("same") and text != normalize(case["in"]):
        found.append("changed text that was already fine")
    for phrase in case["must"]:
        if not any(contains(text, option) for option in phrase.split("|")):
            found.append(f"missing '{phrase}'")
    for phrase in case["must_not"]:
        if contains(text, phrase):
            found.append(f"has '{phrase}'")
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("server")
    parser.add_argument("model")
    parser.add_argument("--cpu", action="store_true", help="no GPU, like an Intel Mac")
    parser.add_argument("--show", action="store_true", help="print every output")
    parser.add_argument("--languages", help="as if only these were chosen, e.g. 'English, French'")
    args = parser.parse_args()

    cases = json.loads((HERE / "cases.json").read_text())
    prompt = json.loads((HERE / "prompt.json").read_text())
    base = f"http://127.0.0.1:{(port := free_port())}"
    command = [args.server, "-m", args.model, "--host", "127.0.0.1", "--port", str(port)]
    command += ["-c", "4096", "-np", "1", "-ngl", "0" if args.cpu else "99"]
    process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        started = time.time()
        wait_ready(process, base)
        print(f"{Path(args.model).name}: loaded in {time.time() - started:.1f}s")

        def clean(text):
            system = prompt["system"]
            if args.languages:
                system += f"\n\nThe speaker uses: {args.languages}. Never translate."
            messages = [{"role": "system", "content": system}]
            for example in prompt["examples"]:
                messages.append({"role": "user", "content": wrap(example["in"])})
                messages.append({"role": "assistant", "content": example["out"]})
            messages.append({"role": "user", "content": wrap(text)})
            reply = post(
                f"{base}/v1/chat/completions",
                {
                    "messages": messages,
                    "temperature": 0,
                    "max_tokens": 64 + len(text),
                    "cache_prompt": True,
                    "chat_template_kwargs": {"enable_thinking": False},
                },
            )
            return reply["choices"][0]["message"]["content"].strip()

        def wrap(text):
            return f"<transcript>{text}</transcript>\n\n{prompt['reminder']}"

        clean("warm up")
        times, passed = [], 0
        kinds = {}
        for case in cases:
            started = time.time()
            output = clean(case["in"])
            times.append(time.time() - started)
            found = problems(case, output)
            passed += not found
            tally = kinds.setdefault(case["kind"], [0, 0])
            tally[0] += not found
            tally[1] += 1
            if found or args.show:
                print(f"[{'FAIL' if found else 'ok'}] {case['id']}: {', '.join(found)}")
                print(f"    in:  {case['in']}\n    out: {output}")
        for kind, (right, total) in kinds.items():
            print(f"  {kind:<12} {right}/{total}")
        memory = subprocess.run(
            ["ps", "-o", "rss=", "-p", str(process.pid)], capture_output=True, text=True
        ).stdout.strip()
        print(
            f"passed {passed}/{len(cases)}  median {statistics.median(times):.2f}s  "
            f"max {max(times):.2f}s  memory {int(memory) / 1e6:.1f} GB"
        )
    finally:
        process.terminate()
        process.wait()


if __name__ == "__main__":
    main()
