import { z } from "zod";
import {
  publicURL,
  kind,
  channels,
  destination,
  type Entry,
  type Destination,
} from "./model";
import { pending } from "./planning";
import { accounts, type Profiles } from "./channels";

export const archive = z
  .array(
    z
      .object({
        channel: destination,
        source: z.string().min(1).max(500),
        title: z.string().min(1).max(500),
        url: publicURL,
        verified: z.iso.datetime({ offset: true }),
      })
      .strict(),
  )
  .max(5000);
export type Archive = z.infer<typeof archive>;
export type Publication = {
  source: string;
  title: string;
  links: Set<string>;
  date: string;
  origin: string;
};
export function statistics(
  items: Entry[],
  profiles: Profiles,
  records: Archive,
) {
  const rows = new Map(
    accounts(profiles).map((id) => [
      id,
      {
        id,
        published: new Map<string, Publication>(),
        waiting: new Map<string, Entry>(),
      },
    ]),
  );
  const sources = new Set<string>(),
    waiting = new Set<string>();
  function add(
    id: Destination,
    source: string,
    title: string,
    url: string,
    date: string,
    origin: string,
  ) {
    const row = rows.get(id);
    if (!row || !publicURL.safeParse(url).success) return;
    const previous = row.published.get(source);
    if (previous) {
      previous.links.add(url);
      if (date > previous.date) {
        previous.date = date;
        previous.origin = origin;
      }
    } else
      row.published.set(source, {
        source,
        title,
        links: new Set([url]),
        date,
        origin,
      });
    sources.add(source);
  }
  for (const item of items) {
    for (const plan of pending(item)) {
      const row = rows.get(plan.channel);
      if (row) {
        row.waiting.set(item.source, item);
        waiting.add(item.source);
      }
    }
    if (item.live)
      add(
        "Blog",
        item.source,
        item.title,
        "https://prompthon.io/zh-Hans/blog/" + encodeURIComponent(item.slug),
        "",
        "官网公开版",
      );
    for (const r of item.releases)
      add(r.channel, item.source, item.title, r.url, r.created, "工作室回执");
  }
  for (const r of records)
    add(r.channel, r.source, r.title, r.url, r.verified, "本机归档");
  return {
    rows: [...rows.values()],
    groups: channels.map((type) => {
      const group = [...rows.values()].filter((row) => kind(row.id) === type);
      return {
        type,
        accounts: group.length,
        published: new Set(group.flatMap((row) => [...row.published.keys()]))
          .size,
        waiting: new Set(group.flatMap((row) => [...row.waiting.keys()])).size,
      };
    }),
    published: sources.size,
    waiting: waiting.size,
  };
}
