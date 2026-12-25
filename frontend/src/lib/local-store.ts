import { useSyncExternalStore } from "react";

/** A small localStorage list shared across pages and tabs. */
export function createLocalList<T>(key: string, isItem: (value: unknown) => value is T) {
  const empty: T[] = [];
  const listeners = new Set<() => void>();
  let raw: string | null | undefined;
  let items = empty;

  function read(): T[] {
    if (typeof window === "undefined") return empty;
    let stored: string | null;
    try {
      stored = window.localStorage.getItem(key);
    } catch {
      return items;
    }
    if (stored === raw) return items;
    raw = stored;
    try {
      const parsed: unknown = JSON.parse(stored ?? "[]");
      items = Array.isArray(parsed) ? parsed.filter(isItem) : empty;
    } catch {
      items = empty;
    }
    return items;
  }

  function write(next: T[]) {
    const value = JSON.stringify(next);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      throw new Error("This browser could not save the change. Free up site storage and try again.");
    }
    raw = value;
    items = next;
    listeners.forEach((listener) => listener());
  }

  function subscribe(listener: () => void) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }

  return { read, write, useItems: () => useSyncExternalStore(subscribe, read, () => empty) };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
