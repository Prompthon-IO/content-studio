import assert from "node:assert/strict";
import { test } from "node:test";
import { archive, statistics } from "../lib/statistics";
import { action, plans, kind, type Entry } from "../lib/model";
import {
  accounts,
  defaultProfiles,
  defaults,
  settingUpdate,
  guide,
} from "../lib/channels";
import { arrange } from "../lib/planning";

const extra = `微信公众号:${crypto.randomUUID()}` as const;
const guideData = { ...defaults(extra).data, account: "另一个公众号" };
test("stable account keys, defaults and separate schedules for one platform", () => {
  const profiles = defaultProfiles();
  assert.equal(kind(extra), "微信公众号");
  assert.ok(
    !settingUpdate.safeParse({ channel: extra, ...defaults(extra) }).success,
  );
  const update = settingUpdate.parse({
    channel: extra,
    version: 0,
    data: guideData,
  });
  profiles[extra] = { version: 1, data: update.data };
  assert.equal(accounts(profiles).length, 8);
  assert.ok(guide(extra, guideData).portal.includes("mp.weixin.qq.com"));
  const pair = arrange(arrange([], "微信公众号", true), extra, true);
  assert.equal(plans.parse(pair).length, 2);
  assert.equal(arrange(pair, extra, false)[0].channel, "微信公众号");
  assert.equal(arrange(pair, "微信公众号", false)[0].channel, extra);
  assert.ok(!plans.safeParse([{ ...pair[0], channel: "X:unknown" }]).success);
});
test("only the built-in Blog uses the official publishing operation", () => {
  const payload = {
    type: "receipt",
    source: "test",
    version: 1,
    url: "https://example.org/",
  };
  assert.ok(!action.safeParse({ ...payload, channel: "Blog" }).success);
  assert.ok(
    action.safeParse({ ...payload, channel: "Blog:" + crypto.randomUUID() })
      .success,
  );
  assert.ok(action.safeParse({ ...payload, channel: extra }).success);
});
test("statistics deduplicate versions, local links, multiple languages and cross-posts", () => {
  const profiles = defaultProfiles();
  profiles[extra] = { version: 1, data: guideData };
  const pair = arrange(arrange([], "微信公众号", true), extra, true);
  const item: Entry = {
    source: "sample",
    slug: "sample",
    title: "Demo",
    version: 2,
    updated: "",
    latest: null,
    live: "id",
    plans: pair,
    releases: [1, 2].map((version) => ({
      channel: "微信公众号",
      planId: pair[0].id,
      url: "https://example.org/" + version,
      created: "2026-10-15",
      version,
    })),
  };
  const record = {
    source: item.source,
    title: item.title,
    channel: "Blog",
    url: "https://example.org/en/sample",
    verified: "2026-11-01T00:00:00Z",
  };
  const report = statistics([item], profiles, archive.parse([record, record]));
  assert.equal(report.published, 1);
  assert.equal(report.waiting, 1);
  assert.equal(
    report.rows.find((x) => x.id === "Blog")!.published.get(item.source)!.links
      .size,
    2,
  );
  assert.equal(
    report.rows.find((x) => x.id === "微信公众号")!.published.size,
    1,
  );
  assert.equal(report.rows.find((x) => x.id === "微信公众号")!.waiting.size, 0);
  assert.equal(report.rows.find((x) => x.id === extra)!.waiting.size, 1);
  assert.ok(
    !archive.safeParse([{ ...record, url: "javascript:alert(1)" }]).success,
  );
});
