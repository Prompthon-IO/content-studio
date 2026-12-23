import {
  loadProfiles,
  saveProfile,
  requireEnabled,
} from "../lib/channel-store";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { pool, member } from "../lib/db";
import { create, main } from "../lib/model";
import {
  sync,
  read,
  library,
  receipt,
  versionHistory,
  readVersion,
} from "../lib/store";
import { publish } from "../lib/publish";
const url = process.env.STUDIO_TEST_URL;
test(
  "isolated database: team, versions, website and channels",
  { skip: !url },
  async () => {
    const target = new URL(url!);
    assert.ok(
      ["localhost", "127.0.0.1"].includes(target.hostname) &&
        target.pathname === "/studio_test",
    );
    const actor = randomUUID(),
      team = randomUUID(),
      owner = randomUUID();
    Object.assign(process.env, {
      STUDIO_DATABASE_URL: url,
      STUDIO_BLOG_READER_URL: url,
      STUDIO_TEAM_READER_URL: url,
      STUDIO_TEAM_ID: team,
    });
    const db = pool();
    await db.query(`
 CREATE TABLE public."user"(actor_id uuid,clerk_id text);
 CREATE TABLE actor(id uuid,nature text);
 CREATE TABLE team(id uuid,name text,owner_actor_id uuid);
 CREATE TABLE team_member_role(team_id uuid,member_actor_id uuid);
 CREATE TABLE community_team_profiles(team_id uuid,status text);
 CREATE TABLE community_team_membership_roles(team_id uuid,actor_id uuid,active boolean);
 CREATE TABLE community_blog_articles(id uuid,source_key text,slug text,published_revision_id uuid,status text,kind text);
 CREATE TABLE community_blog_article_revisions(id uuid,article_id uuid,created_at timestamptz default now(),payload_json jsonb,state text,revision_number int);
 INSERT INTO public."user" VALUES ('${actor}','sample'),('${owner}','owner');
 INSERT INTO actor VALUES ('${actor}','human'),('${owner}','human');
 INSERT INTO team VALUES ('${team}','Demo Team','${owner}');
 INSERT INTO community_team_profiles VALUES ('${team}','active');
 `);
    await db.query(readFileSync("scripts/schema.sql", "utf8"));
    await assert.rejects(member("sample"), { status: 403 });
    const second = await member("owner");
    assert.ok(second.owner);
    await db.query("INSERT INTO team_member_role VALUES($1,$2)", [team, actor]);
    const user = await member("sample");
    await db.query(
      "INSERT INTO community_team_membership_roles VALUES($1,$2,false)",
      [team, actor],
    );
    await assert.rejects(member("sample"), { status: 403 });
    await db.query("UPDATE community_team_membership_roles SET active=true");
    const a = create("local"),
      source = a.sourceKey;
    Object.assign(main(a), { title: "Test", bodyMarkdown: "Testing" });
    assert.equal(await sync(user, a, 0, null), 1);
    assert.equal(await sync(second, a, 0, null), 1);
    // The existing read-only role may not have access to Community profiles yet.
    assert.equal(
      (await versionHistory(user, source))[0].author,
      "成员 " + actor.slice(0, 8),
    );
    await db.query(`
      CREATE TABLE community_actor_profiles(actor_id uuid PRIMARY KEY, avatar_url text);
      CREATE FUNCTION community_team_actor_display_name(t uuid, a uuid)
      RETURNS text LANGUAGE sql STABLE AS $$
        SELECT CASE WHEN t = '${team}' THEN
          CASE a WHEN '${actor}' THEN '周宁' WHEN '${owner}' THEN '林杉' END
        END
      $$;
    `);
    await db.query(
      "INSERT INTO community_actor_profiles VALUES($1,$2),($3,$4)",
      [
        actor,
        "https://img.clerk.com/demo-avatar",
        owner,
        "https://untrusted.invalid/avatar",
      ],
    );
    a.notes = "Test note";
    a.plans = [{ channel: "X", id: randomUUID(), note: "Private", at: null }];
    await assert.rejects(sync(user, a, 0, null), { status: 409 });
    assert.equal(await sync(second, a, 1, null), 2);
    await receipt(user, source, 2, "X", "example", "https://example.org");
    const catalog = await library(user);
    const entry = catalog.items[0];
    assert.equal(catalog.viewerName, "周宁");
    assert.equal(catalog.viewerAvatarUrl, "https://img.clerk.com/demo-avatar");
    assert.equal(entry.contributors?.creator, "周宁");
    assert.equal(entry.contributors?.editor, "林杉");
    assert.equal(entry.contributors?.creatorAvatarUrl, catalog.viewerAvatarUrl);
    assert.equal(entry.contributors?.editorAvatarUrl, null);
    const versions = await versionHistory(user, source);
    assert.deepEqual(
      versions.map((v) => [v.version, v.author]),
      [
        [2, "林杉"],
        [1, "周宁"],
      ],
    );
    assert.equal(versions[0].created, entry.updated);
    assert.equal(versions[1].created, entry.contributors?.created);
    assert.equal(versions[1].avatarUrl, catalog.viewerAvatarUrl);
    assert.equal(versions[0].avatarUrl, null);
    assert.deepEqual(Object.keys(versions[0]).sort(), [
      "author",
      "avatarUrl",
      "created",
      "version",
    ]);
    assert.equal((await readVersion(user, source, 1)).notes, "");
    assert.equal((await readVersion(user, source, 2)).notes, "Test note");
    assert.equal((await readVersion(user, source, 2)).authorName, "Prompthon");
    const otherTeam = { ...user, team: randomUUID() };
    assert.deepEqual(await versionHistory(otherTeam, source), []);
    assert.deepEqual(await versionHistory(user, "missing"), []);
    await assert.rejects(readVersion(otherTeam, source, 1), { status: 404 });
    await assert.rejects(readVersion(user, source, 3), { status: 404 });
    assert.equal(entry.releases.length, 1);
    assert.equal(entry.releases[0].planId, a.plans[0].id);
    assert.deepEqual(entry.plans, a.plans);
    assert.equal((await library(otherTeam)).items.length, 0);
    const initial = (await loadProfiles(user)).X;
    const paused = {
      channel: "X" as const,
      version: 0,
      data: { ...initial.data, enabled: false, owner: "Sam" },
    };
    await saveProfile(user, paused);
    await assert.rejects(saveProfile(user, paused), { status: 409 });
    await assert.rejects(saveProfile(user, { ...paused, version: 5 }), {
      status: 409,
    });
    await assert.rejects(requireEnabled(user, "X"), { status: 409 });
    assert.deepEqual(
      (await loadProfiles({ ...user, team: randomUUID() })).X,
      initial,
    );
    assert.equal(
      (await loadProfiles(await member("owner"))).X.data.owner,
      "Sam",
    );
    const another = { ...a, plans: [{ ...a.plans[0], id: randomUUID() }] };
    await assert.rejects(sync(user, another, 2, null), { status: 409 });
    assert.equal((await library(user)).items[0].releases.length, 1);
    const id = randomUUID(),
      rev = randomUUID();
    await db.query(
      "INSERT INTO community_blog_articles VALUES($1,$2,$3,$4,'published','editorial')",
      [id, source, a.slug, rev],
    );
    await db.query(
      "INSERT INTO community_blog_article_revisions(id,article_id,payload_json,state,revision_number) VALUES($1,$2,$3,'published',1)",
      [rev, id, a],
    );
    assert.ok((await read(user, source)).diverged);
    await assert.rejects(sync(user, a, 2, null), { status: 409 });
    assert.equal(await sync(user, a, 2, rev), 3);
    assert.ok(!(await read(user, source)).diverged);
    assert.equal((await library(user)).items[0].live, rev);
    await saveProfile(user, { channel: "X", version: 1, data: initial.data });
    await requireEnabled(user, "X");
    const secondary = `X:${randomUUID()}` as const;
    const two = {
      ...a,
      plans: [
        ...a.plans,
        { ...a.plans[0], id: randomUUID(), channel: secondary },
      ],
    };
    await assert.rejects(sync(user, two, 3, rev), { status: 409 });
    await saveProfile(user, {
      channel: secondary,
      version: 0,
      data: { ...initial.data, account: "Other" },
    });
    await requireEnabled(user, secondary);
    await assert.rejects(
      requireEnabled({ ...user, team: randomUUID() }, secondary),
      { status: 409 },
    );
    assert.equal(await sync(user, two, 3, rev), 4);
    await receipt(user, source, 4, "X", "first", "https://example.org/first");
    await receipt(
      user,
      source,
      4,
      secondary,
      "second",
      "https://example.org/second",
    );
    const history = (await library(user)).items[0].releases.filter(
      (x) => x.version === 4,
    );
    assert.equal(history.length, 2);
    for (const plan of two.plans)
      assert.equal(
        history.find((x) => x.channel === plan.channel)?.planId,
        plan.id,
      );
    const original = global.fetch;
    try {
      const b = create("ready");
      b.publishedAt = new Date().toISOString();
      b.localizations = (["zh-Hans", "en", "pt-BR"] as const).map((locale) => ({
        ...main(a),
        locale,
        summary: "demo",
      }));
      await sync(user, b, 0, null);
      const mock = {
        articleId: randomUUID(),
        revisionId: randomUUID(),
        payloadSha256: "a".repeat(64),
        sourceSha256: "b".repeat(64),
      };
      const calls: string[] = [];
      global.fetch = async (input, init) => {
        calls.push(String(input));
        const body = JSON.parse(String(init?.body));
        if (calls.length === 2)
          assert.equal(
            body.localizations[1].translatedFromSourceSha256,
            mock.sourceSha256,
          );
        if (calls.length === 4) assert.equal(body.reviews.length, 3);
        if (calls.length === 5)
          assert.equal(body.expectedPublishedRevisionId, null);
        return Response.json({ data: mock });
      };
      Object.assign(process.env, {
        STUDIO_ENABLE_RELEASE: "true",
        STUDIO_BLOG_TOKEN: "fixture",
      });
      await publish(user, b.sourceKey, 1, null, null);
      assert.equal(calls.length, 5);
      assert.equal(
        (await library(user)).items.find((i) => i.source === b.sourceKey)
          ?.releases[0].channel,
        "Blog",
      );
    } finally {
      global.fetch = original;
      process.env.STUDIO_ENABLE_RELEASE = "false";
    }
  },
);
