import type { Inventory, Race } from "../types";

let NEXT_CIV = 1;

export type CivEvent = {
  t: number; // time in seconds
  msg: string;
};

export type Civilization = {
  id: number;
  name: string;
  race: Race;
  stockpileEntityId: number;
  center: { x: number; y: number };
  territoryR: number;
  inventory: Inventory;
  hutIds: number[];
  newsBoardId?: number;
  lastBirthAt: number;
  events: CivEvent[];
};

export function makeCiv(name: string, race: Race, center: { x: number; y: number }, stockpileEntityId: number): Civilization {
  return {
    id: NEXT_CIV++,
    name,
    race,
    stockpileEntityId,
    center,
    territoryR: 16,
    inventory: {},
    hutIds: [],
    lastBirthAt: -9999,
    events: [{ t: 0, msg: `Fundação: ${name}` }],
  };
}

export function resetCivIds(): void {
  NEXT_CIV = 1;
}
