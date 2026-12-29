import type { Project } from "./creative";

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("seeker-creative", 2);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains("projects"))
      request.result.createObjectStore("projects", { keyPath: "id" });
    request.result.createObjectStore("media", { keyPath: "id" });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const stored = new Map<string, File[]>();

// 文稿修改时避免反复写入音视频。文件列表只在替换、添加和重排时创建新引用。
export async function projectsDB(
  change?: Project | string | Project[],
): Promise<Project[]> {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      ["projects", "media"],
      change ? "readwrite" : "readonly",
    );
    const table = tx.objectStore("projects");
    const media = tx.objectStore("media");
    if (typeof change === "string") {
      table.delete(change);
      media.delete(change);
    } else if (Array.isArray(change)) {
      // 任意一项失败时整个改编批次回滚，已有项目不可覆盖。
      try {
        for (const { files, ...metadata } of change) {
          media.add({ id: metadata.id, files });
          table.add(metadata);
        }
      } catch (error) {
        tx.abort();
        reject(error);
        return;
      }
    } else if (change) {
      const { files, ...metadata } = change;
      if (stored.get(change.id) !== files) media.put({ id: change.id, files });
      table.put(metadata);
    }
    const read = change ? undefined : table.getAll();
    const assets = change ? undefined : media.getAll();
    tx.oncomplete = () => {
      if (typeof change === "string") stored.delete(change);
      else if (Array.isArray(change))
        for (const p of change) stored.set(p.id, p.files);
      else if (change) stored.set(change.id, change.files);
      for (const item of assets?.result ?? []) stored.set(item.id, item.files);
      // 旧版项目仍内嵌文件，第一次编辑时再迁移到独立表。
      resolve(
        (read?.result ?? []).map((p: Project) => ({
          ...p,
          files: stored.get(p.id) ?? p.files ?? [],
        })),
      );
    };
    tx.onabort = () => reject(tx.error);
  });
}
