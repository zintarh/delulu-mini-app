import { test } from "node:test";
import assert from "node:assert/strict";
import { weeklyStreak } from "@/hooks/useUserStreak";

const D = 86_400_000;
// Lagos day key for a calendar date (UTC midnight of that Lagos date).
const day = (iso: string) => Date.parse(iso + "T00:00:00Z");
const at = (iso: string, hhmm = "12:00") => Date.parse(`${iso}T${hhmm}:00+01:00`);
const set = (...d: string[]) => new Set(d.map(day));

test("Monday is day 0 and the week runs to Sunday", () => {
  const r = weeklyStreak(set(), at("2026-12-07")); // Mon 7 Dec
  assert.equal(r.todayIndex, 0);
  assert.equal(weeklyStreak(set(), at("2026-12-13")).todayIndex, 6); // Sun
});

test("counts kept days in a row", () => {
  const r = weeklyStreak(set("2026-12-07", "2026-12-08", "2026-12-09"), at("2026-12-09"));
  assert.equal(r.currentStreak, 3);
  assert.deepEqual(r.weekDays, [true, true, true, false, false, false, false]);
});

test("not posted yet today keeps yesterday's streak", () => {
  assert.equal(weeklyStreak(set("2026-12-07", "2026-12-08"), at("2026-12-09", "08:00")).currentStreak, 2);
});

test("a missed day starts the count again", () => {
  const kept = set("2026-12-07", "2026-12-08", "2026-12-10");
  assert.equal(weeklyStreak(kept, at("2026-12-10")).currentStreak, 1);
  assert.equal(weeklyStreak(kept, at("2026-12-12")).currentStreak, 0);
});

test("the number carries across weeks; only the week row starts fresh on Monday", () => {
  const lastWeek = set("2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06");
  const mon = weeklyStreak(lastWeek, at("2026-12-07", "09:00"));
  assert.equal(mon.currentStreak, 7);
  assert.deepEqual(mon.weekDays, [false, false, false, false, false, false, false]);
  lastWeek.add(day("2026-12-07"));
  const r = weeklyStreak(lastWeek, at("2026-12-07", "20:00"));
  assert.equal(r.currentStreak, 8);
  assert.deepEqual(r.weekDays, [true, false, false, false, false, false, false]);
});

test("Lagos midnight, not UTC: 23:30 UTC Sunday is already Monday in Lagos", () => {
  assert.equal(weeklyStreak(set(), Date.parse("2026-12-06T23:30:00Z")).todayIndex, 0);
  assert.equal(weeklyStreak(set(), Date.parse("2026-12-06T22:30:00Z")).todayIndex, 6);
  void D;
});
