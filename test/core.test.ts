import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { action, create, main, locales, blank } from "../lib/model";
import { ensureWrite, seal, unseal } from "../lib/auth";
import { prepare, publish } from "../lib/publish";
import sharp from "sharp";

Object.assign(process.env, {
  STUDIO_ORIGIN: "http://localhost:3213",
  STUDIO_TEAM_ID: randomUUID(),
  STUDIO_COOKIE_SECRET: randomBytes(40).toString("hex"),
  STUDIO_ENABLE_RELEASE: "false",
});
test("session is expiring, bound to purpose and team", async () => {
  const s = await seal("session", { sub: "sample" }, 30);
  assert.equal((await unseal("session", s)).sub, "sample");
  await assert.rejects(unseal("login", s));
  await assert.rejects(
    unseal("session", await seal("session", { sub: "sample" }, -1)),
  );
  process.env.STUDIO_TEAM_ID = randomUUID();
  await assert.rejects(unseal("session", s));
});
test("cross-site writes fail", () => {
  const headers = {
    "x-studio": "1",
    "content-type": "application/json",
    origin: "http://localhost:3213",
  };
  ensureWrite(new Request(headers.origin, { headers }));
  assert.throws(() =>
    ensureWrite(
      new Request(headers.origin, {
        headers: { ...headers, origin: "https://untrusted.invalid" },
      }),
    ),
  );
});
test("release requires human review and an enabled server", async () => {
  const base = {
    type: "publish",
    source: "test",
    live: null,
    latest: null,
    version: 1,
  };
  assert.equal(action.safeParse(base).success, false);
  assert.ok(action.safeParse({ ...base, reviewed: true }).success);
  await assert.rejects(
    publish(
      { actor: randomUUID(), team: randomUUID(), owner: false, name: "Test" },
      "test",
      1,
      null,
      null,
    ),
    { status: 403 },
  );
});
test("publication prepares only referenced images and leaves private notes out", async () => {
  const a = create("sample");
  await assert.rejects(prepare(a), { status: 422 });
  Object.assign(process.env, {
    STUDIO_REGION: "us-east-1",
    STUDIO_BUCKET: "sample",
  });
  const bytes = await sharp({
    create: { width: 1, height: 1, channels: 3, background: "red" },
  })
    .webp()
    .toBuffer();
  a.publishedAt = new Date().toISOString();
  a.notes = "private";
  a.plans = [
    { channel: "Blog", id: randomUUID(), note: "private assignment", at: null },
  ];
  a.assets.photo = a.assets.unused =
    "data:image/webp;base64," + bytes.toString("base64");
  a.localizations = locales.map((locale) => ({
    ...blank(locale),
    title: "A",
    summary: "B",
    bodyMarkdown: "![C](asset:photo)",
  }));
  const { b, uploads } = await prepare(a);
  assert.equal(uploads.length, 1);
  assert.ok(!("plans" in b) && !("notes" in b) && !("assets" in b));
  assert.match(b.localizations[0].bodyMarkdown, /amazonaws.com/);
  assert.match(main(a).bodyMarkdown, /asset:photo/);
});
