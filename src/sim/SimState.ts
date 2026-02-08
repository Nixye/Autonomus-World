import type { AnyEntity, Citizen, Animal, Structure, ResourceNode, Player } from "./Entities";
import type { Civilization } from "./Civilization";
import type { WorldData } from "../world/WorldGen";

export type SimState = {
  time: number;      // seconds
  day: number;       // integer days
  timeScale: number; // 0 paused, 1,2,4
  world: WorldData;
  entities: Map<number, AnyEntity>;
  civs: Map<number, Civilization>;
  selectedId?: number;
  seed: string;
};

export function getEntitiesOf<T extends AnyEntity["type"]>(
  st: SimState,
  type: T
): Extract<AnyEntity, { type: T }>[] {
  const out: any[] = [];
  for (const e of st.entities.values()) if (e.type === type) out.push(e);
  return out;
}

export function getEntity(st: SimState, id: number | undefined): AnyEntity | undefined {
  if (!id) return undefined;
  return st.entities.get(id);
}

export function isCitizen(e: AnyEntity): e is Citizen {
  return e.type === "citizen";
}
export function isAnimal(e: AnyEntity): e is Animal {
  return e.type === "animal";
}
export function isStructure(e: AnyEntity): e is Structure {
  return e.type === "stockpile" || e.type === "hut" || e.type === "newsBoard";
}
export function isResource(e: AnyEntity): e is ResourceNode {
  return e.type === "tree" || e.type === "rock" || e.type === "ore";
}
export function isPlayer(e: AnyEntity): e is Player {
  return e.type === "player";
}
