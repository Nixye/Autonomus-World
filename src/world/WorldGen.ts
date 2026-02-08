import seedrandom from "seedrandom";
import { createNoise2D } from "simplex-noise";
import type { Tile, Biome } from "../types";

export type WorldGenParams = {
  seed: string;
  w: number;
  h: number;
};

export type WorldData = {
  seed: string;
  w: number;
  h: number;
  tiles: Tile[];
};

function idx(x: number, y: number, w: number): number {
  return y * w + x;
}

export function getTile(world: WorldData, x: number, y: number): Tile | null {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return null;
  return world.tiles[idx(x, y, world.w)];
}

export function generateWorld(p: WorldGenParams): WorldData {
  const rng = seedrandom(p.seed);
  const sx = createNoise2D(rng);
  const s2 = createNoise2D(seedrandom(p.seed + "_2"));
  const tiles: Tile[] = new Array(p.w * p.h);

  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const nx = x / p.w - 0.5;
      const ny = y / p.h - 0.5;

      const e = 0.55 * sx.noise2D(nx * 1.8, ny * 1.8) + 0.45 * sx.noise2D(nx * 4.0, ny * 4.0);
      const m = 0.6 * s2.noise2D(nx * 2.2 + 10, ny * 2.2 - 4) + 0.4 * s2.noise2D(nx * 6.0, ny * 6.0);
      // normalize to 0..1
      const height = Math.max(0, Math.min(1, (e + 1) * 0.5));
      const moist = Math.max(0, Math.min(1, (m + 1) * 0.5));

      let biome: Biome = "grass";
      if (height > 0.72) biome = "rock";
      else if (height > 0.55 && moist < 0.45) biome = "dirt";
      else biome = moist > 0.65 ? "grass" : "dirt";

      const walkable = biome !== "rock" || height < 0.84; // allow some rock areas
      tiles[idx(x, y, p.w)] = { h: height, biome, walkable };
    }
  }

  return { seed: p.seed, w: p.w, h: p.h, tiles };
}

export function randomWalkableTile(world: WorldData, seed: string): { x: number; y: number } {
  const rng = seedrandom(seed);
  for (let i = 0; i < 5000; i++) {
    const x = Math.floor(rng() * world.w);
    const y = Math.floor(rng() * world.h);
    const t = getTile(world, x, y);
    if (t && t.walkable) return { x, y };
  }
  // fallback scan
  for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) if (getTile(world, x, y)?.walkable) return { x, y };
  return { x: Math.floor(world.w / 2), y: Math.floor(world.h / 2) };
}
