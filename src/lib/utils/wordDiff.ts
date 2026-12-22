/** A stretch of text, and whether the other version lacks it. */
export interface DiffPart {
  text: string;
  changed: boolean;
}

export interface WordDiff {
  /** The old text, with what was deleted marked as changed. */
  before: DiffPart[];
  /** The new text, with what was added marked as changed. */
  after: DiffPart[];
}

/** A word (don't, 3.5, well-known) or a single punctuation mark. */
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’.-][\p{L}\p{M}\p{N}]+)*|[^\s]/gu;

/** The most table cells worth filling, about 25 minutes of changed speech. */
const MAX_CELLS = 25_000_000;

const tokenize = (text: string) =>
  Array.from(text.matchAll(TOKEN), (match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));

type Token = ReturnType<typeof tokenize>[number];

/** Joins tokens back into the original text, spaces included. */
const toParts = (text: string, tokens: Token[], kept: boolean[]) => {
  const parts: DiffPart[] = [];
  const push = (piece: string, changed: boolean) => {
    if (!piece) return;
    const last = parts[parts.length - 1];
    if (last?.changed === changed) last.text += piece;
    else parts.push({ text: piece, changed });
  };
  let end = 0;
  tokens.forEach((token, i) => {
    // A space is marked only between two marked words.
    push(text.slice(end, token.start), i > 0 && !kept[i - 1] && !kept[i]);
    push(token.text, !kept[i]);
    end = token.end;
  });
  push(text.slice(end), false);
  return parts;
};

/** Compares two texts word by word, keeping the longest common sequence. */
export const wordDiff = (before: string, after: string): WordDiff => {
  const a = tokenize(before);
  const b = tokenize(after);
  const keptA = new Array<boolean>(a.length).fill(false);
  const keptB = new Array<boolean>(b.length).fill(false);

  let start = 0;
  while (
    start < a.length &&
    start < b.length &&
    a[start].text === b[start].text
  ) {
    keptA[start] = keptB[start] = true;
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1].text === b[endB - 1].text)
    keptA[--endA] = keptB[--endB] = true;

  const rows = endA - start;
  const width = endB - start + 1;
  // Past the limit, the whole middle counts as changed.
  if (rows * width <= MAX_CELLS) {
    // lengths[i * width + j]: the longest common sequence from i and j on.
    const lengths = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i--)
      for (let j = width - 2; j >= 0; j--)
        lengths[i * width + j] =
          a[start + i].text === b[start + j].text
            ? lengths[(i + 1) * width + j + 1] + 1
            : Math.max(
                lengths[(i + 1) * width + j],
                lengths[i * width + j + 1],
              );
    let i = 0;
    let j = 0;
    while (i < rows && j < width - 1) {
      if (a[start + i].text === b[start + j].text)
        keptA[start + i++] = keptB[start + j++] = true;
      else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) i++;
      else j++;
    }
  }

  return {
    before: toParts(before, a, keptA),
    after: toParts(after, b, keptB),
  };
};
