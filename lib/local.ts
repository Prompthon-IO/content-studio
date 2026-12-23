import type { Draft } from "./model";
export type Local = Draft & {
  dirty: boolean;
  origin?: "new" | "import";
};
export function openCache(team: string, actor: string) {
  return new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open("studio:" + team + ":" + actor, 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("articles", { keyPath: "data.sourceKey" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
export async function cache(db: IDBDatabase, rows?: Local[]) {
  return new Promise<Local[]>((ok, fail) => {
    const tx = db.transaction("articles", rows ? "readwrite" : "readonly");
    const store = tx.objectStore("articles");
    if (rows) for (const row of rows) store.put(row);
    const list = rows ? null : store.getAll();
    tx.oncomplete = () => ok(list?.result ?? []);
    tx.onabort = () => fail(Error("本机空间不足，请立即导出副本"));
  });
}
