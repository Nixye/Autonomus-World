import type { Vec2 } from "../types";

export type IsoConfig = {
  tileW: number;
  tileH: number;
  originX: number;
  originY: number;
};

export function gridToIso(x: number, y: number, cfg: IsoConfig): Vec2 {
  // Classic diamond iso projection for a grid
  const isoX = (x - y) * (cfg.tileW / 2) + cfg.originX;
  const isoY = (x + y) * (cfg.tileH / 2) + cfg.originY;
  return { x: isoX, y: isoY };
}

export function isoToGrid(ix: number, iy: number, cfg: IsoConfig): Vec2 {
  const x = ((ix - cfg.originX) / (cfg.tileW / 2) + (iy - cfg.originY) / (cfg.tileH / 2)) / 2;
  const y = ((iy - cfg.originY) / (cfg.tileH / 2) - (ix - cfg.originX) / (cfg.tileW / 2)) / 2;
  return { x, y };
}
