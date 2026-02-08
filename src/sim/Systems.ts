import type { SimState } from "./SimState";
import { getEntitiesOf, getEntity } from "./SimState";
import type { AnyEntity, Citizen, Animal, ResourceNode, Structure, Player } from "./Entities";
import { aStar } from "./AStar";
import { clamp, invAdd, invGet, invTake, dist2, type Vec2, type ResourceKind } from "../types";
import { gridToIso, type IsoConfig } from "../world/Iso";

function rand01(seed: string, a: number): number {
  // lightweight deterministic-ish hash
  let h = 2166136261;
  const s = `${seed}:${a}`;
  for (let i = 0; i < s.length; i++) h = (h ^ s.charCodeAt(i)) * 16777619;
  return ((h >>> 0) % 100000) / 100000;
}

export function simTick(st: SimState, dt: number): void {
  st.time += dt * st.timeScale;
  st.day = Math.floor(st.time / 60); // 1 dia = 60s no MVP

  // needs + AI
  animalsSystem(st, dt);
  citizensSystem(st, dt);
  buildCleanupSystem(st);
}

function moveAlongPath(entity: Animal | Citizen, st: SimState, dt: number, speed: number): void {
  const path = entity.path;
  if (!path || path.length <= 1) return;

  const i = entity.pathI ?? 0;
  const next = path[Math.min(i + 1, path.length - 1)];
  const dx = next.x + 0.5 - entity.pos.x;
  const dy = next.y + 0.5 - entity.pos.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.08) {
    entity.pathI = Math.min(i + 1, path.length - 1);
    return;
  }
  const vx = (dx / d) * speed;
  const vy = (dy / d) * speed;
  entity.pos.x += vx * dt * st.timeScale;
  entity.pos.y += vy * dt * st.timeScale;
}

function animalsSystem(st: SimState, dt: number): void {
  for (const a of getEntitiesOf(st, "animal")) {
    a.hunger = clamp(a.hunger + 0.003 * dt * st.timeScale, 0, 1);

    if (!a.target || (a.path && (a.pathI ?? 0) >= a.path.length - 1)) {
      // pick a random wander target
      const tx = Math.floor(a.pos.x + (rand01(st.seed, a.id * 17 + st.time) - 0.5) * 14);
      const ty = Math.floor(a.pos.y + (rand01(st.seed, a.id * 31 + st.time) - 0.5) * 14);
      a.target = { x: clamp(tx, 0, st.world.w - 1), y: clamp(ty, 0, st.world.h - 1) };
      a.path = aStar(st.world, { x: Math.floor(a.pos.x), y: Math.floor(a.pos.y) }, { x: Math.floor(a.target.x), y: Math.floor(a.target.y) }, 1200);
      a.pathI = 0;
    }

    // Eat by "grazing" on grass: if standing on grass and hungry > 0.6, reduce hunger
    const tileX = Math.floor(a.pos.x);
    const tileY = Math.floor(a.pos.y);
    const t = (tileX >= 0 && tileY >= 0 && tileX < st.world.w && tileY < st.world.h) ? st.world.tiles[tileY * st.world.w + tileX] : null;
    if (t?.biome === "grass" && a.hunger > 0.4) a.hunger = clamp(a.hunger - 0.02 * dt * st.timeScale, 0, 1);

    moveAlongPath(a, st, dt, 2.2);
  }
}

