import type { Folder } from '../db/schema';

export const childrenOf = (all: Folder[], parentId: number | null) => all.filter(f => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, 'de'));
/** Ordner + alle Unterordner (IDs). */
export const descendants = (all: Folder[], id: number): number[] => [id, ...childrenOf(all, id).flatMap(c => descendants(all, c.id!))];
export const folderPath = (all: Folder[], id: number | null | undefined): string => {
  const parts: string[] = []; let cur = id ? all.find(f => f.id === id) : undefined, guard = 0;
  while (cur && guard++ < 50) { parts.unshift(cur.name); cur = cur.parentId ? all.find(f => f.id === cur!.parentId) : undefined; }
  return parts.join(' / ');
};
/** Flache Liste mit Einrückungstiefe (für Baum und Auswahlfelder). */
export const flatTree = (all: Folder[], parentId: number | null = null, depth = 0): { folder: Folder; depth: number }[] =>
  childrenOf(all, parentId).flatMap(f => [{ folder: f, depth }, ...flatTree(all, f.id!, depth + 1)]);
