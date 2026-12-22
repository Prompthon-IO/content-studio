import assert from "node:assert/strict";
import { test } from "node:test";
import { channels } from "../lib/model";
import { defaultProfiles, settings, settingUpdate } from "../lib/channels";
import { arrange, localInput } from "../lib/planning";

test("all channels have independent enabled defaults with editable guidance", () => {
  const profiles = defaultProfiles();
  assert.deepEqual(Object.keys(profiles), channels);
  for (const channel of channels) {
    const profile = profiles[channel];
    assert.ok(profile.data.enabled && profile.data.checklist);
    assert.ok(settingUpdate.safeParse({ channel, ...profile }).success);
  }
  profiles.Blog.data.note = "one";
  assert.equal(profiles.X.data.note, "");
});
test("channel settings reject unsupported fields, credential URLs and invalid times", () => {
  const data = defaultProfiles().Blog.data;
  for (const url of [
    "javascript:alert(1)",
    "http://example.org",
    "https://login:secret@example.org",
    "https://example.org/?code=secret",
    "https://example.org/#secret",
  ]) {
    assert.ok(!settings.safeParse({ ...data, url }).success);
  }
  for (const patch of [
    { token: "secret" },
    { time: "24:00" },
    { note: "a".repeat(301) },
  ]) {
    assert.ok(!settings.safeParse({ ...data, ...patch }).success);
  }
  assert.ok(
    settings.safeParse({ ...data, url: "https://example.org/studio" }).success,
  );
});
test("only new plans inherit a local time and note; paused channels can be removed", () => {
  const cfg = {
    ...defaultProfiles().X.data,
    time: "09:30",
    note: "Check images",
  };
  const initial = arrange([], "X", true, cfg, new Date(2027, 0, 1, 10, 0));
  assert.equal(localInput(initial[0].at), "2027-01-02T09:30");
  cfg.note = "New";
  const next = arrange(initial, "X", true, cfg, new Date(2027, 0, 1, 9, 0));
  assert.equal(localInput(next[0].at), "2027-01-01T09:30");
  assert.equal(initial[0].note, "Check images");
  assert.equal(next[0].note, "New");
  cfg.enabled = false;
  assert.deepEqual(arrange(initial, "X", true, cfg), initial);
  assert.deepEqual(arrange(initial, "X", false, cfg), []);
});