function citizensSystem(st: SimState, dt: number): void {
  const citizens = getEntitiesOf(st, "citizen");
  for (const c of citizens) {
    c.ageDays += (dt * st.timeScale) / 60;
    c.hunger = clamp(c.hunger + 0.004 * dt * st.timeScale, 0, 1);
    c.energy = clamp(c.energy - 0.002 * dt * st.timeScale, 0, 1);

    // Simple priority: eat -> rest -> carry return -> build -> gather -> idle
    if (c.hunger > 0.75) {
      c.state = "eat";
      handleEat(st, c, dt);
      continue;
    }
    if (c.energy < 0.15) {
      c.state = "rest";
      handleRest(st, c, dt);
      continue;
    }

    const carrying = Object.values(c.carry).reduce((a, b) => a + (b ?? 0), 0) > 0;

    if (carrying) {
      c.state = "return";
      handleReturn(st, c, dt);
      continue;
    }

    // reproduction check (very simplified)
    if (tryMateAndBirth(st, c, dt)) {
      continue;
    }

    // If there's a hut being built, help build; else if enough wood -> start hut; else gather
    const civ = st.civs.get(c.civId);
    if (!civ) continue;

    const buildTarget = findStructureNeedingBuild(st, civ.id);
    if (buildTarget) {
      c.state = "build";
      handleBuild(st, c, buildTarget, dt);
      continue;
    }

    // Decide what to gather
    const wood = invGet(civ.inventory, "wood");
    const stone = invGet(civ.inventory, "stone");

    if (wood < 30) {
      c.state = "gather";
      handleGather(st, c, "wood", dt);
    } else if (stone < 10) {
      c.state = "gather";
      handleGather(st, c, "stone", dt);
    } else {
      // start a hut if none under construction and below cap
      if (!hasHutUnderConstruction(st, civ.id) && civ.hutIds.length < 6) {
        startHutConstruction(st, civ.id);
      }
      c.state = "idle";
      // wander near civ center
      if (!c.targetPos || (c.path && (c.pathI ?? 0) >= c.path.length - 1)) {
        const tx = Math.floor(civ.center.x + (rand01(st.seed, c.id * 19 + st.time) - 0.5) * 8);
        const ty = Math.floor(civ.center.y + (rand01(st.seed, c.id * 23 + st.time) - 0.5) * 8);
        c.targetPos = { x: clamp(tx, 0, st.world.w - 1), y: clamp(ty, 0, st.world.h - 1) };
        c.path = aStar(st.world, { x: Math.floor(c.pos.x), y: Math.floor(c.pos.y) }, { x: Math.floor(c.targetPos.x), y: Math.floor(c.targetPos.y) }, 1400);
        c.pathI = 0;
      }
      moveAlongPath(c, st, dt, 2.0);
    }
  }
}

function handleEat(st: SimState, c: Citizen, dt: number): void {
  const civ = st.civs.get(c.civId);
  if (!civ) return;

  // take food from civ inventory (food is produced very simply by citizens "foraging")
  if (invGet(civ.inventory, "food") <= 0) {
    // emergency forage: reduce hunger slowly anyway
    c.hunger = clamp(c.hunger - 0.01 * dt * st.timeScale, 0, 1);
    return;
  }
  const took = invTake(civ.inventory, "food", 1);
  if (took > 0) c.hunger = clamp(c.hunger - 0.25 * dt * st.timeScale, 0, 1);
}

function handleRest(_st: SimState, c: Citizen, dt: number): void {
  c.energy = clamp(c.energy + 0.05 * dt * c.energy + 0.03 * dt, 0, 1);
}

function handleReturn(st: SimState, c: Citizen, dt: number): void {
  const civ = st.civs.get(c.civId);
  if (!civ) return;

  const stock = getEntity(st, civ.stockpileEntityId);
  if (!stock) return;

  const goal = { x: Math.floor(stock.pos.x), y: Math.floor(stock.pos.y) };
  if (!c.path || (c.pathI ?? 0) >= c.path.length - 1) {
    c.path = aStar(st.world, { x: Math.floor(c.pos.x), y: Math.floor(c.pos.y) }, goal, 1800);
    c.pathI = 0;
  }

  moveAlongPath(c, st, dt, 2.2);

  if (dist2(c.pos, stock.pos) < 0.7 * 0.7) {
    // deposit everything
    for (const [k, v] of Object.entries(c.carry) as [ResourceKind, number][]) {
      invAdd(civ.inventory, k, v);
      delete c.carry[k];
    }
  }
}

function nearestResource(st: SimState, c: Citizen, kind: ResourceKind): ResourceNode | null {
  let best: ResourceNode | null = null;
  let bestD = Infinity;
  for (const e of st.entities.values()) {
    if (e.type === "tree" && kind === "wood") {
      const r = e as ResourceNode;
      if (r.amount <= 0) continue;
      const d = dist2(c.pos, r.pos);
      if (d < bestD) { bestD = d; best = r; }
    } else if (e.type === "rock" && kind === "stone") {
      const r = e as ResourceNode;
      if (r.amount <= 0) continue;
      const d = dist2(c.pos, r.pos);
      if (d < bestD) { bestD = d; best = r; }
    }
  }
  return best;
}

function handleGather(st: SimState, c: Citizen, kind: ResourceKind, dt: number): void {
  // Very simple foraging: as citizens roam, they occasionally add food to civ
  const civ = st.civs.get(c.civId);
  if (civ && rand01(st.seed, c.id * 13 + st.time) < 0.02 * dt * st.timeScale) {
    invAdd(civ.inventory, "food", 1);
  }

  const target = nearestResource(st, c, kind);
  if (!target) {
    c.state = "idle";
    return;
  }

  c.targetEntityId = target.id;
  const goal = { x: Math.floor(target.pos.x), y: Math.floor(target.pos.y) };
  if (!c.path || (c.pathI ?? 0) >= c.path.length - 1) {
    c.path = aStar(st.world, { x: Math.floor(c.pos.x), y: Math.floor(c.pos.y) }, goal, 2200);
    c.pathI = 0;
  }
  moveAlongPath(c, st, dt, 2.2);

  // harvest if close
  if (dist2(c.pos, target.pos) < 0.9 * 0.9) {
    const take = Math.min(2, target.amount);
    target.amount -= take;
    invAdd(c.carry, kind, take);
    // slight hunger/energy cost
    c.energy = clamp(c.energy - 0.01 * st.timeScale, 0, 1);
    c.hunger = clamp(c.hunger + 0.005 * st.timeScale, 0, 1);
  }
}

