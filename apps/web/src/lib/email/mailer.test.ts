import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAddress, sendEmail } from "./mailer";

test("parseAddress reads 'Name <email>' and bare emails", () => {
  assert.deepEqual(parseAddress("Zintarh at Delulu <zintarh@staydelulu.xyz>"), { name: "Zintarh at Delulu", email: "zintarh@staydelulu.xyz" });
  assert.deepEqual(parseAddress('"Lulu" <a@b.co>'), { name: "Lulu", email: "a@b.co" });
  assert.deepEqual(parseAddress("a@b.co"), { email: "a@b.co" });
  assert.deepEqual(parseAddress("<a@b.co>"), { email: "a@b.co" });
});

test("Brevo first; Resend only when Brevo fails", async () => {
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  process.env.BREVO_API_KEY = "b";
  delete process.env.RESEND_API_KEY;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push(String(url));
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.sender, { name: "Lulu", email: "l@staydelulu.xyz" });
    assert.deepEqual(body.to, [{ email: "x@y.z" }]);
    return new Response(JSON.stringify({ messageId: "m1" }), { status: 201 });
  }) as typeof fetch;
  const ok = await sendEmail({ from: "Lulu <l@staydelulu.xyz>", to: "x@y.z", subject: "hi", html: "<b>hi</b>" });
  assert.deepEqual(ok, { data: { id: "m1" }, error: null });
  globalThis.fetch = (async () => new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), { status: 401 })) as unknown as typeof fetch;
  const bad = await sendEmail({ from: "a@b.co", to: "x@y.z", subject: "hi", text: "hi" });
  assert.equal(bad.error?.name, "brevo_unauthorized"); // no Resend key → Brevo's error comes back
  delete process.env.BREVO_API_KEY;
  const none = await sendEmail({ from: "a@b.co", to: "x@y.z", subject: "hi", text: "hi" });
  assert.equal(none.error?.name, "not_configured");
  globalThis.fetch = realFetch;
  assert.equal(calls.length, 1);
});
