import {
  globSync,
  readFileSync,
  realpathSync,
  existsSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve, relative, basename, sep } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { article, create, main, type Article } from "../lib/model";

async function run() {
  const [, , input, out] = process.argv;
  if (!input || !out)
    throw Error("Expected output directory and new local JSON filename");
  const root = realpathSync(input);
  function safe(file: string) {
    const f = realpathSync(file);
    if (!f.startsWith(root + sep) || statSync(f).size > 32000000)
      throw Error("Invalid or oversized file");
    return f;
  }
  const files = (pattern: string) =>
    globSync(pattern, { cwd: root })
      .sort()
      .map((p) => safe(resolve(root, p)));
  const bundles = files("website/*/bundles/*.json").map((f) =>
    article.parse(JSON.parse(readFileSync(f, "utf8"))),
  );
  const pack: Article[] = [];
  for (const base of [
    ...files("articles/*/article.md"),
    ...files("wechat/*/*/article.md"),
    ...files("*/*_article_updated.md"),
  ]) {
    const folder = dirname(base);
    const final = resolve(folder, "revisions/v2/article-final.md");
    const file = existsSync(final) ? safe(final) : base;
    const slug =
      basename(folder)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") ||
      "article-" +
        createHash("sha256")
          .update(relative(root, file))
          .digest("hex")
          .slice(0, 12);
    const item = create(slug);
    const loc = main(item);
    const refs = new Map<string, string>();
    let md = readFileSync(file, "utf8")
      .replace(/^\[([^\]]+)\]:\s*(data:image\/[^\n\r]+)/gm, (_, name, url) => {
        refs.set(name, url);
        return "";
      })
      .trim();
    loc.title = md.match(/^# (.+)/)?.[1].trim() || slug;
    const existing = bundles.find((b) => main(b).title.trim() === loc.title);
    if (existing) {
      item.sourceKey = existing.sourceKey;
      item.slug = existing.slug;
    }
    md = md
      .replace(/^# .+\r?\n/, "")
      .replace(/!\[([^\]]*)\]\[([^\]]+)\]/g, (all, alt, name) =>
        refs.has(name) ? "![" + alt + "](ref:" + name + ")" : all,
      );
    const notes = md.search(/^## 视频号/m);
    if (notes >= 0) {
      item.notes = md.slice(notes).trim();
      md = md.slice(0, notes);
    }
    const images = new Map<string, string>();
    for (const m of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
      const path = m[1].trim();
      if (/^https?:\/\//.test(path) || images.has(path)) continue;
      const ref = refs.get(path.slice(4));
      let original: Buffer;
      if (path.startsWith("ref:") && ref)
        original = Buffer.from(ref.split(",")[1], "base64");
      else {
        const candidates = [dirname(file), folder].map((dir) =>
          resolve(dir, decodeURIComponent(path)),
        );
        const image = candidates.find(
          (p) => existsSync(p) && safe(p).startsWith(folder + sep),
        );
        if (!image)
          throw Error(
            "Missing local image in " +
              relative(root, file) +
              " " +
              path.slice(0, 70),
          );
        original = readFileSync(safe(image));
      }
      const id = "img-" + (images.size + 1);
      const bytes = await sharp(original, { limitInputPixels: 50000000 })
        .rotate()
        .resize({
          width: 1500,
          height: 2000,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      item.assets[id] = "data:image/webp;base64," + bytes.toString("base64");
      images.set(path, id);
    }
    loc.bodyMarkdown = md
      .replace(/(!\[[^\]]*\])\(([^)]+)\)/g, (all, p, url) =>
        images.has(url.trim())
          ? p + "(asset:" + images.get(url.trim()) + ")"
          : all,
      )
      .trim();
    if (
      /data:image\//i.test(loc.bodyMarkdown + item.notes) ||
      Buffer.byteLength(JSON.stringify(item)) > 3450000
    )
      throw Error("Check media in " + relative(root, file));
    pack.push(article.parse(item));
  }
  if (new Set(pack.map((a) => a.sourceKey)).size !== pack.length)
    throw Error("Duplicate source key");
  writeFileSync(out, JSON.stringify(pack), { flag: "wx", mode: 0o600 });
  console.log(
    pack.length,
    "local drafts,",
    pack.reduce((n, a) => n + Object.keys(a.assets).length, 0),
    "images,",
    pack.filter((p) => bundles.some((b) => b.sourceKey === p.sourceKey)).length,
    "matches to existing bundles. Nothing uploaded.",
  );
}
run().catch((e) => {
  console.error(e.message.slice(0, 350));
  process.exitCode = 1;
});
