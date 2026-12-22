"use client";
import { ChannelInfo } from "./channel-manager";
import {
  displayName,
  accounts,
  defaults,
  type Profiles,
} from "../lib/channels";
import { useState } from "react";
import {
  CalendarDays,
  ArrowUpRight,
  Check,
  Plus,
  ChevronRight,
} from "lucide-react";
import {
  type Plan,
  type Destination,
  type Entry,
  type Release,
} from "../lib/model";
import {
  arrange,
  completed,
  localInput,
  pending,
  utcInput,
  when,
} from "../lib/planning";

export function Planner({
  profiles,
  manage,
  plans,
  history,
  change,
  launch,
  blocked,
}: {
  profiles: Profiles;
  manage: () => void;
  plans: Plan[];
  history: Release[];
  change: (items: Plan[]) => void;
  launch: (c: Destination) => void;
  blocked: boolean;
}) {
  const [error, setError] = useState("");
  const channels = [
    ...new Set([...accounts(profiles), ...plans.map((p) => p.channel)]),
  ];
  function update(id: string, patch: Partial<Plan>) {
    change(plans.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }
  return (
    <section className="planner">
      <div className="bar">
        <h2>发布渠道</h2>
        <button className="planlink" onClick={manage}>
          渠道管理
        </button>
        <span className="spacer" />
        <small>
          已选 {plans.length} / {channels.length}
        </small>
      </div>
      <p>选择一个或多个渠道，按本机时间安排。到点后需手动发布。</p>
      <div className="choices">
        {channels.map((c) => {
          const cfg = profiles[c]?.data ?? {
            ...defaults(c).data,
            enabled: false,
          };
          const active = plans.some((p) => p.channel === c);
          return (
            <button
              key={c}
              disabled={!active && !cfg.enabled}
              aria-pressed={active}
              onClick={() => {
                change(arrange(plans, c, !active, cfg));
                setError("");
              }}
            >
              {active ? <Check /> : <Plus />}
              {displayName(c, profiles)}
              {!cfg.enabled ? " · 已暂停" : ""}
            </button>
          );
        })}
      </div>
      <div className="bar">
        <CalendarDays size={16} />
        <small>
          {Intl.DateTimeFormat().resolvedOptions().timeZone} ·
          安排先存本机，点击同步后团队可见
        </small>
      </div>
      {error && <p role="alert">{error}</p>}
      {plans.map((p) => {
        const cfg = profiles[p.channel]?.data ?? {
          ...defaults(p.channel).data,
          enabled: false,
        };
        const published = completed(p, history);
        return (
          <section className="slot" key={p.id}>
            <div className="bar">
              <b>{displayName(p.channel, profiles)}</b>
              <small className="chip">
                {published ? "已发布" : p.at ? "已排期" : "待定时间"}
              </small>
              <span className="spacer" />
              {!cfg.enabled ? (
                <small>已暂停</small>
              ) : published ? (
                <button
                  onClick={() => change(arrange(plans, p.channel, true, cfg))}
                >
                  再次安排
                </button>
              ) : (
                <button disabled={blocked} onClick={() => launch(p.channel)}>
                  {p.channel === "Blog" ? "审核并发布" : "登记发布链接"}
                  <ChevronRight />
                </button>
              )}
            </div>
            <ChannelInfo id={p.channel} profile={profiles[p.channel]} />
            {published ? (
              <a href={published.url} target="_blank" rel="noreferrer">
                查看发布记录 · v{published.version} <ArrowUpRight size={14} />
              </a>
            ) : (
              <div className="planfields">
                <label>
                  计划时间
                  <input
                    type="datetime-local"
                    aria-label={displayName(p.channel, profiles) + "计划时间"}
                    min="2000-01-01T00:00"
                    max="9999-12-31T23:59"
                    value={localInput(p.at)}
                    onChange={(e) => {
                      try {
                        update(p.id, { at: utcInput(e.target.value) });
                        setError("");
                      } catch {
                        setError("请选择有效的本地时间");
                      }
                    }}
                  />
                </label>
                <label>
                  渠道备注
                  <input
                    aria-label={displayName(p.channel, profiles) + "备注"}
                    placeholder="例如，负责人或配图要求"
                    maxLength={300}
                    value={p.note}
                    onChange={(e) => update(p.id, { note: e.target.value })}
                  />
                </label>
              </div>
            )}
          </section>
        );
      })}
      {!!history.length && (
        <>
          <h3>发布记录</h3>
          {history.map((r) => (
            <a
              className="history"
              key={r.channel + r.version}
              href={r.url}
              target="_blank"
              rel="noreferrer"
            >
              {displayName(r.channel, profiles)} · v{r.version} ·{" "}
              {when(r.created)} <ArrowUpRight size={14} />
            </a>
          ))}
        </>
      )}
    </section>
  );
}

export function Queue({
  profiles,
  items,
  choose,
}: {
  profiles: Profiles;
  items: Entry[];
  choose: (id: string, tab: string) => void;
}) {
  const tasks = items.flatMap((entry) =>
    pending(entry).map((plan) => ({ entry, plan })),
  );
  tasks.sort(
    (a, b) =>
      (a.plan.at ? Date.parse(a.plan.at) : Infinity) -
      (b.plan.at ? Date.parse(b.plan.at) : Infinity),
  );
  const planned = tasks.filter((t) => t.plan.at).length;
  return (
    <section className="queue">
      <div className="bar">
        <h1>发布安排</h1>
        <span className="spacer" />
        <CalendarDays />
      </div>
      <p>
        {planned} 个已排期 · {tasks.length - planned} 个时间待定 ·{" "}
        {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </p>
      {tasks.map(({ entry, plan }) => (
        <button
          className="task"
          key={entry.source + plan.id}
          onClick={() => choose(entry.source, "渠道安排")}
        >
          <span className="chip">
            {displayName(plan.channel, profiles)}
            {profiles[plan.channel]?.data.enabled ? "" : " · 已暂停"}
          </span>
          <span>
            <strong>{entry.title || "无标题草稿"}</strong>
            <small>
              {when(plan.at)}
              {plan.note ? " · " + plan.note : ""}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {!tasks.length && (
        <div className="queue-empty">
          暂无待发布的安排。打开文章预览，选择「渠道安排」即可添加。
        </div>
      )}
      <h2>最近编辑</h2>
      {items.slice(0, 8).map((t) => (
        <button
          className="task"
          key={t.source}
          onClick={() => choose(t.source, "预览")}
        >
          <span>
            <strong>{t.title || "无标题草稿"}</strong>
            <small>
              {when(t.updated)} ·{" "}
              {t.plans.length
                ? t.plans
                    .map((p) => displayName(p.channel, profiles))
                    .join("、")
                : "未安排渠道"}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
}
