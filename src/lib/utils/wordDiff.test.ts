import { type DiffPart, wordDiff } from "./wordDiff";

const mark = (parts: DiffPart[]) =>
  parts.map(({ text, changed }) => (changed ? `[${text}]` : text)).join("");

const cases: [string, string, string, string][] = [
  ["same text.", "same text.", "same text.", "same text."],
  ["", "", "", ""],
  ["", "Added words", "", "[Added words]"],
  [
    "um so can you uh send it by thursday no friday",
    "Can you send it by Friday?",
    "[um so can] you [uh] send it by [thursday no friday]",
    "[Can] you send it by [Friday?]",
  ],
  [
    "bring milk eggs and bread",
    "Bring:\n- milk\n- eggs\n- bread",
    "[bring] milk eggs [and] bread",
    "[Bring:\n-] milk\n[-] eggs\n[-] bread",
  ],
  ["I don't know", "I do not know", "I [don't] know", "I [do not] know"],
  ["  spaced  ", "spaced", "  spaced  ", "spaced"],
];

let failed = 0;
for (const [before, after, wantBefore, wantAfter] of cases) {
  const diff = wordDiff(before, after);
  const got = [mark(diff.before), mark(diff.after)];
  if (got[0] !== wantBefore || got[1] !== wantAfter) {
    failed++;
    console.error("FAIL", {
      before,
      after,
      got,
      want: [wantBefore, wantAfter],
    });
  }
}
if (failed) process.exit(1);
console.log(`${cases.length} word diff tests passed`);
