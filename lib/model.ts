import { z } from "zod";
export const locales = ["zh-Hans", "en", "pt-BR"] as const;
export const languages = {
  "zh-Hans": "中文",
  en: "English",
  "pt-BR": "Português",
};
const locale = z.enum(locales);
export type Locale = z.infer<typeof locale>;
export const portion = z
  .object({
    locale,
    title: z.string().max(240),
    summary: z.string().max(1200),
    bodyMarkdown: z.string().max(120000),
    coverAlt: z.string().max(1000),
    coverCaption: z.string().nullable(),
    suggestedReadings: z.array(
      z.object({ title: z.string(), url: z.string() }),
    ),
    translatedFromSourceSha256: z.string().optional(),
    legacySections: z.record(z.string(), z.string()).optional(),
  })
  .strict();
export const source = z.string().trim().min(1).max(500);
const url = z.string().url().max(2048);
export const publicURL = url.refine((s) => {
  if (!s.startsWith("https://") || !URL.canParse(s)) return false;
  const parsed = new URL(s);
  return !parsed.username && !parsed.password;
});
export const externalChannels = [
  "微信公众号",
  "视频号",
  "Instagram",
  "LinkedIn",
  "X",
  "小红书",
] as const;
export const channels = ["Blog", ...externalChannels] as const;
export type Channel = (typeof channels)[number];
// Original keys stay valid so existing plans, versions and receipts keep their identity.
export type Destination = Channel | `${Channel}:${string}`;
export const destination = z.union([
  z.enum(channels),
  z.templateLiteral([z.enum(channels), ":", z.uuid()]),
]);
export function kind(key: Destination): Channel {
  return key.split(":")[0] as Channel;
}
const plan = z
  .object({
    id: z.uuid(),
    channel: destination,
    at: z.iso.datetime().nullable(),
    note: z.string().max(300),
  })
  .strict();
export type Plan = z.infer<typeof plan>;
export const plans = z
  .array(plan)
  .refine(
    (items) =>
      new Set(items.map((p) => p.channel)).size === items.length &&
      new Set(items.map((p) => p.id)).size === items.length,
    "每个账号只能有一个当前计划",
  );
export const article = z
  .object({
    schemaVersion: z.literal(1),
    sourceKey: source,
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(180),
    kind: z.literal("editorial"),
    sourceLocale: locale,
    sourceLocaleProvenance: z
      .enum(["explicit", "legacy_unknown"])
      .default("explicit"),
    authorName: z.string().nullable(),
    publishedAt: z.string().datetime({ offset: true }).nullable(),
    coverImageUrl: url.nullable(),
    sourceUrls: z.array(url),
    topicTags: z.array(z.string()).max(8),
    sourceReferences: z.array(
      z.object({
        channel: z.string(),
        url,
        label: z.string().optional(),
        publishedAt: z.string().optional(),
        dateBasis: z.string().optional(),
      }),
    ),
    media: z.array(
      z.object({
        url,
        sha256: z.string(),
        width: z.number(),
        height: z.number(),
        mimeType: z.string(),
        attribution: z.string().nullable(),
      }),
    ),
    localizations: z.array(portion).min(1).max(3),
    assets: z
      .record(
        z.string().regex(/^[a-z0-9-]{1,80}$/),
        z.string().regex(/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/),
      )
      .default({}),
    plans: plans.default([]),
    notes: z.string().max(100000).default(""),
  })
  .strict()
  .refine(
    (a) =>
      new Set(a.localizations.map((l) => l.locale)).size ===
        a.localizations.length &&
      a.localizations.some((l) => l.locale === a.sourceLocale),
  );
export type Article = z.infer<typeof article>;
export type VersionInfo = {
  version: number;
  author: string;
  avatarUrl?: string | null;
  created: string;
};
export type Release = {
  planId: string | null;
  channel: Destination;
  url: string;
  version: number;
  created: string;
};
export type Entry = {
  source: string;
  title: string;
  contributors?: {
    creator: string | null;
    creatorAvatarUrl?: string | null;
    created?: string | null;
    editor: string;
    editorAvatarUrl?: string | null;
  };
  version: number;
  live: string | null;
  latest: string | null;
  slug: string;
  updated: string;
  plans: Plan[];
  releases: Release[];
};
export type Draft = {
  diverged?: boolean;
  data: Article;
  version: number;
  live: string | null;
  latest: string | null;
  updated: string;
};
export const action = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("sync"),
    data: article,
    version: z.number().int().nonnegative(),
    latest: z.string().uuid().nullable(),
  }),
  z.object({
    type: z.literal("publish"),
    source,
    version: z.number().int().positive(),
    live: z.string().uuid().nullable(),
    latest: z.string().uuid().nullable(),
    reviewed: z.literal(true),
  }),
  z.object({
    type: z.literal("receipt"),
    source,
    version: z.number().int().positive(),
    channel: destination.refine((key) => key !== "Blog"),
    url: publicURL,
  }),
]);
export function blank(locale: Locale) {
  return {
    locale,
    title: "",
    summary: "",
    bodyMarkdown: "",
    coverAlt: "",
    coverCaption: null,
    suggestedReadings: [],
  };
}
export function create(slug: string): Article {
  return {
    schemaVersion: 1,
    sourceKey: "editorial:" + slug,
    slug,
    kind: "editorial",
    sourceLocale: "zh-Hans",
    sourceLocaleProvenance: "explicit",
    authorName: "Prompthon",
    publishedAt: null,
    coverImageUrl: null,
    sourceUrls: [],
    topicTags: [],
    sourceReferences: [],
    media: [],
    localizations: [blank("zh-Hans")],
    assets: {},
    plans: [],
    notes: "",
  };
}
export function main(a: Article) {
  return a.localizations.find((l) => l.locale === a.sourceLocale)!;
}
export function missing(a: Article) {
  return locales.filter((l) => {
    const t = a.localizations.find((x) => x.locale === l);
    return (
      !t?.title.trim() ||
      !t.summary.trim() ||
      !t.bodyMarkdown.trim() ||
      (!!a.coverImageUrl && !t.coverAlt.trim())
    );
  });
}
