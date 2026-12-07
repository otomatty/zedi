import type { StorageAdapter } from "./StorageAdapter";
import { IndexedDBStorageAdapter } from "./IndexedDBStorageAdapter";

export function createStorageAdapter(): StorageAdapter {
  return new IndexedDBStorageAdapter();
}
