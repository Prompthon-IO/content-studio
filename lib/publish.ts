import { requireEnabled } from "./channel-store";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { Failure, setting, type Person } from "./db";
import { read, receipt } from "./store";
import { missing, type Article } from "./model";
const api = "https://prompthon.io/api/internal/blog/articles";
async function send(path: string, body: unknown) {
  const r = await fetch(api + path, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      "x-community-blog-token": setting("STUDIO_BLOG_TOKEN"),
    },
    body: JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok)
    throw new Failure(
      r.status === 409 ? 409 : 422,
      "官网未接受此操作，" +
        String(json.error ?? "请核对远端状态").slice(0, 90),
    );
  return json.data;
}
export async function prepare(data: Article) {
  if (missing(data).length || !data.publishedAt)
    throw new Failure(422, "请补全三语标题、摘要、正文、封面说明和发布日期");
  const { notes, assets, plans, ...b } = structuredClone(data);
  const uploads = [];
  for (const [id, uri] of Object.entries(assets)) {
    const marker = "asset:" + id;
    if (
      !b.localizations.some((l) => l.bodyMarkdown.includes("](" + marker + ")"))
    )
      continue;
    const bucket = setting("STUDIO_BUCKET"),
      region = setting("STUDIO_REGION");
    const bytes = Buffer.from(uri.split(",")[1], "base64");
    const info = await sharp(bytes, { limitInputPixels: 32000000 }).metadata();
    if (info.format !== "webp") throw new Failure(422, "附图格式无效");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const Key = "media/community-profile/blog/editorial/" + sha256 + ".webp";
    const url = "https://" + bucket + ".s3." + region + ".amazonaws.com/" + Key;
    if (!b.media.some((m) => m.url === url))
      b.media.push({
        url,
        sha256,
        width: info.width,
        height: info.height,
        mimeType: "image/webp",
        attribution: null,
      });
    for (const l of b.localizations)
      l.bodyMarkdown = l.bodyMarkdown.replaceAll(
        "](" + marker + ")",
        "](" + url + ")",
      );
    uploads.push({
      Bucket: bucket,
      Key,
      Body: bytes,
      ContentType: "image/webp",
      IfNoneMatch: "*",
    });
  }
  return { b, uploads };
}
const saved = z.object({
  articleId: z.uuid(),
  revisionId: z.uuid(),
  payloadSha256: z.string().length(64),
});
export async function publish(
  user: Person,
  source: string,
  version: number,
  live: string | null,
  latest: string | null,
) {
  if (
    process.env.STUDIO_ENABLE_RELEASE !== "true" ||
    process.env.NODE_ENV === "development" ||
    (!!process.env.VERCEL && process.env.VERCEL_ENV !== "production")
  )
    throw new Failure(403, "尚未开启官网发布");
  await requireEnabled(user, "Blog");
  const current = await read(user, source);
  if (
    current.diverged ||
    current.version !== version ||
    current.live !== live ||
    current.latest !== latest
  )
    throw new Failure(409, "稿件已更新，请重新审阅");
  const { b, uploads } = await prepare(current.data);
  if (b.localizations.some((l) => l.bodyMarkdown.includes("](asset:")))
    throw new Failure(422, "找不到本机插图");
  const check = await send("?dryRun=true", b);
  for (const loc of b.localizations)
    if (loc.locale !== b.sourceLocale)
      loc.translatedFromSourceSha256 = check.sourceSha256;
  const review = await send("?dryRun=true", b);
  if (uploads.length) {
    const s3 = new S3Client({ region: setting("STUDIO_REGION") });
    for (const upload of uploads)
      try {
        await s3.send(new PutObjectCommand(upload));
      } catch (e) {
        if ((e as { name: string }).name !== "PreconditionFailed") throw e;
      }
  }
  const draft = saved.parse(await send("", b));
  if (draft.payloadSha256 !== review.payloadSha256)
    throw new Failure(409, "官网稿件与审阅版不一致");
  const path = "/" + draft.articleId;
  if (live !== draft.revisionId) {
    await send(path + "/revisions/" + draft.revisionId + "/ready", {
      payloadSha256: draft.payloadSha256,
      reviews: b.localizations.map((l) => ({
        locale: l.locale,
        process: "human",
        reviewer: user.actor,
      })),
    });
  }
  const result = await send(path + "/publish", {
    revisionId: draft.revisionId,
    expectedPublishedRevisionId: live,
  });
  if (
    result.revisionId !== draft.revisionId ||
    result.articleId !== draft.articleId
  )
    throw new Failure(502, "请核对官网回执");
  const url = "https://prompthon.io/zh-Hans/blog/" + b.slug;
  await receipt(user, source, version, "Blog", draft.revisionId, url);
  return { url, live: draft.revisionId };
}