function findStructureNeedingBuild(st: SimState, civId: number): Structure | null {
  for (const e of st.entities.values()) {
    if ((e.type === "hut" || e.type === "newsBoard") && (e as Structure).civId === civId) {
      const s = e as Structure;
      if ((s.buildProgress ?? 1) < 1) return s;
    }
  }
  return null;
}

function hasHutUnderConstruction(st: SimState, civId: number): boolean {
  for (const e of st.entities.values()) {
    if (e.type === "hut" && (e as Structure).civId === civId) {
      if (((e as Structure).buildProgress ?? 1) < 1) return true;
    }
  }
  return false;
}

function startHutConstruction(st: SimState, civId: number): void {
  const civ = st.civs.get(civId);
  if (!civ) return;
  // cost
  if (invGet(civ.inventory, "wood") < 30) return;

  invTake(civ.inventory, "wood", 30);

  // place near center
  const px = Math.floor(civ.center.x + (Math.random() - 0.5) * 6);
  const py = Math.floor(civ.center.y + (Math.random() - 0.5) * 6);
  const x = clamp(px, 1, st.world.w - 2);
  const y = clamp(py, 1, st.world.h - 2);

  const id = Math.max(...st.entities.keys(), 0) + 1;
  // NOTE: id generation is handled elsewhere normally; here we won't use it in this system.
  // We'll just emit via a helper in scene; scene injects entities. (In MVP, we keep it simple.)
  // So this function is a no-op placeholder when called from systems only.
  // Real spawn is done in MainScene (startHutConstructionRequested flag).
  void id; void x; void y;
}

function handleBuild(st: SimState, c: Citizen, s: Structure, dt: number): void {
  const goal = { x: Math.floor(s.pos.x), y: Math.floor(s.pos.y) };
  if (!c.path || (c.pathI ?? 0) >= c.path.length - 1) {
    c.path = aStar(st.world, { x: Math.floor(c.pos.x), y: Math.floor(c.pos.y) }, goal, 2000);
    c.pathI = 0;
  }
  moveAlongPath(c, st, dt, 2.2);

  if (dist2(c.pos, s.pos) < 0.9 * 0.9) {
    s.buildProgress = clamp((s.buildProgress ?? 0) + 0.25 * dt * st.timeScale, 0, 1);
    c.energy = clamp(c.energy - 0.008 * st.timeScale, 0, 1);
  }
}

function tryMateAndBirth(st: SimState, c: Citizen, dt: number): boolean {
  const civ = st.civs.get(c.civId);
  if (!civ) return false;
  // adults only
  if (c.ageDays < 2) return false;
  // cooldown per civ
  if (st.time - civ.lastBirthAt < 45) return false;
  // needs food
  if (invGet(civ.inventory, "food") < 12) return false;

  const citizens = getEntitiesOf(st, "citizen").filter(x => x.civId === civ.id && x.ageDays >= 2);
  const hasM = citizens.some(x => x.gender === "M");
  const hasF = citizens.some(x => x.gender === "F");
  if (!hasM || !hasF) return false;

  // chance to trigger on any adult tick
  const chance = 0.0008 * dt * st.timeScale * citizens.length;
  if (Math.random() > chance) return false;

  // birth 1..4, limited by cap from huts
  const cap = 4 + civ.hutIds.length * 3;
  const pop = citizens.length;
  if (pop >= cap) return false;

  const babies = Math.min(cap - pop, 1 + Math.floor(Math.random() * 4));
  invTake(civ.inventory, "food", 12);

  civ.lastBirthAt = st.time;
  civ.events.push({ t: st.time, msg: `Nascimento: +${babies} em ${civ.name}` });

  // Actual spawning is handled in MainScene (queued births) — we mark a flag here:
  (st as any)._birthQueue = (st as any)._birthQueue ?? [];
  (st as any)._birthQueue.push({ civId: civ.id, count: babies });
  return true;
}

function buildCleanupSystem(st: SimState): void {
  // Remove depleted resource nodes occasionally
  for (const e of Array.from(st.entities.values())) {
    if ((e.type === "tree" || e.type === "rock" || e.type === "ore") && (e as ResourceNode).amount <= 0) {
      st.entities.delete(e.id);
    }
  }
}
