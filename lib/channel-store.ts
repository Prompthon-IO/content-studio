import { defaultProfiles, settingUpdate, type SettingUpdate } from "./channels";
import { Failure, pool, type Person } from "./db";
import { kind, type Destination } from "./model";

export async function loadProfiles(user: Person) {
  const profiles = defaultProfiles();
  const { rows } = await pool().query(
    "SELECT DISTINCT ON(channel) channel,version,data FROM studio.channel_settings WHERE team=$1 ORDER BY channel,version DESC",
    [user.team],
  );
  for (const row of rows) {
    const { channel, version, data } = settingUpdate.parse(row);
    profiles[channel] = { version, data };
  }
  return profiles;
}
export async function saveProfile(
  user: Person,
  { channel, version, data }: SettingUpdate,
) {
  const result = await pool().query(
    `INSERT INTO studio.channel_settings(team,channel,version,data,author)
    SELECT $1,$2,$3::int+1,$4,$5
    WHERE $3::int=COALESCE((SELECT max(version) FROM studio.channel_settings WHERE team=$1 AND channel=$2),0)
    ON CONFLICT DO NOTHING RETURNING version`,
    [user.team, channel, version, data, user.actor],
  );
  if (!result.rowCount)
    throw new Failure(409, "该渠道已由其他成员修改。请核对最新设置后再保存。");
  return { version: version + 1, data };
}
export async function requireEnabled(user: Person, channel: Destination) {
  if (!(await loadProfiles(user))[channel]?.data.enabled)
    throw new Failure(
      409,
      kind(channel) + " 账号已暂停或不存在，请检查渠道管理",
    );
}
