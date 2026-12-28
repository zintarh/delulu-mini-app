import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyActions, consecutiveStreak, rankCombined, rankBoard, type MovementAction } from "@/lib/movement/score";

// Day numbers are written as in round 1 (5 = the first day); here day 5 is 1 Jan 2027, inside round 3.
const at = (day: number, hour = 12) => Date.parse(`2027-01-${String(day - 4).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00+01:00`);

function boost(wallet: string, amount: number, day: number, n = 0, hour = 12, card = "card-1"): MovementAction {
  return { kind: "boost", wallet, counterparty: null, cardId: card, amount, atMs: at(day, hour), tx: `0x${wallet}${card}${day}${n}`, logIndex: n };
}

function cheer(wallet: string, to: string, amount: number, day: number, n = 0): MovementAction {
  return { kind: "cheer", wallet, counterparty: to, cardId: null, amount, atMs: at(day), tx: `0xc${wallet}${to}${day}${n}`, logIndex: n };
}

test("no limit: every top-up of 100 G$ or more counts, on one card or many", () => {
  const actions: MovementAction[] = [];
  for (let i = 0; i < 12; i++) actions.push(boost("0xA", 100, 5, i, 8 + i));
  actions.push(boost("0xA", 500, 5, 0, 9, "card-2"));
  const classified = classifyActions(actions);
  assert.ok(classified.every((a) => a.counted));
  assert.equal(rankBoard(classified, "boost")[0].g, 1_700);
});

test("a boost under 100 G$ does not count", () => {
  const [row] = classifyActions([boost("0xA", 99.9, 5)]);
  assert.equal(row.counted, false);
  assert.equal(row.reason, "under_min");
});

test("cheers between two people count for both, a self cheer does not, and there is no daily cap", () => {
  const actions = [
    cheer("0xA", "0xB", 500, 5, 0),
    cheer("0xB", "0xA", 800, 5, 1),
    cheer("0xA", "0xA", 5_000, 5, 2),
    cheer("0xA", "0xC", 500, 5, 3),
    cheer("0xA", "0xC", 500, 5, 4),
    cheer("0xA", "0xC", 99, 5, 5),
  ];
  const classified = classifyActions(actions);
  const board = rankBoard(classified, "cheer");
  const a = board.find((r) => r.wallet === "0xa");
  const b = board.find((r) => r.wallet === "0xb");
  assert.equal(a?.count, 3);
  assert.equal(a?.g, 1_500);
  assert.equal(b?.count, 1);
  assert.equal(classified.find((c) => c.amount === 5_000)?.reason, "self_cheer");
  assert.equal(board[0].wallet, "0xa");
});

test("overall rank is accumulated G$ from top-ups plus cheers, then times if G$ ties", () => {
  const classified = classifyActions([
    boost("0xA", 500, 5, 0),
    boost("0xA", 500, 5, 1),
    cheer("0xA", "0xC", 500, 5, 2),
    boost("0xB", 2_000, 5, 0),
    boost("0xB", 2_000, 5, 1),
    cheer("0xB", "0xC", 2_000, 6, 2),
  ]);
  const board = rankCombined(classified);
  assert.equal(board[0].wallet, "0xb");
  assert.equal(board[0].g, 6_000);
  assert.equal(board[0].boostG, 4_000);
  assert.equal(board[0].cheerG, 2_000);
  assert.equal(board[0].count, 3);
  assert.equal(board[1].wallet, "0xa");
  assert.equal(board[1].g, 1_500);
  assert.equal(board[0].boosts, 2);
  assert.equal(board[0].cheers, 1);
});

test("streak is days in a row — a one-day dump is 1, a skip puts the flame out", () => {
  const noon = (day: number) => at(day, 12);
  assert.equal(consecutiveStreak(["2027-01-01"], noon(5)), 1);
  assert.equal(consecutiveStreak(["2027-01-01", "2027-01-02"], noon(6)), 2);
  assert.equal(consecutiveStreak(["2027-01-01", "2027-01-02", "2027-01-03"], noon(7)), 3);
  // Missed today, but today is still open: yesterday still counts.
  assert.equal(consecutiveStreak(["2027-01-01", "2027-01-02"], noon(7)), 2);
  // Missed a day in the middle, only today counts.
  assert.equal(consecutiveStreak(["2027-01-01", "2027-01-03"], noon(7)), 1);
  // Week over and they skipped the last day: flame is out.
  assert.equal(consecutiveStreak(["2027-01-08", "2027-01-09", "2027-01-10"], Date.parse("2027-01-12T00:00:00+01:00")), 0);
});

test("board streak counts a ranking boost or cheer that day", () => {
  const classified = classifyActions([
    boost("0xA", 500, 5, 0),
    cheer("0xA", "0xC", 500, 6, 1),
    boost("0xB", 9_000, 5, 0),
  ]);
  const board = rankCombined(classified, at(6));
  const a = board.find((r) => r.wallet === "0xa");
  const b = board.find((r) => r.wallet === "0xb");
  assert.equal(a?.streak, 2);
  assert.equal(b?.streak, 1);
});

test("one 2,500 G$ cheer ranks above three 500 G$ cheers, and G$ adds up", () => {
  const classified = classifyActions([
    cheer("0xA", "0xC", 500, 5, 0),
    cheer("0xA", "0xD", 500, 5, 1),
    cheer("0xA", "0xE", 500, 5, 2),
    cheer("0xB", "0xC", 2_500, 5, 0),
  ]);
  const board = rankBoard(classified, "cheer");
  assert.equal(board[0].wallet, "0xb");
  assert.equal(board[0].g, 2_500);
  assert.equal(board[0].cheers, 1);
  assert.equal(board[1].wallet, "0xa");
  assert.equal(board[1].g, 1_500);
  assert.equal(board[1].cheers, 3);
});
