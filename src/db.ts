// 家計簿のデータはこの端末のブラウザ（IndexedDB）にだけ置く。
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Entry, EntryDraft } from "./types";

interface KakeiboDB extends DBSchema {
  entries: { key: string; value: Entry; indexes: { date: string } };
}

let dbPromise: Promise<IDBPDatabase<KakeiboDB>> | null = null;

function db() {
  dbPromise ??= openDB<KakeiboDB>("receipt-kakeibo", 1, {
    upgrade(database) {
      const store = database.createObjectStore("entries", { keyPath: "id" });
      store.createIndex("date", "date");
    },
  });
  return dbPromise;
}

export async function listEntries(): Promise<Entry[]> {
  const all = await (await db()).getAll("entries");
  return all.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

export async function addEntry(draft: EntryDraft): Promise<Entry> {
  const now = Date.now();
  const entry: Entry = { ...draft, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
  await (await db()).put("entries", entry);
  return entry;
}

export async function updateEntry(entry: Entry): Promise<void> {
  await (await db()).put("entries", { ...entry, updatedAt: Date.now() });
}

export async function deleteEntry(id: string): Promise<void> {
  await (await db()).delete("entries", id);
}

export async function clearEntries(): Promise<void> {
  await (await db()).clear("entries");
}

/** バックアップの読み込み。同じ id は上書きする。 */
export async function importEntries(entries: Entry[]): Promise<number> {
  const tx = (await db()).transaction("entries", "readwrite");
  for (const entry of entries) await tx.store.put(entry);
  await tx.done;
  return entries.length;
}
