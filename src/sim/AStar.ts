import type { WorldData } from "../world/WorldGen";
import { getTile } from "../world/WorldGen";

type Node = { x: number; y: number; f: number; g: number; h: number; parent?: Node };

function key(x: number, y: number): string {
  return `${x},${y}`;
}

export function aStar(world: WorldData, start: { x: number; y: number }, goal: { x: number; y: number }, maxIter = 4000): { x: number; y: number }[] {
  if (start.x === goal.x && start.y === goal.y) return [start];

  const open = new Map<string, Node>();
  const closed = new Set<string>();

  const h0 = Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y);
  open.set(key(start.x, start.y), { x: start.x, y: start.y, g: 0, h: h0, f: h0 });

  let it = 0;
  while (open.size > 0 && it++ < maxIter) {
    // pick best f
    let cur: Node | null = null;
    for (const n of open.values()) {
      if (!cur || n.f < cur.f) cur = n;
    }
    if (!cur) break;
    open.delete(key(cur.x, cur.y));
    closed.add(key(cur.x, cur.y));

    if (cur.x === goal.x && cur.y === goal.y) {
      const path: { x: number; y: number }[] = [];
      let n: Node | undefined = cur;
      while (n) {
        path.push({ x: n.x, y: n.y });
        n = n.parent;
      }
      path.reverse();
      return path;
    }

    const neigh = [
      { x: cur.x + 1, y: cur.y },
      { x: cur.x - 1, y: cur.y },
      { x: cur.x, y: cur.y + 1 },
      { x: cur.x, y: cur.y - 1 },
    ];

    for (const nb of neigh) {
      const k = key(nb.x, nb.y);
      if (closed.has(k)) continue;
      const t = getTile(world, nb.x, nb.y);
      if (!t || !t.walkable) continue;

      const g = cur.g + 1;
      const h = Math.abs(goal.x - nb.x) + Math.abs(goal.y - nb.y);
      const f = g + h;

      const existing = open.get(k);
      if (!existing || g < existing.g) {
        open.set(k, { x: nb.x, y: nb.y, g, h, f, parent: cur });
      }
    }
  }

  return [start]; // fail -> stay
}
