import { Pool } from "pg";
import { z } from "zod";
export function setting(key: string) {
  const v = process.env[key]?.trim();
  if (!v) throw new Error("Missing configuration: " + key);
  return v;
}
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const pools = new Map<string, Pool>();
export function pool(key = "STUDIO_DATABASE_URL") {
  if (!pools.has(key)) {
    const url = new URL(setting(key));
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
      if (process.env.NODE_ENV === "development" && !process.env.VERCEL)
        throw new Error("Use local Postgres for development");
      url.searchParams.set("sslmode", "verify-full");
    }
    const p = new Pool({
      connectionString: url.href,
      max: 3,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 10000,
      statement_timeout: 9000,
      allowExitOnIdle: true,
    });
    p.on("error", () => console.error("Database connection interrupted"));
    pools.set(key, p);
  }
  return pools.get(key)!;
}
export function teamId() {
  return z.string().uuid().parse(setting("STUDIO_TEAM_ID"));
}
export type Person = {
  actor: string;
  team: string;
  name: string;
  owner: boolean;
};
export async function member(subject: string): Promise<Person> {
  const team = teamId();
  const { rows } = await pool("STUDIO_TEAM_READER_URL").query(
    `SELECT a.id AS actor,t.name,t.owner_actor_id=a.id AS owner FROM public."user" u
 JOIN public.actor a ON a.id=u.actor_id AND a.nature='human'
 JOIN public.team t ON t.id=$2
 WHERE u.clerk_id=$1 AND (t.owner_actor_id=a.id OR EXISTS (
 SELECT 1 FROM public.team_member_role r WHERE r.team_id=t.id AND r.member_actor_id=a.id)) LIMIT 2`,
    [subject, team],
  );
  if (rows.length !== 1)
    throw new Failure(403, "仅限指定的 Prompthon 团队成员使用");
  const { actor, name, owner } = rows[0];
  const active = await pool("STUDIO_BLOG_READER_URL").query(
    `SELECT 1 FROM public.community_team_profiles p WHERE p.team_id=$1 AND p.status='active'
 AND ($3::boolean OR NOT EXISTS (SELECT 1 FROM public.community_team_membership_roles m
 WHERE m.team_id=p.team_id AND m.actor_id=$2 AND NOT m.active))`,
    [team, actor, owner],
  );
  if (!active.rowCount) throw new Failure(403, "团队或成员资格已停用");
  return { actor, team, name, owner };
}
