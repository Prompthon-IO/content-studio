"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Plus,
  ChartColumn,
  ArrowUpRight,
  Check,
  Clock3,
  Globe2,
  MessagesSquare,
  Video,
  Camera,
  NotebookText,
  ClipboardCheck,
  UsersRound,
} from "lucide-react";
import {
  channels,
  kind,
  type Destination,
  type Channel,
  type Entry,
} from "../lib/model";
import {
  defaults,
  accounts,
  guide,
  directory,
  settings,
  type Profile,
  type Profiles,
  type SettingUpdate,
} from "../lib/channels";
import { pending } from "../lib/planning";

const marks = {
  Blog: [Globe2, "var(--accent)"],
  微信公众号: [MessagesSquare, "#148750"],
  视频号: [Video, "#ce660e"],
  Instagram: [Camera, "#be3972"],
  LinkedIn: ["in", "#1466aa"],
  X: ["𝕏", "#111111"],
  小红书: [NotebookText, "#d83c4f"],
} as const;
export function Mark({ channel }: { channel: Channel }) {
  const [Icon, background] = marks[channel];
  return (
    <span className="channel-mark" style={{ background }} aria-hidden="true">
      {typeof Icon === "string" ? Icon : <Icon />}
    </span>
  );
}

export function AccountLinks({
  id,
  profile,
  studio,
}: {
  id: Destination;
  profile: Profile;
  studio?: () => void;
}) {
  const { portal } = guide(id, profile.data);
  const url = profile.data.url || (id === "Blog" ? directory.Blog.home : "");
  return (
    <div className="account-links">
      {url && (
        <a href={url} title={url} target="_blank" rel="noopener noreferrer">
          查看主页 <ArrowUpRight />
        </a>
      )}
      {id === "Blog" ? (
        studio ? (
          <button type="button" onClick={studio}>
            去工作室
          </button>
        ) : (
          <small>工作室内发布</small>
        )
      ) : portal ? (
        <a
          href={portal}
          title={portal}
          target="_blank"
          rel="noopener noreferrer"
        >
          发布入口 <ArrowUpRight />
        </a>
      ) : (
        <small>待填写发布入口</small>
      )}
    </div>
  );
}
export function ChannelInfo({
  id,
  profile,
}: {
  id: Destination;
  profile: Profile;
}) {
  if (!profile) return <small>此账号不在当前团队，请重新选择。</small>;
  const { owner, checklist } = profile.data;
  return (
    <div className="channel-info">
      {owner && <span>负责人 · {owner}</span>}
      <AccountLinks id={id} profile={profile} />
      <details>
        <summary>如何登录和发布</summary>
        <p>{guide(id, profile.data).how}</p>
      </details>
      {checklist && (
        <details>
          <summary>发布前检查</summary>
          <p>{checklist}</p>
        </details>
      )}
    </div>
  );
}
export function ChannelManager({
  initial,
  stats,
  profiles,
  items,
  release,
  back,
  save,
}: {
  initial: Destination;
  stats: () => void;
  profiles: Profiles;
  items: Entry[];
  release: boolean;
  back: () => void;
  save: (input: SettingUpdate) => Promise<Profile>;
}) {
  const [channel, select] = useState<Destination>(
    profiles[initial] ? initial : "Blog",
  );
  const [base, setBase] = useState(profiles[channel]);
  const [draft, setDraft] = useState(base.data);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(base.data);
  const adding = !profiles[channel];
  const stale = !adding && base.version !== profiles[channel].version;
  const type = kind(channel);
  const all = accounts(profiles);
  const siblings = all.filter((c) => kind(c) === type);
  function add() {
    if (!discard()) return;
    load(`${type}:${crypto.randomUUID()}`);
  }
  const enabled = all.filter((c) => profiles[c].data.enabled).length;
  const count = items.filter((i) =>
    pending(i).some((p) => p.channel === channel),
  ).length;
  const blog = channel === "Blog";
  const preview = settings.safeParse(draft);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  function discard() {
    return !dirty || window.confirm("放弃当前渠道尚未保存的修改？");
  }
  function load(c: Destination) {
    const profile = profiles[c] ?? defaults(c);
    select(c);
    setBase(profile);
    setDraft(profile.data);
    setError("");
    setSaved(false);
  }
  function update(patch: Partial<Profile["data"]>) {
    setDraft({ ...draft, ...patch });
    setError("");
    setSaved(false);
  }
  async function submit() {
    const result = settings.safeParse(draft);
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    if (channel !== type && !result.data.account) {
      setError("请填写账号名称");
      return;
    }
    if (
      result.data.account &&
      siblings.some(
        (c) =>
          c !== channel &&
          profiles[c].data.account.toLowerCase() ===
            result.data.account.toLowerCase(),
      )
    ) {
      setError("这个名称已在同一平台使用，请换一个便于区分的名称。");
      return;
    }
    setSaving(true);
    try {
      const updated = await save({
        channel,
        data: result.data,
        version: base.version,
      });
      setBase(updated);
      setDraft(updated.data);
      setSaved(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="channels-page">
      <aside className="channel-side">
        <div className="manager-nav">
          <button
            className="back-studio"
            disabled={saving}
            onClick={() => {
              if (discard()) back();
            }}
          >
            <ArrowLeft />
            返回工作室
          </button>
          <button
            disabled={saving}
            onClick={() => {
              if (discard()) stats();
            }}
          >
            <ChartColumn />
            渠道统计
          </button>
        </div>
        <div className="bar">
          <h1>渠道管理</h1>
          <span className="spacer" />
          <small>
            已启用 {enabled} / {all.length}
          </small>
        </div>
        <div className="channel-list" role="group" aria-label="渠道类型">
          {channels.map((c) => {
            const group = all.filter((id) => kind(id) === c);
            const active = group.filter(
              (id) => profiles[id].data.enabled,
            ).length;
            return (
              <button
                key={c}
                disabled={saving}
                aria-pressed={type === c}
                onClick={() => {
                  if (type !== c && discard()) load(c);
                }}
              >
                <Mark channel={c} />
                <span>
                  {c}
                  <small>
                    {group.length} 个账号 · {active} 个启用
                  </small>
                </span>
                <i
                  className={active ? "on" : ""}
                  title={active ? "已启用" : "已暂停"}
                />
              </button>
            );
          })}
        </div>
      </aside>
      <section className="channel-detail" key={type}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty && !saving && !stale) void submit();
          }}
        >
          <fieldset disabled={saving}>
            <div className="bar channel-heading">
              <Mark channel={type} />
              <div>
                <h2>{type}</h2>
                <small>适合发布{directory[type].fit}</small>
              </div>
              <span className="spacer" />
              <button
                type="button"
                className="primary"
                onClick={add}
                disabled={adding}
              >
                <Plus />
                添加账号
              </button>
            </div>
            <div className="account-picker" role="group" aria-label="选择账号">
              {siblings.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={channel === c}
                  onClick={() => {
                    if (channel !== c && discard()) load(c);
                  }}
                >
                  {profiles[c].data.account ||
                    (c === "Blog" ? "Prompthon.io" : "默认账号")}
                  {!profiles[c].data.enabled ? " · 暂停" : ""}
                </button>
              ))}
              {adding && (
                <button type="button" aria-pressed="true">
                  新账号
                </button>
              )}
            </div>
            <div className="bar account-status">
              <small>
                {blog
                  ? release
                    ? "三语审核后发布到官网"
                    : "官网发布未在当前环境开启"
                  : "手动发布后登记链接"}{" "}
                · {count} 个待发布
              </small>
              <span className="spacer" />
              <button
                type="button"
                className="toggle"
                role="switch"
                aria-label="启用渠道"
                aria-checked={draft.enabled}
                onClick={() => update({ enabled: !draft.enabled })}
              >
                {draft.enabled ? "已启用" : "已暂停"}
                <span />
              </button>
            </div>
            <AccountLinks
              id={channel}
              profile={{
                version: base.version,
                data: preview.success ? preview.data : base.data,
              }}
              studio={() => {
                if (discard()) back();
              }}
            />
            {!draft.enabled && (
              <p className="pause-hint">
                暂停后不能新增安排、发布或登记链接，已有排期和记录会保留。
              </p>
            )}
            <h3>
              <UsersRound />
              账号与负责人
            </h3>
            <div className="profile-fields">
              <label>
                {blog ? "站点名称" : "账号名称"}
                <input
                  key={channel}
                  autoFocus={adding}
                  required={channel !== type}
                  maxLength={100}
                  value={draft.account}
                  placeholder={blog ? "例如 Prompthon Blog" : "名称或 @账号"}
                  onChange={(e) => update({ account: e.target.value })}
                />
              </label>
              <label>
                负责人
                <input
                  value={draft.owner}
                  maxLength={80}
                  placeholder="姓名或团队昵称"
                  onChange={(e) => update({ owner: e.target.value })}
                />
              </label>
              <label className={blog ? "wide" : ""}>
                {blog ? "站点首页" : "账号主页"}
                <input
                  type="url"
                  value={draft.url}
                  maxLength={500}
                  placeholder="https://"
                  onChange={(e) => update({ url: e.target.value })}
                />
              </label>
              {!blog && (
                <label>
                  发布入口
                  <input
                    type="url"
                    maxLength={500}
                    placeholder={directory[type].portal ?? "https://"}
                    value={draft.portal}
                    onChange={(e) => update({ portal: e.target.value })}
                  />
                </label>
              )}
            </div>
            <small>
              链接仅供团队打开，请勿填写密码、令牌或带登录信息的地址。
            </small>
            <h3>
              如何登录和发布
              <button
                type="button"
                onClick={() => update({ instructions: "" })}
              >
                恢复建议
              </button>
            </h3>
            <textarea
              key={"how" + channel}
              aria-label="如何登录和发布"
              maxLength={1600}
              rows={3}
              value={
                draft.instructions === " " ? "" : guide(channel, draft).how
              }
              onChange={(e) => update({ instructions: e.target.value || " " })}
            />
            <h3>
              <Clock3 />
              新增安排的默认值
            </h3>
            <div className="profile-fields timing">
              <label>
                常用时间
                <input
                  type="time"
                  value={draft.time}
                  onChange={(e) => update({ time: e.target.value })}
                />
              </label>
              <label>
                默认备注
                <input
                  maxLength={300}
                  value={draft.note}
                  placeholder="例如，发布后将链接发给负责人"
                  onChange={(e) => update({ note: e.target.value })}
                />
              </label>
            </div>
            <small>
              按设备时区预填下一次该时间，留空则时间待定。已有安排不变，到点需手动发布。
            </small>
            <h3>
              <ClipboardCheck />
              发布前检查
              <button
                type="button"
                onClick={() =>
                  update({ checklist: defaults(channel).data.checklist })
                }
              >
                恢复建议
              </button>
            </h3>
            <textarea
              aria-label="发布前检查"
              maxLength={1000}
              rows={3}
              placeholder="填写该渠道的配图、文案或审核要求"
              value={draft.checklist}
              onChange={(e) => update({ checklist: e.target.value })}
            />
            {stale && (
              <div role="alert">
                团队设置有更新。请保留需要的修改后，
                <button type="button" onClick={() => load(channel)}>
                  载入最新设置
                </button>
              </div>
            )}
            {error && !stale && <div role="alert">{error}</div>}
            <div className="bar save-profile">
              <small aria-live="polite">
                {saved
                  ? "已保存到团队"
                  : dirty
                    ? "有未保存的修改"
                    : "设置由团队共享"}
              </small>
              <span className="spacer" />
              <button
                type="button"
                disabled={!dirty && !adding}
                onClick={() => load(adding ? type : channel)}
              >
                取消
              </button>
              <button
                type="submit"
                className="primary"
                disabled={!dirty || stale}
              >
                <Check />
                {saving ? "保存中…" : "保存设置"}
              </button>
            </div>
          </fieldset>
        </form>
      </section>
    </main>
  );
}
