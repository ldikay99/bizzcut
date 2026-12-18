import { normPath } from '../util/ids.js';
import { sha1 } from '../util/fsx.js';

/**
 * Remembers what the server itself wrote to watched files, so the file watcher can tell the server's own
 * writes (already broadcast with source "api") from external edits (the AI editing plan.json directly).
 * Matching is by content hash, not by timing, so slow file systems and debounce windows cannot confuse it.
 */
export class SelfWrites {
  private recent = new Map<string, { hash: string; at: number }[]>();

  note(file: string, content: string | Buffer): void {
    const k = normPath(file);
    const list = (this.recent.get(k) ?? []).filter((x) => Date.now() - x.at < 60_000);
    list.push({ hash: sha1(content), at: Date.now() });
    this.recent.set(k, list.slice(-8));
  }

  /** True when `content` is something the server wrote to `file` recently. */
  isOwn(file: string, content: string | Buffer): boolean {
    const list = this.recent.get(normPath(file));
    if (!list) return false;
    const h = sha1(content);
    return list.some((x) => x.hash === h && Date.now() - x.at < 60_000);
  }
}
