import test from "node:test";
import assert from "node:assert/strict";
import { maskAccount, normalize, validate } from "./rules";

const good = {
  fullName: "Ada  Obi ",
  address: "12 Allen Avenue, Ikeja, Lagos",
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
  assert.deepEqual(Object.keys(e).sort(), ["accountName", "accountNumber", "address", "bank", "fullName"]);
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

test("address needs some detail", () => {
  assert.match(validate(normalize({ ...good, address: "Lagos" })).address!, /street/);
  assert.match(validate(normalize({ ...good, address: "1234567890123" })).address!, /real/);
});

test("public list shows only the last 4 digits", () => {
  assert.equal(maskAccount("0123456789"), "••••••6789");
});
