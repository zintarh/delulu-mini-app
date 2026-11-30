/**
 * Pinterest-style collage layout for a Bingo card — two masonry columns of
 * mixed-height tiles. Pure and shared by the in-app card (BingoCollage) and
 * the share image (api/og/bingo), so what people see is what they post.
 *
 * Photos get the big, varied heights (they're the art); squares not done yet
 * are short sticker tiles; a score tile closes the card.
 */
export type CollageTile =
  | { kind: "photo"; index: number; h: number }
  | { kind: "empty"; index: number; h: number }
  | { kind: "missed"; index: number; h: number }
  | { kind: "score"; h: number };

/** Height ÷ width per photo, cycled — the rhythm that makes it look like a pinboard. */
const PHOTO_RATIOS = [1.32, 1.0, 1.18, 0.86, 1.26, 1.05, 1.14, 0.92, 1.22];
const EMPTY_RATIO = 0.62;
const MISSED_RATIO = 0.5;
const SCORE_RATIO = 0.9;

export function collageColumns(
  squares: { index: number; state: "empty" | "confirming" | "filled" | "missed" }[],
  opts: {
    withScore?: boolean;
    /** Gap between tiles ÷ column width, so the columns can end level. */
    gapRatio?: number;
    /** How many columns (2 by default; wide screens use 4 so the card stays short). */
    columns?: number;
  } = {},
): CollageTile[][] {
  const gapRatio = opts.gapRatio ?? 0.05;
  let photoN = 0;
  const tiles: CollageTile[] = squares.map((s) =>
    s.state === "filled" || s.state === "confirming"
      ? { kind: "photo", index: s.index, h: PHOTO_RATIOS[photoN++ % PHOTO_RATIOS.length] }
      : s.state === "missed"
        ? { kind: "missed", index: s.index, h: MISSED_RATIO }
        : { kind: "empty", index: s.index, h: EMPTY_RATIO },
  );
  // Photos first so they lead the collage; then what's still to come.
  tiles.sort((a, b) => Number(b.kind === "photo") - Number(a.kind === "photo"));
  if (opts.withScore) tiles.push({ kind: "score", h: SCORE_RATIO });

  const n = Math.max(1, Math.floor(opts.columns ?? 2));
  const cols: CollageTile[][] = Array.from({ length: n }, () => []);
  const height = Array.from({ length: n }, () => 0);
  for (const t of tiles) {
    // Into the shortest column (the first of equals).
    const c = height.indexOf(Math.min(...height));
    height[c] += (cols[c].length ? gapRatio : 0) + t.h;
    cols[c].push({ ...t });
  }
  // End every column level: each shorter column's last tile grows to fill the gap.
  const tallest = Math.max(...height);
  cols.forEach((col, c) => {
    const last = col[col.length - 1];
    if (last) last.h += tallest - height[c];
  });
  return cols;
}
