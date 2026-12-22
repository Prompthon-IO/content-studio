import { Failure, pool, type Person } from "./db";
import {
  article,
  kind,
  plans,
  main,
  type Entry,
  type Draft,
  type Article,
} from "./model";
const blog = () => pool("STUDIO_BLOG_READER_URL");
const selection = `SELECT a.source_key AS source,a.slug,a.published_revision_id AS live,r.id AS latest,
 r.created_at AS updated,r.payload_json AS data FROM public.community_blog_articles a
 JOIN LATERAL(SELECT id,created_at,payload_json FROM public.community_blog_article_revisions
 WHERE article_id=a.id AND state in ('published','draft','ready') ORDER BY revision_number DESC LIMIT 1) r ON true
 WHERE a.status IN ('published','draft') AND a.kind='editorial'`;
export async function snapshot(key: string) {
  const result = await blog().query(selection + " AND a.source_key=$1", [key]);
  return result.rows[0] as
    | {
        source: string;
        slug: string;
        live: string | null;
        latest: string;
        updated: Date;
        data: Article;
      }
    | undefined;
}
export async function library(user: Person) {
  const [site, versions, receipts] = await Promise.all([
    blog().query(
      `SELECT source,slug,live,latest,updated,data->'localizations' AS loc,data->>'sourceLocale' AS lang FROM (${selection}) current_blog`,
    ),
    pool().query(
      `SELECT DISTINCT ON(source) source,version,created AS updated,payload->>'slug' AS slug,payload->'plans' AS plans,payload->'localizations' AS loc,payload->>'sourceLocale' AS lang FROM studio.versions WHERE team=$1 ORDER BY source,version DESC`,
      [user.team],
    ),
    pool().query(
      `SELECT r.source,r.version,r.channel,r.url,r.created,
 (SELECT item->>'id' FROM jsonb_array_elements(v.payload->'plans') item WHERE item->>'channel'=r.channel LIMIT 1) AS plan_id
 FROM studio.releases r JOIN studio.versions v USING(team,source,version)
 WHERE r.team=$1 ORDER BY r.created DESC`,
      [user.team],
    ),
  ]);
  const entries = new Map<string, Entry>();
  for (const r of [...site.rows, ...versions.rows]) {
    const prev = entries.get(r.source);
    entries.set(r.source, {
      source: r.source,
      slug: r.slug,
      title:
        r.loc.find((l: { locale: string }) => l.locale === r.lang)?.title ||
        r.slug,
      live: prev?.live ?? r.live ?? null,
      latest: prev?.latest ?? r.latest ?? null,
      updated: r.updated.toISOString(),
      version: r.version ?? 0,
      plans: plans.parse(r.plans ?? []),
      releases: [],
    });
  }
  for (const r of receipts.rows)
    entries.get(r.source)?.releases.push({
      version: r.version,
      channel: r.channel,
      planId: r.plan_id,
      url: r.url,
      created: r.created.toISOString(),
    });
  return [...entries.values()].sort((a, b) =>
    b.updated.localeCompare(a.updated),
  );
}
export async function read(user: Person, source: string): Promise<Draft> {
  const [site, version] = await Promise.all([
    snapshot(source),
    pool().query(
      "SELECT v.version,v.payload,v.created,coalesce(r.remote_id::uuid,v.blog_base) AS base FROM studio.versions v LEFT JOIN studio.releases r ON r.team=v.team AND r.source=v.source AND r.version=v.version AND r.channel='Blog' WHERE v.team=$1 AND v.source=$2 ORDER BY v.version DESC LIMIT 1",
      [user.team, source],
    ),
  ]);
  const v = version.rows[0];
  if (!v && !site) throw new Failure(404, "找不到此稿件");
  return {
    diverged: !!v && v.base !== (site?.latest ?? null),
    data: article.parse(v?.payload ?? site?.data),
    version: v?.version ?? 0,
    updated: (v?.created ?? site?.updated).toISOString(),
    live: site?.live ?? null,
    latest: site?.latest ?? null,
  };
}
export async function sync(
  person: Person,
  data: Article,
  version: number,
  latest: string | null,
) {
  if (!main(data).title.trim() || !main(data).bodyMarkdown.trim())
    throw new Failure(422, "请先补全主稿标题和正文");
  const site = await snapshot(data.sourceKey);
  if ((site?.latest ?? null) !== latest || (site && site.slug !== data.slug))
    throw new Failure(409, "官网版本已经变更，请对照后再同步");
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      person.team + data.sourceKey,
    ]);
    const {
      rows: [row],
    } = await c.query(
      "SELECT version,payload->'plans' AS plans,payload=$3::jsonb AND blog_base IS NOT DISTINCT FROM $4::uuid AS same,payload->>'slug' AS slug FROM studio.versions WHERE team=$1 AND source=$2 ORDER BY version DESC LIMIT 1",
      [person.team, data.sourceKey, data, latest],
    );
    if (row?.same) {
      await c.query("COMMIT");
      return row.version as number;
    }
    if ((row?.version ?? 0) !== version || (row && row.slug !== data.slug))
      throw new Failure(409, "团队已有新版本，本机稿已保留，请对照后再同步");
    const previous = plans.parse(row?.plans ?? []);
    const additions = data.plans.filter(
      (p) =>
        !previous.some((old) => old.id === p.id && old.channel === p.channel),
    );
    if (additions.length) {
      const { rows } = await c.query(
        `SELECT DISTINCT ON(channel) channel,data->>'enabled' AS enabled FROM studio.channel_settings
          WHERE team=$1 AND channel=ANY($2::text[]) ORDER BY channel,version DESC`,
        [person.team, additions.map((p) => p.channel)],
      );
      const paused = additions.find(({ channel }) => {
        const match = rows.find((r) => r.channel === channel);
        return match ? match.enabled !== "true" : kind(channel) !== channel;
      });
      if (paused)
        throw new Failure(
          409,
          kind(paused.channel) +
            " 账号已暂停或不存在，请取消新增安排或检查渠道管理",
        );
    }
    await c.query(
      "INSERT INTO studio.versions(team,source,version,payload,author,blog_base) VALUES($1,$2,$3,$4,$5,$6)",
      [person.team, data.sourceKey, version + 1, data, person.actor, latest],
    );
    await c.query("COMMIT");
    return version + 1;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function receipt(
  user: Person,
  source: string,
  version: number,
  channel: string,
  remote: string,
  url: string,
) {
  const result = await pool().query(
    `INSERT INTO studio.releases(team,source,version,channel,remote_id,url,author)
 SELECT team,source,version,$4,$5,$6,$7 FROM studio.versions WHERE team=$1 AND source=$2 AND version=$3
 ON CONFLICT DO NOTHING RETURNING version`,
    [user.team, source, version, channel, remote, url, user.actor],
  );
  if (!result.rowCount) {
    const existing = await pool().query(
      "SELECT 1 FROM studio.releases WHERE team=$1 AND source=$2 AND version=$3 AND channel=$4 AND remote_id=$5",
      [user.team, source, version, channel, remote],
    );
    if (!existing.rowCount)
      throw new Failure(409, "版本不存在或该渠道已有不同记录");
  }
}
