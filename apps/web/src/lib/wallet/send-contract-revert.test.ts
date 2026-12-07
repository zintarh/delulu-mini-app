import { test } from "node:test";
import assert from "node:assert/strict";
import { humanRevertMessage, friendlyTxError } from "@/lib/wallet/send-contract";

test("Uniswap Error(string) codes become a sentence, never Error.", () => {
  assert.equal(
    humanRevertMessage("Error", "STF"),
    "Not enough of that token in your wallet. Pick a token you hold, or enter a smaller amount.",
  );
  assert.equal(
    humanRevertMessage("Error", "Too little received"),
    "The G$ price moved. Try a smaller amount.",
  );
  assert.equal(
    humanRevertMessage("Error", "Too much requested"),
    "The G$ price moved. Try a smaller amount.",
  );
  assert.equal(
    humanRevertMessage("Error", "SPL"),
    "That swap couldn't complete. Try a different token or a smaller amount.",
  );
  assert.equal(humanRevertMessage("Error", null), null);
  assert.equal(humanRevertMessage("Error", ""), null);
  assert.equal(humanRevertMessage("Error", "Error"), null);
});

test("friendlyTxError never shows Error. or a viem dump", () => {
  assert.equal(friendlyTxError(new Error("Error.")).message, "The transaction didn't go through. Please try again.");
  assert.equal(friendlyTxError(new Error("Error")).message, "The transaction didn't go through. Please try again.");
  assert.equal(
    friendlyTxError(new Error('The contract function "exactInputSingle" reverted.')).message,
    "The transaction didn't go through. Please try again.",
  );
  assert.equal(friendlyTxError(new Error("User rejected the request.")).message, "You cancelled. Nothing was taken.");
});
