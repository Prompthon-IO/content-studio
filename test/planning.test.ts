import assert from "node:assert/strict";
import { test } from "node:test";
import { article, create, plans } from "../lib/model";
import { arrange, completed, utcInput, localInput } from "../lib/planning";

test("older blog bundles default to no channel assignments", () => {
  const { plans: oldPlans, ...legacy } = create("older");
  assert.deepEqual(article.parse(legacy).plans, oldPlans);
});
test("one plan per channel and unique IDs with strict UTC dates", () => {
  const [a] = arrange([], "Blog", true);
  assert.equal(plans.safeParse([a, { ...a, channel: "X" }]).success, false);
  assert.equal(
    plans.safeParse([a, { ...a, id: crypto.randomUUID() }]).success,
    false,
  );
  assert.equal(
    plans.safeParse([{ ...a, at: "2027-01-02T10:00" }]).success,
    false,
  );
  assert.equal(plans.safeParse([{ ...a, channel: "unknown" }]).success, false);
  assert.deepEqual(arrange([a], "Blog", false), []);
});
test("a release stays completed across edits but a new plan has a new identity", () => {
  const entries = arrange(arrange([], "Blog", true), "X", true);
  const releases = [
    {
      planId: entries[0].id,
      channel: "Blog" as const,
      version: 1,
      created: "2026-01-01",
      url: "https://example.org/",
    },
  ];
  assert.ok(completed(entries[0], releases));
  assert.equal(completed(entries[1], releases), undefined);
  const next = arrange(entries, "Blog", true);
  assert.equal(completed(next[1], releases), undefined);
  assert.equal(next[0].id, entries[1].id);
});
test("wall time round trips through UTC across seasons", () => {
  for (const time of ["2027-01-04T09:45", "2027-07-04T09:45", ""])
    assert.equal(localInput(utcInput(time)), time);
  assert.throws(() => utcInput("2027-02-30T08:30"));
});
