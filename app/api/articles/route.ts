import { loadProfiles, requireEnabled } from "../../../lib/channel-store";
import { current, ensureWrite, failure, reply } from "../../../lib/auth";
import { Failure } from "../../../lib/db";
import { action, source } from "../../../lib/model";
import {
  library,
  read,
  readVersion,
  receipt,
  sync,
  snapshot,
  versionHistory,
} from "../../../lib/store";
import { publish } from "../../../lib/publish";
export const dynamic = "force-dynamic";
export async function GET(r: Request) {
  try {
    const user = await current();
    if (
      r.headers.has("x-studio-actor") &&
      r.headers.get("x-studio-actor") !== user.actor
    )
      throw new Failure(401, "账号已切换，请刷新页面");
    const params = new URL(r.url).searchParams;
    const id = params.get("source");
    if (params.has("history") || params.has("version")) {
      const key = source.safeParse(id);
      if (!key.success) throw new Failure(400, "请选择稿件");
      if (params.has("history"))
        return reply(await versionHistory(user, key.data));
      const v = Number(params.get("version"));
      if (!Number.isInteger(v) || v < 1 || v > 2147483647)
        throw new Failure(400, "版本号无效");
      return reply(await readVersion(user, key.data, v));
    }
    if (id && params.has("site")) {
      const s = await snapshot(id);
      if (!s) throw new Failure(404, "找不到官网版本");
      return reply({ data: s.data, latest: s.latest, live: s.live });
    }
    if (id) return reply(await read(user, id));
    const [catalog, profiles] = await Promise.all([
      library(user),
      loadProfiles(user),
    ]);
    return reply({
      user,
      ...catalog,
      profiles,
      release:
        process.env.STUDIO_ENABLE_RELEASE === "true" &&
        process.env.NODE_ENV !== "development" &&
        (!process.env.VERCEL || process.env.VERCEL_ENV === "production"),
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(r: Request) {
  try {
    ensureWrite(r);
    const user = await current();
    if (r.headers.get("x-studio-actor") !== user.actor)
      throw new Failure(401, "账号已切换，请刷新页面");
    if (Number(r.headers.get("content-length")) > 3500000)
      throw new Failure(413, "稿件过大，请压缩插图");
    const raw = await r.text();
    if (Buffer.byteLength(raw) > 3500000)
      throw new Failure(413, "稿件过大，请压缩插图");
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      throw new Failure(400, "JSON 格式无效");
    }
    const result = action.safeParse(input);
    if (!result.success)
      throw new Failure(422, "稿件字段无效，请检查长度、图片和链接");
    const v = result.data;
    if (v.type === "sync")
      return reply({ version: await sync(user, v.data, v.version, v.latest) });
    if (v.type === "receipt") {
      await requireEnabled(user, v.channel);
      await receipt(user, v.source, v.version, v.channel, v.url, v.url);
      return reply({ ok: true });
    }
    return reply(await publish(user, v.source, v.version, v.live, v.latest));
  } catch (e) {
    return failure(e);
  }
}
