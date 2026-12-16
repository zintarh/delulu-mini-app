import test from "node:test";
import assert from "node:assert/strict";
import { maskAccount, normalize, validate, sameAccountName, entryHasWallet } from "./rules";

const good = {
  fullName: "Ada  Obi ",
  username: "@ada_obi",
  walletAddress: " 0x9D8A7A866AF0EEE89B45ABBB4F1BC9C3698B33E4 ",
  accountNumber: "0123 456-789",
  bank: "Zenith Bank",
  accountName: "Ada Obi",
};

test("a complete entry is valid after tidying", () => {
  const v = normalize(good);
  assert.equal(v.fullName, "Ada Obi");
  assert.equal(v.accountNumber, "0123456789");
  assert.deepEqual(validate(v), {});
});

test("every empty field has its own message", () => {
  const e = validate(normalize({}));
  assert.deepEqual(Object.keys(e).sort(), ["accountName", "accountNumber", "bank", "fullName", "username", "walletAddress"]);
});

test("account number must be 10 real digits", () => {
  const err = (n: string) => validate(normalize({ ...good, accountNumber: n })).accountNumber;
  assert.match(err("12345")!, /10 digits/);
  assert.match(err("01234abc89")!, /numbers only/);
  assert.match(err("0000000000")!, /real/);
  assert.equal(err("0123456789"), undefined);
});

test("names need letters and two words", () => {
  const err = (n: string) => validate(normalize({ ...good, fullName: n })).fullName;
  assert.match(err("Ada")!, /two names/);
  assert.match(err("Ada 123")!, /letters/);
  assert.equal(err("Ada-Mary O'Neil"), undefined);
});

test("bank must come from the list", () => {
  assert.match(validate(normalize({ ...good, bank: "My Bank" })).bank!, /list/);
});

test("account names match ignoring case and spacing", () => {
  assert.equal(sameAccountName("ADA  obi", " Ada Obi"), true);
  assert.equal(sameAccountName("Ada Obi", "Ada Obii"), false);
});

test("an entry has a wallet from its column or the old address form", () => {
  assert.equal(entryHasWallet({ wallet_address: "0x" + "a".repeat(40) }), true);
  assert.equal(entryHasWallet({ address: "0x" + "a".repeat(40) + " @ada" }), true);
  assert.equal(entryHasWallet({ address: "12 Allen Avenue, Ikeja" }), false);
});

test("wallet and username are tidied and checked", () => {
  const v = normalize(good);
  assert.equal(v.username, "ada_obi");
  assert.equal(v.walletAddress, "0x9d8a7a866af0eee89b45abbb4f1bc9c3698b33e4");
  assert.match(validate(normalize({ ...good, walletAddress: "0x123" })).walletAddress!, /42 characters/);
  assert.match(validate(normalize({ ...good, walletAddress: "0x" + "0".repeat(40) })).walletAddress!, /own/);
  assert.match(validate(normalize({ ...good, username: "ada obi" })).username!, /Letters/);
});

test("public list shows only the last 4 digits", () => {
  assert.equal(maskAccount("0123456789"), "••••••6789");
});
