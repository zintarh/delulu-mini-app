import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSnapshot, rankMove } from "./rank-moves";

test("first board of the round: today starts from now, no moves yet", () => {
  const { snap, changed } = nextSnapshot(null, 1, "2026-12-15", { a: 1, b: 2 });
  assert.equal(changed, true);
  assert.deepEqual(snap.base, { a: 1, b: 2 });
  assert.equal(rankMove(snap.base, "a", 1), 0);
});

test("same day: base stays, latest ranks update; up is positive, down negative", () => {
  const first = nextSnapshot(null, 1, "2026-12-15", { a: 1, b: 2, c: 3 }).snap;
  const { snap, changed } = nextSnapshot(first, 1, "2026-12-15", { c: 1, a: 2, b: 3 });
  assert.equal(changed, true);
  assert.deepEqual(snap.base, { a: 1, b: 2, c: 3 });
  assert.equal(rankMove(snap.base, "c", 1), 2);
  assert.equal(rankMove(snap.base, "b", 3), -1);
  assert.equal(rankMove(snap.base, "d", 4), null);
});

test("nothing moved: no write", () => {
  const first = nextSnapshot(null, 1, "2026-12-15", { a: 1 }).snap;
  assert.equal(nextSnapshot(first, 1, "2026-12-15", { a: 1 }).changed, false);
});

test("new day: yesterday's last ranks become the base", () => {
  const s1 = nextSnapshot(null, 1, "2026-12-15", { a: 1, b: 2 }).snap;
  const s2 = nextSnapshot(s1, 1, "2026-12-15", { b: 1, a: 2 }).snap;
  const s3 = nextSnapshot(s2, 1, "2026-12-16", { b: 1, a: 2 }).snap;
  assert.deepEqual(s3.base, { b: 1, a: 2 });
  assert.equal(rankMove(s3.base, "a", 2), 0);
});

test("a new round starts fresh", () => {
  const s1 = nextSnapshot(null, 1, "2026-12-15", { a: 5 }).snap;
  assert.deepEqual(nextSnapshot(s1, 2, "2026-12-15", { a: 1 }).snap.base, { a: 1 });
});
