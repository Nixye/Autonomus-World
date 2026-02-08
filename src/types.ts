export type Vec2 = { x: number; y: number };

export type ResourceKind = "wood" | "stone" | "food" | "copper" | "iron" | "coal";
export type EntityType =
  | "player"
  | "animal"
  | "citizen"
  | "tree"
  | "rock"
  | "ore"
  | "stockpile"
  | "hut"
  | "newsBoard";

export type Race = "human" | "elf" | "orc";
export type Gender = "M" | "F";

export type Biome = "grass" | "dirt" | "rock";

export type Tile = {
  h: number; // 0..1
  biome: Biome;
  walkable: boolean;
};

export type Inventory = Partial<Record<ResourceKind, number>>;

export function invGet(inv: Inventory, k: ResourceKind): number {
  return inv[k] ?? 0;
}
export function invAdd(inv: Inventory, k: ResourceKind, v: number): void {
  inv[k] = (inv[k] ?? 0) + v;
}
export function invTake(inv: Inventory, k: ResourceKind, v: number): number {
  const cur = inv[k] ?? 0;
  const took = Math.min(cur, v);
  const left = cur - took;
  if (left <= 0) delete inv[k];
  else inv[k] = left;
  return took;
}
export function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}
export function dist2(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
