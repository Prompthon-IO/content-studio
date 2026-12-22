"use client";
import { useState, useRef, useMemo } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  SlidersHorizontal,
  Search,
  Import,
  ChevronDown,
  Settings2,
} from "lucide-react";
import { kind, type Destination, type Entry } from "../lib/model";
import { guide, type Profiles } from "../lib/channels";
import { archive, statistics, type Archive } from "../lib/statistics";
import { Mark, AccountLinks } from "./channel-manager";

export function Statistics({
  profiles,
  items,
  scope,
  back,
  manage,
  choose,
}: {
  profiles: Profiles;
  items: Entry[];
  scope: string;
  back: () => void;
  manage: (id: Destination) => void;
  choose: (source: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const key = "studio:public-archive:" + scope;
  const [records, setRecords] = useState<Archive>(() => {
    try {
      return archive.parse(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      return [];
    }
  });
  const [message, notify] = useState("");
  const [search, filter] = useState("");
  const summary = useMemo(
    () => statistics(items, profiles, records),
    [items, profiles, records],
  );
  const query = search.trim().toLowerCase();
  const rows = summary.rows.filter(({ id, published, waiting }) => {
    const d = profiles[id].data;
    return [
      kind(id),
      d.account,
      d.owner,
      d.url,
      guide(id, d).portal,
      ...[...published.values(), ...waiting.values()].map((x) => x.title),
    ].some((v) => v.toLowerCase().includes(query));
  });
  async function importArchive(f: File) {
    try {
      if (f.size > 3000000) throw Error();
      const pack = archive.parse(JSON.parse(await f.text()));
      if (!pack.length || pack.some((r) => !profiles[r.channel])) throw Error();
      const merged = archive.parse([
        ...new Map(
          [...records, ...pack].map((r) => [
            JSON.stringify([r.channel, r.source, r.url]),
            r,
          ]),
        ).values(),
      ]);
      localStorage.setItem(key, JSON.stringify(merged));
      setRecords(merged);
      notify("本机已合并 " + pack.length + " 条链接记录，未上传。");
    } catch {
      notify("导入失败，请检查归档格式、账号归属及本机存储空间。");
    }
  }
  const latest = records
    .map((r) => r.verified)
    .sort()
    .at(-1);
  return (
    <main className="stats">
      <div className="bar stats-top">
        <button onClick={back}>
          <ArrowLeft />
          返回工作室
        </button>
        <span className="spacer" />
        <input
          hidden
          ref={picker}
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importArchive(f);
          }}
        />
        <button
          title="合并本机已发布文章链接 JSON，不会上传"
          onClick={() => picker.current?.click()}
        >
          <Import />
          导入发布记录
        </button>
        <button className="primary" onClick={() => manage("Blog")}>
          <SlidersHorizontal />
          渠道管理
        </button>
      </div>
      <div className="bar stats-title">
        <h1>渠道统计</h1>
        <span className="spacer" />
        <label className="search">
          <Search />
          <input
            aria-label="搜索渠道统计"
            placeholder="搜索平台、账号、负责人或文章"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
      </div>
      <div className="stats-totals">
        {[
          [summary.rows.length, "渠道账号"],
          [
            summary.rows.filter((r) => profiles[r.id].data.enabled).length,
            "已启用",
          ],
          [summary.published, "已发布文章"],
          [summary.waiting, "待发布文章"],
        ].map(([n, title]) => (
          <div key={title}>
            <b>{n}</b>
            <span>{title}</span>
          </div>
        ))}
      </div>
      <p className="stats-note">
        按文章去重，同一篇投到多个账号时各计一次，总数只计一次。统计来自官网公开版、工作室回执和本机导入记录，待发布含本机安排。
        {latest && "本机导入记录截至 " + latest.slice(0, 10) + "。"}
        未实时读取平台总数。
      </p>
      {message && <div role="status">{message}</div>}
      <div className="stats-list">
        <div className="stats-columns stats-labels">
          <span>平台与账号</span>
          <span>常用链接</span>
          <span>适合发布的内容</span>
          <span>已发布</span>
          <span>待发布</span>
          <span>设置</span>
        </div>
        {rows.map(({ id, published, waiting }, index) => {
          const profile = profiles[id],
            d = profile.data,
            type = kind(id),
            info = guide(id, d);
          const group = summary.groups.find((g) => g.type === type)!;
          const showGroup =
            group.accounts > 1 &&
            !query &&
            (!index || kind(rows[index - 1].id) !== type);
          const dates = [...published.values()]
            .map((p) => p.date)
            .filter(Boolean)
            .sort();
          return (
            <section key={id} className="stats-row">
              {showGroup && (
                <div className="platform-summary">
                  {type} · {group.accounts} 个账号　已发布 {group.published}{" "}
                  篇　待发布 {group.waiting} 篇
                </div>
              )}
              <div className="stats-columns">
                <div className="stats-name">
                  <Mark channel={type} />
                  <div>
                    <b>{type}</b>
                    <small>
                      {d.account ||
                        (id === "Blog" ? "Prompthon.io" : "默认账号")}
                      {!d.enabled && " · 已暂停"}
                    </small>
                    {d.owner && <small>负责人 · {d.owner}</small>}
                  </div>
                </div>
                <AccountLinks id={id} profile={profile} studio={back} />
                <span className="fit">{info.fit}</span>
                <div className="metric">
                  <span>已发布 </span>
                  {published.size ? (
                    <b>{published.size}</b>
                  ) : (
                    <small>暂无记录</small>
                  )}
                </div>
                <div className="metric">
                  <span>待发布 </span>
                  <b>{waiting.size}</b>
                </div>
                <button
                  aria-label={"管理" + type + (d.account || "默认账号")}
                  onClick={() => manage(id)}
                >
                  <Settings2 />
                </button>
              </div>
              <div className="stats-more">
                <details>
                  <summary>
                    <ChevronDown />
                    如何登录和发布
                  </summary>
                  <p>{info.how}</p>
                  {d.checklist && (
                    <p>
                      <b>发布前检查</b>　{d.checklist}
                    </p>
                  )}
                  {(d.time || d.note) && (
                    <p>
                      默认安排　{d.time} {d.note}
                    </p>
                  )}
                </details>
                {!!(published.size || waiting.size) && (
                  <details>
                    <summary>
                      <ChevronDown />
                      文章与链接
                      {dates.length
                        ? " · 最近记录 " + dates.at(-1)?.slice(0, 10)
                        : ""}
                    </summary>
                    {[...waiting.values()].map((item) => (
                      <button
                        key={item.source}
                        onClick={() => choose(item.source)}
                      >
                        待发布 · {item.title || "无标题草稿"}
                        <ArrowUpRight />
                      </button>
                    ))}
                    {[...published.values()]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((p) => (
                        <div key={p.source} className="article-record">
                          <small>
                            {p.origin} {p.date.slice(0, 10)}
                          </small>
                          {[...p.links].map((link, i) => (
                            <a
                              href={link}
                              key={link}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {i
                                ? new URL(link).hostname === "prompthon.io"
                                  ? new URL(link).pathname.split("/")[1]
                                  : "链接 " + (i + 1)
                                : p.title || "查看原文"}{" "}
                              <ArrowUpRight />
                            </a>
                          ))}
                        </div>
                      ))}
                  </details>
                )}
              </div>
            </section>
          );
        })}
        {!rows.length && <p className="queue-empty">没有匹配的渠道或文章。</p>}
      </div>
    </main>
  );
}
