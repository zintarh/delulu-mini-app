import { test } from "node:test";
import assert from "node:assert/strict";
import { tagAppLinks } from "./mailer";
test("tags app links only", () => {
  assert.equal(tagAppLinks('<a href="https://www.staydelulu.xyz/bingo/x">a</a>'), '<a href="https://www.staydelulu.xyz/bingo/x?from=email">a</a>');
  assert.equal(tagAppLinks('<a href="https://staydelulu.xyz/?ref=1#top">a</a>'), '<a href="https://staydelulu.xyz/?ref=1&from=email#top">a</a>');
  assert.equal(tagAppLinks('<a href="https://twitter.com/x">a</a>'), '<a href="https://twitter.com/x">a</a>');
  assert.equal(tagAppLinks('<a href="https://www.staydelulu.xyz/a?from=x">a</a>'), '<a href="https://www.staydelulu.xyz/a?from=x">a</a>');
});
