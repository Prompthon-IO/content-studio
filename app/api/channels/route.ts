import { current, ensureWrite, failure, reply } from "../../../lib/auth";
import { Failure } from "../../../lib/db";
import { settingUpdate } from "../../../lib/channels";
import { saveProfile } from "../../../lib/channel-store";

export async function POST(r: Request) {
  try {
    ensureWrite(r);
    const user = await current();
    if (r.headers.get("x-studio-actor") !== user.actor)
      throw new Failure(401, "账号已切换，请刷新页面");
    const limit = 32768;
    if (Number(r.headers.get("content-length")) > limit)
      throw new Failure(413, "渠道配置过大");
    const raw = await r.text();
    if (Buffer.byteLength(raw) > limit) throw new Failure(413, "渠道配置过大");
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      throw new Failure(400, "JSON 格式无效");
    }
    const result = settingUpdate.safeParse(input);
    if (!result.success)
      throw new Failure(422, "渠道设置无效，请检查字段和链接");
    return reply(await saveProfile(user, result.data));
  } catch (e) {
    return failure(e);
  }
}
