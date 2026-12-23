"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, History, X } from "lucide-react";
import {
  languages,
  type Article,
  type Entry,
  type VersionInfo,
} from "../lib/model";
import { when } from "../lib/planning";
import type { Local } from "../lib/local";
import { ArticlePreview } from "./article-preview";
import { MemberAvatar } from "./member-avatar";

type Load = <T>(path: string) => Promise<T>;

export function localLabel(draft: Local) {
  if (!draft.version && draft.origin === "import") return "本机导入";
  if (!draft.version && draft.origin === "new") return "本机创建";
  return "本机修改";
}

export function DraftActivity({
  entry,
  draft,
  viewer,
  viewerAvatarUrl,
  load,
}: {
  entry?: Entry;
  draft: Local;
  viewer: string;
  viewerAvatarUrl?: string | null;
  load: Load;
}) {
  const [open, setOpen] = useState(false);
  const team = entry?.contributors;
  return (
    <div className="draft-activity">
      <div className="draft-credits">
        {team && (
          <div>
            <span className="credit-person">
              <MemberAvatar
                name={team.creator}
                avatarUrl={team.creatorAvatarUrl}
                label="创建人"
              />
              创建{team.created ? " · " + when(team.created) : ""}
            </span>
            <span className="credit-person">
              <MemberAvatar
                name={team.editor}
                avatarUrl={team.editorAvatarUrl}
                label="修改人"
              />
              修改 · {when(entry.updated)}
            </span>
          </div>
        )}
        {draft.dirty ? (
          <div className="local-credit">
            <span className="credit-person">
              <MemberAvatar
                name={viewer}
                avatarUrl={viewerAvatarUrl}
                label={localLabel(draft)}
              />
              {localLabel(draft)}
            </span>
            <span>{when(draft.updated)} · 未同步</span>
          </div>
        ) : !team && !draft.version ? (
          <span>官网原稿 · 暂无团队版本</span>
        ) : null}
      </div>
      {!!entry?.version && (
        <button
          className="history-toggle"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <History />
          版本历史
        </button>
      )}
      {open && entry && (
        <HistoryDialog
          source={entry.source}
          load={load}
          close={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function HistoryDialog({
  source,
  load,
  close,
}: {
  source: string;
  load: Load;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<VersionInfo[]>();
  const [selected, setSelected] = useState<{
    info: VersionInfo;
    data: Article;
  }>();
  const [language, setLanguage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = "?source=" + encodeURIComponent(source);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let current = true;
    load<VersionInfo[]>(path + "&history=1").then(
      (items) => current && setVersions(items),
      (e) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [path]);
  async function view(info: VersionInfo) {
    setBusy(true);
    setError("");
    try {
      const data = await load<Article>(path + "&version=" + info.version);
      setLanguage(
        data.localizations.findIndex((l) => l.locale === data.sourceLocale),
      );
      setSelected({ info, data });
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取版本失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="version-dialog"
      aria-labelledby="history-title"
      ref={dialog}
      onCancel={close}
    >
      <div className="bar">
        {selected && (
          <button
            aria-label="返回版本历史"
            onClick={() => setSelected(undefined)}
          >
            <ArrowLeft />
          </button>
        )}
        <h2 id="history-title">
          {selected ? "v" + selected.info.version + " · 只读预览" : "版本历史"}
        </h2>
        <span className="spacer" />
        <button aria-label="关闭版本历史" onClick={close}>
          <X />
        </button>
      </div>
      <div className="version-content">
        {error && <p role="alert">{error}</p>}
        {selected ? (
          <>
            <p className="credit-person">
              <MemberAvatar
                name={selected.info.author}
                avatarUrl={selected.info.avatarUrl}
                label="提交人"
                size={30}
              />
              提交 · {when(selected.info.created)}
            </p>
            <div className="bar">
              {selected.data.localizations.map((part, i) => (
                <button
                  key={part.locale}
                  aria-pressed={language === i}
                  onClick={() => setLanguage(i)}
                >
                  {languages[part.locale]}
                </button>
              ))}
            </div>
            <ArticlePreview
              data={selected.data}
              part={selected.data.localizations[language]}
            />
            {selected.data.notes && (
              <details>
                <summary>渠道笔记</summary>
                <p>{selected.data.notes}</p>
              </details>
            )}
          </>
        ) : (
          <>
            <p>首次同步的人记录为团队创建人。每个版本显示当时的提交人。</p>
            {!error && !versions && <p>正在读取版本…</p>}
            {busy && <p role="status">正在打开版本…</p>}
            {versions?.length === 0 && <p>暂无团队版本</p>}
            {versions?.map((v, index) => (
              <button
                className="version-row"
                disabled={busy}
                key={v.version}
                onClick={() => view(v)}
              >
                <span className="version-number">v{v.version}</span>
                <MemberAvatar
                  name={v.author}
                  avatarUrl={v.avatarUrl}
                  label={v.version === 1 ? "创建人" : "提交人"}
                  size={30}
                />
                <span className="version-person">
                  {v.version === 1 ? "创建团队草稿" : "提交"}
                  <time dateTime={v.created}>{when(v.created)}</time>
                </span>
                {!index && <span className="chip">最新</span>}
                <ChevronRight />
              </button>
            ))}
          </>
        )}
      </div>
    </dialog>
  );
}
