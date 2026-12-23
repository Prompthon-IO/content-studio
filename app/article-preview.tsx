import Markdown, { defaultUrlTransform } from "react-markdown";
import gfm from "remark-gfm";
import type { Article } from "../lib/model";

function knownImage(url: string, data: Article) {
  if (!data.media.some((m) => m.url === url)) return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      /^[a-z0-9.-]+\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/.test(u.hostname) &&
      u.pathname.startsWith("/media/community-profile/blog/") &&
      !u.search
    );
  } catch {
    return false;
  }
}

export function ArticlePreview({
  data,
  part,
  mobile = false,
}: {
  data: Article;
  part: Article["localizations"][number];
  mobile?: boolean;
}) {
  return (
    <article className={mobile ? "phone" : ""}>
      <h1>{part.title || "此语言暂无标题"}</h1>
      {!part.bodyMarkdown && <p>还没有正文，可切换到「编辑」补充。</p>}
      {data.coverImageUrl && knownImage(data.coverImageUrl, data) && (
        <img
          src={data.coverImageUrl}
          alt={part.coverAlt}
          referrerPolicy="no-referrer"
        />
      )}
      <p>{part.summary}</p>
      <Markdown
        skipHtml
        remarkPlugins={[gfm]}
        urlTransform={(u, k) =>
          k === "src" && u.startsWith("asset:")
            ? (data.assets[u.slice(6)] ?? "")
            : defaultUrlTransform(u)
        }
        components={{
          img: ({ src, alt }) =>
            typeof src === "string" &&
            (src.startsWith("data:image/webp;base64,") ||
              knownImage(src, data)) ? (
              <img
                src={src}
                alt={alt}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <em>〔远端图片 · {alt}〕</em>
            ),
        }}
      >
        {part.bodyMarkdown}
      </Markdown>
    </article>
  );
}
