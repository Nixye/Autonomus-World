import type { EntityType, Vec2, Inventory, Race, Gender, ResourceKind } from "../types";

let NEXT_ID = 1;

export type BaseEntity = {
  id: number;
  type: EntityType;
  pos: Vec2;       // in grid coords (float allowed for movement)
  vel: Vec2;       // grid units per second
  radius: number;  // for click selection / simple collisions
  hp: number;
  maxHp: number;
  selected?: boolean;
  name?: string;
};

export type ResourceNode = BaseEntity & {
  type: "tree" | "rock" | "ore";
  kind: ResourceKind;
  amount: number;
};

export type Structure = BaseEntity & {
  type: "stockpile" | "hut" | "newsBoard";
  civId: number;
  buildProgress?: number; // 0..1
};

export type Animal = BaseEntity & {
  type: "animal";
  hunger: number; // 0..1
  state: "wander" | "seekFood";
  target?: Vec2;
  path?: { x: number; y: number }[];
  pathI?: number;
};

export type Citizen = BaseEntity & {
  type: "citizen";
  civId: number;
  race: Race;
  gender: Gender;
  ageDays: number;
  hunger: number; // 0..1
  energy: number; // 0..1
  carry: Inventory;
  state: "idle" | "gather" | "return" | "build" | "eat" | "rest" | "mate";
  targetEntityId?: number;
  targetPos?: Vec2;
  path?: { x: number; y: number }[];
  pathI?: number;
  homeHutId?: number;
};

export type Player = BaseEntity & {
  type: "player";
  speed: number;
};

export type AnyEntity = ResourceNode | Structure | Animal | Citizen | Player;

export function resetIds(): void {
  NEXT_ID = 1;
}

export function makeBase(type: EntityType, x: number, y: number): BaseEntity {
  return {
    id: NEXT_ID++,
    type,
    pos: { x, y },
    vel: { x: 0, y: 0 },
    radius: 0.35,
    hp: 10,
    maxHp: 10,
  };
}
