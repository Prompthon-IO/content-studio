"use client";
import { useEffect, useState, useRef } from "react";
import { usePathname } from "next/navigation";
import { ChannelManager, ChannelInfo } from "./channel-manager";
import { Statistics } from "./statistics";
import {
  accounts,
  displayName,
  type Profiles,
  type Profile,
} from "../lib/channels";
import { ArticlePreview } from "./article-preview";
import { DraftActivity, localLabel } from "./draft-activity";
import { MemberAvatar } from "./member-avatar";
import {
  BookOpen,
  Plus,
  ArrowUpRight,
  CloudUpload,
  Download,
  CalendarDays,
  SlidersHorizontal,
  ChartColumn,
  Smartphone,
  Monitor,
  Import,
  LogOut,
  Search,
  X,
  Send,
  Paperclip,
} from "lucide-react";
import {
  article,
  create,
  blank,
  languages,
  locales,
  main,
  missing,
  type Destination,
  type Locale,
  type Entry,
  type Draft,
  type Article,
} from "../lib/model";
import { Planner, Queue } from "./planner";
import { pending, localInput } from "../lib/planning";
import { cache, openCache, type Local } from "../lib/local";
import type { Person } from "../lib/db";

type Library = {
  items: Entry[];
  user: Person;
  viewerName: string;
  viewerAvatarUrl?: string | null;
  profiles: Profiles;
  release: boolean;
};
const stamp = () => new Date().toISOString();
const local = (data: Article, origin: Local["origin"]): Local => ({
  data,
  origin,
  version: 0,
  live: null,
  latest: null,
  updated: stamp(),
  dirty: true,
});
function Brand() {
  return (
    <div className="brand">
      <img
        src="/brand/prompthon-wordmark-black.png"
        width={1210}
        height={131}
        alt="Prompthon.io"
      />
      <small>Content Studio</small>
    </div>
  );
}
function download(a: Article) {
  const el = document.createElement("a");
  el.href = URL.createObjectURL(
    new Blob([JSON.stringify(a, null, 2)], { type: "application/json" }),
  );
  el.download = a.slug + ".json";
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 1000);
}
export default function Studio() {
  const path = usePathname();
  const [initial, focusAccount] = useState<Destination>("Blog");
  const [library, setLibrary] = useState<Library>();
  const [copies, setCopies] = useState<Record<string, Local>>({});
  const [selected, select] = useState(""),
    [lang, language] = useState<Locale>("zh-Hans");
  const [busy, setBusy] = useState(true),
    [message, notify] = useState(""),
    [storageError, storage] = useState(false);
  const [query, search] = useState(""),
    [tab, show] = useState("编辑"),
    [modal, dialog] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [filter, setFilter] = useState("全部");
  const [channel, destination] = useState<Destination>("Blog"),
    [url, link] = useState(""),
    [reviewed, review] = useState(false);
  const db = useRef<IDBDatabase | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const row = copies[selected],
    data = row?.data;
  const current = library?.items.find((v) => v.source === selected);
  const part =
    data?.localizations.find((v) => v.locale === lang) ?? blank(lang);
  function clear() {
    db.current?.close();
    db.current = null;
    setCopies({});
    select("");
    setLibrary(undefined);
    dialog(false);
  }
  async function call<T>(path = "", body?: unknown): Promise<T> {
    const r = await fetch(
      "/api/" +
        (path === "channels" || path.startsWith("session/")
          ? path
          : "articles" + path),
      {
        cache: "no-store",
        headers: library ? { "x-studio-actor": library.user.actor } : {},
        ...(body
          ? {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-studio": "1",
                "x-studio-actor": library?.user.actor ?? "",
              },
              body: JSON.stringify(body),
            }
          : {}),
      },
    );
    if (r.status === 401 || r.status === 403) clear();
    const value = await r.json();
    if (!r.ok) {
      if (r.status === 409 && db.current && body)
        await refresh().catch(() => {});
      throw Error(value.error);
    }
    return value;
  }
  async function run(job: () => Promise<void>) {
    setBusy(true);
    notify("");
    try {
      await job();
    } catch (e) {
      notify(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let disposed = false;
    void run(async () => {
      const lib = await call<Library>();
      if (disposed) return;
      const store = await openCache(lib.user.team, lib.user.actor);
      const drafts = await cache(store);
      if (disposed) {
        store.close();
        return;
      }
      db.current = store;
      setLibrary(lib);
      setCopies(Object.fromEntries(drafts.map((x) => [x.data.sourceKey, x])));
    });
    return () => {
      disposed = true;
      db.current?.close();
    };
  }, []);
  function save(items: Local[]) {
    setCopies((prev) => ({
      ...prev,
      ...Object.fromEntries(items.map((x) => [x.data.sourceKey, x])),
    }));
    if (db.current) void cache(db.current, items).catch(() => storage(true));
  }
  function edit(patch: Partial<Article>) {
    save([
      { ...row, dirty: true, updated: stamp(), data: { ...data, ...patch } },
    ]);
  }
  function change(patch: Partial<typeof part>) {
    edit({
      localizations: [
        ...data.localizations.filter((l) => l.locale !== lang),
        { ...part, ...patch },
      ],
    });
  }
  function open(item: Local, view = "编辑") {
    save([item]);
    select(item.data.sourceKey);
    language(item.data.sourceLocale);
    show(view);
    notify("");
    dialog(false);
  }
  async function remote(source: string) {
    const draft = await call<Draft>("?source=" + encodeURIComponent(source));
    return { ...draft, data: article.parse(draft.data) };
  }
  function choose(id: string, view = "预览") {
    void run(async () => {
      const copy = copies[id];
      if (copy && copy.dirty) open(copy, view);
      else {
        const draft = await remote(id);
        if (
          draft.version !== library?.items.find((v) => v.source === id)?.version
        )
          await refresh();
        open({ ...draft, dirty: false }, view);
      }
    });
  }
  async function importPack(f: File) {
    if (f.size > 50_000_000) throw Error("导入包过大");
    const raw = JSON.parse(await f.text());
    const items: Article[] = (Array.isArray(raw) ? raw : [raw]).map((v) =>
      article.parse(v),
    );
    const seen = new Set([
      ...Object.keys(copies),
      ...library!.items.map((t) => t.source),
    ]);
    const fresh: Local[] = [];
    for (const a of items) {
      if (seen.has(a.sourceKey)) continue;
      seen.add(a.sourceKey);
      fresh.push(local(a, "import"));
    }
    if (fresh.length) {
      save(fresh);
      open(fresh[0], "预览");
    }
    notify(
      "导入本机 " +
        fresh.length +
        " 篇，跳过已有同源稿件 " +
        (items.length - fresh.length) +
        " 篇",
    );
  }
  async function attach(f: File) {
    if (f.size > 12000000 || !/^image\/(png|webp|jpeg)$/.test(f.type))
      throw Error("请选择 12 MB 以内的 PNG、WebP 或 JPEG");
    const img = await createImageBitmap(f);
    const ratio = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = img.width * ratio;
    canvas.height = img.height * ratio;
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    const id = "img-" + crypto.randomUUID(),
      asset = canvas.toDataURL("image/webp", 0.84);
    if (!asset.startsWith("data:image/webp;"))
      throw Error("浏览器不支持 WebP 转换");
    edit({
      assets: { ...data.assets, [id]: asset },
      localizations: [
        ...data.localizations.filter((l) => l.locale !== lang),
        {
          ...part,
          bodyMarkdown:
            part.bodyMarkdown + "\n\n![插图说明](asset:" + id + ")\n",
        },
      ],
    });
  }
  async function refresh() {
    setLibrary(await call<Library>());
  }
  async function sync() {
    const { version } = await call<{ version: number }>("", {
      type: "sync",
      data,
      version: row.version,
      latest: row.latest,
    });
    const next = { ...row, version, diverged: false, dirty: false };
    save([next]);
    return next;
  }
  function launch(target: Destination) {
    review(false);
    link("");
    destination(target);
    notify("");
    dialog(true);
  }
  async function send() {
    const v = row.dirty || !row.version ? await sync() : row;
    const base = { source: selected, version: v.version };
    if (channel === "Blog") {
      const result = await call<{ live: string }>("", {
        type: "publish",
        ...base,
        live: v.live,
        latest: v.latest,
        reviewed,
      });
      save([{ ...v, live: result.live, latest: result.live }]);
    } else await call("", { type: "receipt", ...base, channel, url });
    dialog(false);
    notify(
      channel === "Blog" ? "官网已发布，草稿仍可继续编辑" : "已记录渠道链接",
    );
    await refresh();
  }
  if (!library) {
    const err =
      !busy &&
      typeof window !== "undefined" &&
      new URLSearchParams(location.search).get("error");
    return (
      <main className="welcome">
        <section>
          <Brand />
          <div className="art">
            <BookOpen size={84} strokeWidth={1} />
            <span>01 / 03</span>
          </div>
          <h1>团队写作室</h1>
          <p>先在本机写作，准备好后再同步给团队。</p>
          <a className="primary" href="/api/session/login">
            使用 Prompthon 登录 <ArrowUpRight />
          </a>
          <small>
            {busy
              ? "正在检查登录状态…"
              : err === "member"
                ? "此账号不在指定团队中"
                : err === "config"
                  ? "请先配置 Prompthon 登录"
                  : err
                    ? "登录失败，请重试"
                    : message === "请登录 Prompthon"
                      ? "仅向获授权的团队成员开放"
                      : message}
          </small>
        </section>
      </main>
    );
  }
  const entries = new Map(library.items.map((t) => [t.source, t]));
  for (const c of Object.values(copies)) {
    const id = c.data.sourceKey,
      prev = entries.get(id);
    if (!prev || c.dirty)
      entries.set(id, {
        source: id,
        version: c.version,
        live: c.live,
        latest: c.latest,
        slug: c.data.slug,
        releases: [],
        ...prev,
        plans: c.data.plans ?? [],
        title: main(c.data).title,
        updated: c.updated,
      });
  }
  const ordered = [...entries.values()].sort((a, b) =>
    b.updated.localeCompare(a.updated),
  );
  const list = ordered
    .filter((i) => {
      if (filter === "未安排")
        return !i.plans.length && !i.live && !i.releases.length;
      if (filter === "待发布") return pending(i).length > 0;
      if (filter === "已发布") return !!i.live || i.releases.length > 0;
      return true;
    })
    .filter((i) =>
      (
        i.title +
        i.slug +
        (i.contributors?.creator ?? "") +
        (i.contributors?.editor ?? "") +
        (copies[i.source]?.dirty ? library.viewerName : "") +
        i.plans.map((p) => displayName(p.channel, library.profiles)).join(" ")
      )
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  const available = accounts(library.profiles).filter(
    (c) => library.profiles[c].data.enabled,
  );
  const target =
    data?.plans?.find((p) => available.includes(p.channel))?.channel ??
    available[0];
  function navigate(path: string) {
    notify("");
    window.history.pushState(null, "", path);
  }
  const recorded =
    !row?.dirty &&
    current?.releases.some(
      (r) => r.version === row?.version && r.channel === channel,
    );
  const needs = data ? missing(data) : [];
  const stale =
    row &&
    current &&
    (current.version !== row.version || current.latest !== row.latest);
  const header = (
    <>
      <header>
        <Brand />
        <span className="spacer" />
        <small
          className="team-name"
          title={library.viewerName + " · " + library.user.name}
        >
          {library.user.name}
        </small>
        <MemberAvatar
          name={library.viewerName}
          avatarUrl={library.viewerAvatarUrl}
          label="当前登录账号"
          size={32}
        />
        <button
          aria-label="退出登录"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await call("session/logout", {});
              clear();
              location.replace("/");
            })
          }
        >
          <LogOut />
        </button>
      </header>
      {storageError && <p role="alert">本机保存失败，请立即导出副本。</p>}
    </>
  );
  if (path === "/stats")
    return (
      <>
        {header}
        <Statistics
          profiles={library.profiles}
          items={ordered}
          scope={library.user.team + ":" + library.user.actor}
          back={() => navigate("/")}
          manage={(id) => {
            focusAccount(id);
            navigate("/channels");
          }}
          choose={(id) => {
            choose(id, "渠道安排");
            navigate("/");
          }}
        />
      </>
    );
  if (path === "/channels")
    return (
      <>
        {header}
        <ChannelManager
          initial={initial}
          stats={() => navigate("/stats")}
          profiles={library.profiles}
          release={library.release}
          items={ordered}
          back={() => navigate("/")}
          save={async (input) => {
            const result = await call<Profile>("channels", input);
            setLibrary(
              (prev) =>
                prev && {
                  ...prev,
                  profiles: { ...prev.profiles, [input.channel]: result },
                },
            );
            return result;
          }}
        />
      </>
    );
  return (
    <>
      {header}
      <fieldset disabled={busy} className="workspace">
        <aside>
          <div className="bar">
            <b>全部草稿 · {entries.size}</b>
            <span className="spacer" />
            <button
              title="导入本机 JSON"
              onClick={() => picker.current?.click()}
            >
              <Import />
              导入
            </button>
            <input
              hidden
              ref={picker}
              type="file"
              accept=".json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void run(() => importPack(f));
              }}
            />
            <button
              className="primary"
              onClick={() =>
                open(
                  local(
                    create("story-" + crypto.randomUUID().slice(0, 12)),
                    "new",
                  ),
                )
              }
            >
              <Plus />
              新建
            </button>
          </div>
          <div className="workspace-nav">
            <button
              className={"overview" + (!selected ? " active" : "")}
              onClick={() => {
                select("");
                notify("");
              }}
            >
              <CalendarDays />
              发布安排
              <span className="spacer" />
              {ordered.reduce((n, i) => n + pending(i).length, 0)}
            </button>
            <button className="overview" onClick={() => navigate("/channels")}>
              <SlidersHorizontal />
              渠道管理
            </button>
            <button
              className="overview stats-link"
              onClick={() => navigate("/stats")}
            >
              <ChartColumn />
              渠道统计
            </button>
          </div>
          <label className="search">
            <Search />
            <input
              aria-label="搜索文章"
              value={query}
              placeholder="搜索标题、成员、网址或渠道"
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="filters">
            {["全部", "未安排", "待发布", "已发布"].map((f) => (
              <button
                key={f}
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <nav>
            {list.map((t) => (
              <button
                key={t.source}
                className={selected === t.source ? "active" : ""}
                onClick={() => choose(t.source)}
              >
                <strong>{t.title || "无标题草稿"}</strong>
                <small>
                  {copies[t.source]?.dirty
                    ? "仅本机改动"
                    : t.version
                      ? "团队 v" + t.version
                      : "官网原稿"}
                  {t.live ? " · Blog 已发布" : ""}{" "}
                  <time dateTime={t.updated}>
                    {localInput(t.updated).slice(5, 10)}
                  </time>
                </small>
                {t.contributors && (
                  <small className="credit-line">
                    {t.contributors.creator && (
                      <span className="credit-person">
                        <MemberAvatar
                          name={t.contributors.creator}
                          avatarUrl={t.contributors.creatorAvatarUrl}
                          label="创建人"
                          size={20}
                        />
                        创建
                      </span>
                    )}
                    {(t.version > 1 || !t.contributors.creator) && (
                      <span className="credit-person">
                        <MemberAvatar
                          name={t.contributors.editor}
                          avatarUrl={t.contributors.editorAvatarUrl}
                          label="修改人"
                          size={20}
                        />
                        修改
                      </span>
                    )}
                  </small>
                )}
                {copies[t.source]?.dirty && (
                  <small className="credit-line">
                    <span className="credit-person">
                      <MemberAvatar
                        name={library.viewerName}
                        avatarUrl={library.viewerAvatarUrl}
                        label={localLabel(copies[t.source])}
                        size={20}
                      />
                      {localLabel(copies[t.source])}
                    </span>
                  </small>
                )}
                {!!pending(t).length && (
                  <small className="assigned">
                    待发布 ·{" "}
                    {pending(t)
                      .map((p) => displayName(p.channel, library.profiles))
                      .join("、")}
                  </small>
                )}
                {!!t.releases.filter((r) => r.channel !== "Blog").length && (
                  <small>
                    已发布 ·{" "}
                    {[
                      ...new Set(
                        t.releases
                          .filter((r) => r.channel !== "Blog")
                          .map((r) => displayName(r.channel, library.profiles)),
                      ),
                    ].join("、")}
                  </small>
                )}
              </button>
            ))}
            {!list.length && <p>暂无匹配的草稿</p>}
          </nav>
        </aside>
        <section className="desk">
          {message && !modal && <div role="status">{message}</div>}
          {!data ? (
            <Queue
              profiles={library.profiles}
              items={ordered}
              choose={choose}
            />
          ) : (
            <>
              <div className="bar tools">
                <small>
                  {busy
                    ? "正在处理…"
                    : row.dirty
                      ? "本机编辑中"
                      : row.version
                        ? "团队草稿 v" + row.version
                        : "官网原稿"}
                </small>
                <span className="spacer" />
                <button title="导出本机 JSON" onClick={() => download(data)}>
                  <Download />
                  导出
                </button>
                <button
                  disabled={
                    !!stale || !!row.diverged || (!row.dirty && !!row.version)
                  }
                  onClick={() =>
                    run(async () => {
                      await sync();
                      notify("已同步至团队");
                      await refresh();
                    })
                  }
                >
                  <CloudUpload />
                  同步
                </button>
                <button
                  className="primary"
                  disabled={!!stale || !!row.diverged || !target}
                  title={!target ? "请先在渠道管理中启用渠道" : undefined}
                  onClick={() => launch(target)}
                >
                  <Send />
                  发布管理
                </button>
              </div>
              {row.diverged && (
                <div role="status">
                  官网已另行更新，请先对照。
                  <button
                    onClick={() =>
                      run(async () => {
                        const s = await call<Draft>(
                          "?source=" + encodeURIComponent(selected) + "&site=1",
                        );
                        download(article.parse(s.data));
                      })
                    }
                  >
                    下载官网稿
                  </button>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "已对照官网并合并需要的内容？下一次同步将以当前官网版本为基准。",
                        )
                      )
                        save([{ ...row, diverged: false, dirty: true }]);
                    }}
                  >
                    已对照，保留本机编辑
                  </button>
                </div>
              )}
              {stale && (
                <div role="status">
                  远端有更新，请先导出本机备份。
                  <button
                    onClick={() =>
                      run(async () => {
                        const r = await remote(selected);
                        if (confirm("确认用远端版本替换本机副本？"))
                          open({ ...r, dirty: false });
                      })
                    }
                  >
                    重新载入远端
                  </button>
                </div>
              )}
              <div className="paper">
                <DraftActivity
                  key={selected}
                  entry={current}
                  draft={row}
                  viewer={library.viewerName}
                  viewerAvatarUrl={library.viewerAvatarUrl}
                  load={call}
                />
                <div className="bar tabs">
                  {locales.map((l) => (
                    <button
                      key={l}
                      aria-pressed={lang === l}
                      onClick={() => language(l)}
                    >
                      {languages[l]}
                    </button>
                  ))}
                  <span className="spacer" />
                  {["预览", "编辑", "渠道安排", "渠道笔记"].map((t) => (
                    <button
                      key={t}
                      aria-pressed={tab === t}
                      onClick={() => show(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {tab === "渠道安排" ? (
                  <Planner
                    key={selected}
                    profiles={library.profiles}
                    manage={() => navigate("/channels")}
                    plans={data.plans ?? []}
                    history={current?.releases ?? []}
                    change={(plans) => edit({ plans })}
                    launch={launch}
                    blocked={!!stale || !!row.diverged}
                  />
                ) : tab === "编辑" ? (
                  <>
                    <input
                      className="title"
                      aria-label="标题"
                      placeholder="文章标题"
                      value={part.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                    <textarea
                      className="summary"
                      rows={2}
                      aria-label="摘要"
                      placeholder="写一段摘要…"
                      value={part.summary}
                      onChange={(e) => change({ summary: e.target.value })}
                    />
                    <div className="bar meta">
                      <label>
                        发布日期{" "}
                        <input
                          aria-label="发布日期"
                          type="date"
                          value={data.publishedAt?.slice(0, 10) ?? ""}
                          onChange={(e) =>
                            edit({
                              publishedAt: e.target.value
                                ? e.target.value + "T12:00:00.000Z"
                                : null,
                            })
                          }
                        />
                      </label>
                      <span className="spacer" />
                      <label className="attach">
                        <Paperclip />
                        本机插图
                        <input
                          type="file"
                          hidden
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void run(() => attach(f));
                          }}
                        />
                      </label>
                    </div>
                    {data.coverImageUrl && (
                      <input
                        aria-label="封面说明"
                        placeholder="封面说明"
                        value={part.coverAlt}
                        onChange={(e) => change({ coverAlt: e.target.value })}
                      />
                    )}
                    <textarea
                      className="body"
                      aria-label="正文"
                      placeholder="使用 Markdown 写作…"
                      value={part.bodyMarkdown}
                      onChange={(e) => change({ bodyMarkdown: e.target.value })}
                    />
                  </>
                ) : tab === "渠道笔记" ? (
                  <textarea
                    className="body"
                    aria-label="渠道笔记"
                    value={data.notes}
                    placeholder="视频号脚本、社交文案与发布备注。随草稿同步，不进入官网正文。"
                    onChange={(e) => edit({ notes: e.target.value })}
                  />
                ) : (
                  <>
                    <div className="bar previewOptions">
                      <small>{part.bodyMarkdown.length} 字符 · 预览</small>
                      <span className="spacer" />
                      <button
                        aria-label="桌面预览"
                        aria-pressed={!mobile}
                        onClick={() => setMobile(false)}
                      >
                        <Monitor />
                      </button>
                      <button
                        aria-label="手机预览"
                        aria-pressed={mobile}
                        onClick={() => setMobile(true)}
                      >
                        <Smartphone />
                      </button>
                    </div>
                    <ArticlePreview data={data} part={part} mobile={mobile} />
                  </>
                )}
              </div>
            </>
          )}
        </section>
        {modal && (
          <div className="shade">
            <section role="dialog" aria-modal="true" aria-label="发布管理">
              <div className="bar">
                <h2>发布管理</h2>
                <span className="spacer" />
                <button aria-label="关闭" onClick={() => dialog(false)}>
                  <X />
                </button>
              </div>
              <p>{main(data).title || "无标题草稿"}</p>
              <small>
                {row.live ? "Blog 已有公开版本" : "Blog 尚未发布"} ·
                主稿始终保留为草稿
              </small>
              <select
                aria-label="发布渠道"
                value={channel}
                onChange={(e) => {
                  destination(e.target.value as Destination);
                  link("");
                  review(false);
                  notify("");
                }}
              >
                {available.map((c) => (
                  <option key={c} value={c}>
                    {displayName(c, library.profiles)}
                  </option>
                ))}
              </select>
              {!available.includes(channel) && (
                <p role="alert">该渠道已暂停，请重新选择。</p>
              )}
              <ChannelInfo id={channel} profile={library.profiles[channel]} />
              <button
                className="planlink"
                onClick={() => {
                  dialog(false);
                  show("渠道安排");
                }}
              >
                <CalendarDays />
                选择渠道与安排时间
              </button>
              {channel === "Blog" ? (
                <>
                  {!library.release && <p>当前环境未开启官网发布。</p>}
                  {!!needs.length && (
                    <p>待补全 · {needs.map((l) => languages[l]).join(" / ")}</p>
                  )}
                  {!data.publishedAt && <p>请填写发布日期。</p>}
                  <label>
                    <input
                      type="checkbox"
                      checked={reviewed}
                      onChange={(e) => review(e.target.checked)}
                    />{" "}
                    我已逐一审阅中、英、葡三语内容，确认公开发布。
                  </label>
                </>
              ) : (
                <>
                  <p>在渠道发布后粘贴公开链接。这里只记录发布结果。</p>
                  <input
                    type="url"
                    aria-label="发布链接"
                    placeholder="https://"
                    value={url}
                    onChange={(e) => link(e.target.value)}
                  />
                </>
              )}
              {recorded && (
                <p>
                  当前版本已登记此渠道。再次发布请在「渠道安排」中新建安排。
                </p>
              )}
              {message && <p role="status">{message}</p>}
              <button
                className="primary"
                disabled={
                  !available.includes(channel) ||
                  recorded ||
                  (channel === "Blog"
                    ? !library.release ||
                      !reviewed ||
                      !!needs.length ||
                      !data.publishedAt
                    : !url.startsWith("https://"))
                }
                onClick={() => run(send)}
              >
                {row.dirty || !row.version ? "同步并" : ""}
                {channel === "Blog" ? "发布到官网" : "保存渠道记录"}
              </button>
              {current?.releases.map((r) => (
                <a
                  key={r.channel + r.version}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {displayName(r.channel, library.profiles)} · v{r.version} ·{" "}
                  {r.created.slice(0, 10)} ↗
                </a>
              ))}
            </section>
          </div>
        )}
      </fieldset>
    </>
  );
}
