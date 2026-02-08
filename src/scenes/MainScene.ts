import Phaser from "phaser";
import { generateWorld, randomWalkableTile, type WorldData } from "../world/WorldGen";
import { gridToIso, isoToGrid, type IsoConfig } from "../world/Iso";
import { makeBase, resetIds, type AnyEntity, type Player, type Citizen, type Animal, type ResourceNode, type Structure } from "../sim/Entities";
import { makeCiv, resetCivIds, type Civilization } from "../sim/Civilization";
import type { SimState } from "../sim/SimState";
import { simTick } from "../sim/Systems";
import { clamp, invAdd, invGet, type Biome, type Race, type Gender } from "../types";
import { aStar } from "../sim/AStar";

const TILE_W = 32;
const TILE_H = 16;
const WORLD_W = 96;
const WORLD_H = 96;

function biomeColor(b: Biome): number {
  switch (b) {
    case "grass": return 0x2d8a4a;
    case "dirt": return 0x8b6b3f;
    case "rock": return 0x7a7f87;
  }
}

function pickRace(seed: string): Race {
  // deterministic-ish
  const n = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
  return n === 0 ? "human" : n === 1 ? "elf" : "orc";
}

function randName(prefix: string, id: number): string {
  const syll = ["ka","la","mi","no","ra","se","ta","vi","zu","el","or","an","ir","um"];
  const a = syll[(id * 7) % syll.length];
  const b = syll[(id * 11 + 3) % syll.length];
  return `${prefix}-${a}${b}${id}`;
}

export class MainScene extends Phaser.Scene {
  private iso!: IsoConfig;
  private st!: SimState;

  private tileGfx!: Phaser.GameObjects.Graphics;
  private entityLayer!: Phaser.GameObjects.Container;
  private entitySprites = new Map<number, Phaser.GameObjects.GameObject>();

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  private fixedDt = 1 / 20; // 20 ticks/s
  private acc = 0;

  private aimLine!: Phaser.GameObjects.Graphics;

  constructor() {
    super("MainScene");
  }

  create(): void {
    this.iso = { tileW: TILE_W, tileH: TILE_H, originX: 0, originY: 80 };

    this.cameras.main.setBackgroundColor("#0b0f14");
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys("W,A,S,D,SPACE,ONE,TWO,THREE,R") as any;

    this.tileGfx = this.add.graphics();
    this.entityLayer = this.add.container(0, 0);
    this.aimLine = this.add.graphics();

    this.newGame();

    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      this.handleSelect(p.worldX, p.worldY);
    });
  }

  private newGame(): void {
    resetIds();
    resetCivIds();

    const seed = Math.random().toString(36).slice(2, 10);
    const world = generateWorld({ seed, w: WORLD_W, h: WORLD_H });

    this.st = {
      time: 0,
      day: 0,
      timeScale: 1,
      world,
      entities: new Map(),
      civs: new Map(),
      seed,
      selectedId: undefined,
    };

    // Spawn player
    const p0 = randomWalkableTile(world, seed + "_player");
    const player = makeBase("player", p0.x + 0.5, p0.y + 0.5) as Player;
    player.speed = 5.0;
    player.radius = 0.35;
    player.name = "Player";
    this.st.entities.set(player.id, player);

    // Spawn resources
    this.spawnResources(world);

    // Spawn animals
    for (let i = 0; i < 18; i++) this.spawnAnimal(seed, i);

    // Spawn 1 civilization
    this.spawnCivilization();

    // Camera follow player (iso render coords)
    const playerIso = this.gridToWorld(player.pos.x, player.pos.y);
    this.cameras.main.centerOn(playerIso.x, playerIso.y);

    this.redrawAll();
    this.syncDomUI();
  }

  private spawnResources(world: WorldData): void {
    const rng = (s: string) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) h = (h ^ s.charCodeAt(i)) * 16777619;
      return (h >>> 0) / 0xffffffff;
    };

    for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) {
      const t = world.tiles[y * world.w + x];
      if (!t.walkable) continue;

      const r = rng(`${world.seed}:${x},${y}`);

      // Trees on grass/dirt
      if (t.biome !== "rock" && r < 0.045) {
        const e = makeBase("tree", x + 0.5, y + 0.5) as ResourceNode;
        e.kind = "wood";
        e.amount = 30 + Math.floor(rng(`${world.seed}:amt:${x},${y}`) * 50);
        e.radius = 0.45;
        e.name = "Árvore";
        this.st.entities.set(e.id, e);
      }

      // Rocks on dirt/rock
      if (t.biome !== "grass" && r > 0.70 && r < 0.715) {
        const e = makeBase("rock", x + 0.5, y + 0.5) as ResourceNode;
        e.kind = "stone";
        e.amount = 40 + Math.floor(rng(`${world.seed}:amt2:${x},${y}`) * 80);
        e.radius = 0.5;
        e.name = "Rocha";
        this.st.entities.set(e.id, e);
      }
    }
  }

  private spawnAnimal(seed: string, i: number): void {
    const p = randomWalkableTile(this.st.world, seed + "_animal_" + i);
    const a = makeBase("animal", p.x + 0.5, p.y + 0.5) as Animal;
    a.hunger = Math.random() * 0.6;
    a.state = "wander";
    a.radius = 0.35;
    a.name = randName("Bicho", a.id);
    this.st.entities.set(a.id, a);
  }

  private spawnCivilization(): void {
    const center = randomWalkableTile(this.st.world, this.st.seed + "_civ0");
    const race = pickRace(this.st.seed);
    const stock = makeBase("stockpile", center.x + 0.5, center.y + 0.5) as Structure;
    stock.civId = 0; // set after civ created
    stock.radius = 0.6;
    stock.name = "Stockpile";
    this.st.entities.set(stock.id, stock);

    const civ = makeCiv(`Cidade-${race.toUpperCase()}`, race, { x: center.x + 0.5, y: center.y + 0.5 }, stock.id);
    stock.civId = civ.id;
    this.st.civs.set(civ.id, civ);

    // Give starting food
    invAdd(civ.inventory, "food", 18);

    // Spawn citizens (2M/2F)
    const genders: Gender[] = ["M","M","F","F"];
    for (let i = 0; i < 4; i++) {
      const c = makeBase("citizen", center.x + 0.5 + (Math.random()-0.5)*2, center.y + 0.5 + (Math.random()-0.5)*2) as Citizen;
      c.civId = civ.id;
      c.race = civ.race;
      c.gender = genders[i];
      c.ageDays = 3;
      c.hunger = Math.random() * 0.3;
      c.energy = 0.8 + Math.random() * 0.2;
      c.carry = {};
      c.state = "idle";
      c.radius = 0.33;
      c.name = `${civ.race}-${c.gender}-${randName("Cid", c.id)}`;
      this.st.entities.set(c.id, c);
    }

    // Spawn a news board near stockpile (built instantly)
    const nb = makeBase("newsBoard", center.x + 1.5, center.y + 0.5) as Structure;
    nb.civId = civ.id;
    nb.radius = 0.55;
    nb.buildProgress = 1;
    nb.name = "Quadro de Notícias";
    this.st.entities.set(nb.id, nb);
    civ.newsBoardId = nb.id;
  }

  update(_time: number, delta: number): void {
    // inputs
    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.st.timeScale = this.st.timeScale === 0 ? 1 : 0;
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.st.timeScale = 1;
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.st.timeScale = 2;
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE)) this.st.timeScale = 4;
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.newGame();

    this.handlePlayerMovement(delta / 1000);

    // fixed simulation
    this.acc += delta / 1000;
    while (this.acc >= this.fixedDt) {
      simTick(this.st, this.fixedDt);
      this.acc -= this.fixedDt;

      // handle queued births
      this.flushBirthQueue();
      // handle hut construction requests: in this MVP, we start huts when wood is enough and none under construction
      this.ensureHutPipeline();
    }

    this.redrawEntities();
    this.drawAim();
    this.syncDomUI();

    // camera follow player in iso coords
    const player = this.getPlayer();
    if (player) {
      const wp = this.gridToWorld(player.pos.x, player.pos.y);
      const cam = this.cameras.main;
      cam.centerOn(wp.x, wp.y);
    }
  }

  private flushBirthQueue(): void {
    const q = (this.st as any)._birthQueue as Array<{ civId: number; count: number }> | undefined;
    if (!q || q.length === 0) return;
    (this.st as any)._birthQueue = [];

    for (const item of q) {
      const civ = this.st.civs.get(item.civId);
      if (!civ) continue;
      // choose a hut if exists, else spawn near stockpile as "traveler"
      const spawnAt = civ.hutIds.length > 0
        ? this.st.entities.get(civ.hutIds[Math.floor(Math.random() * civ.hutIds.length)])?.pos
        : this.st.entities.get(civ.stockpileEntityId)?.pos;

      const base = spawnAt ?? civ.center;
      for (let i = 0; i < item.count; i++) {
        const c = makeBase("citizen", base.x + (Math.random()-0.5)*1.2, base.y + (Math.random()-0.5)*1.2) as Citizen;
        c.civId = civ.id;
        c.race = civ.race;
        c.gender = Math.random() < 0.5 ? "M" : "F";
        c.ageDays = 0;
        c.hunger = 0.1;
        c.energy = 0.9;
        c.carry = {};
        c.state = "idle";
        c.radius = 0.28;
        c.name = `${civ.race}-${c.gender}-${randName("Bebê", c.id)}`;
        this.st.entities.set(c.id, c);
      }
    }
  }

  private ensureHutPipeline(): void {
    for (const civ of this.st.civs.values()) {
      const wood = invGet(civ.inventory, "wood");
      const under = Array.from(this.st.entities.values()).some(e => e.type === "hut" && (e as Structure).civId === civ.id && ((e as Structure).buildProgress ?? 1) < 1);
      if (!under && wood >= 30 && civ.hutIds.length < 6) {
        // consume wood and create hut
        civ.inventory["wood"] = wood - 30;
        const px = Math.floor(civ.center.x + (Math.random()-0.5)*10);
        const py = Math.floor(civ.center.y + (Math.random()-0.5)*10);
        const x = clamp(px, 1, this.st.world.w - 2);
        const y = clamp(py, 1, this.st.world.h - 2);

        const hut = makeBase("hut", x + 0.5, y + 0.5) as Structure;
        hut.civId = civ.id;
        hut.radius = 0.55;
        hut.buildProgress = 0;
        hut.name = "Hut";
        this.st.entities.set(hut.id, hut);
        civ.hutIds.push(hut.id);
        civ.events.push({ t: this.st.time, msg: `Construção iniciada: Hut (${civ.name})` });
      }

      // if hut completed and no news board, place one (optional)
      if (!civ.newsBoardId && civ.hutIds.length >= 1) {
        const hutPos = this.st.entities.get(civ.hutIds[0])?.pos ?? civ.center;
        const nb = makeBase("newsBoard", hutPos.x + 1.0, hutPos.y) as Structure;
        nb.civId = civ.id;
        nb.radius = 0.55;
        nb.buildProgress = 0;
        nb.name = "Quadro de Notícias";
        this.st.entities.set(nb.id, nb);
        civ.newsBoardId = nb.id;
        civ.events.push({ t: this.st.time, msg: `Construção iniciada: Quadro de Notícias (${civ.name})` });
      }
    }
  }

  private getPlayer(): Player | undefined {
    for (const e of this.st.entities.values()) if (e.type === "player") return e as Player;
    return undefined;
  }

  private handlePlayerMovement(dt: number): void {
    const p = this.getPlayer();
    if (!p) return;

    let dx = 0, dy = 0;
    if (this.keys.W.isDown) dy -= 1;
    if (this.keys.S.isDown) dy += 1;
    if (this.keys.A.isDown) dx -= 1;
    if (this.keys.D.isDown) dx += 1;

    if (dx !== 0 || dy !== 0) {
      const l = Math.hypot(dx, dy);
      dx /= l; dy /= l;
      const nx = p.pos.x + dx * p.speed * dt;
      const ny = p.pos.y + dy * p.speed * dt;

      // collision with unwalkable tiles
      const tx = Math.floor(nx);
      const ty = Math.floor(ny);
      const tile = (tx>=0 && ty>=0 && tx<this.st.world.w && ty<this.st.world.h) ? this.st.world.tiles[ty*this.st.world.w+tx] : null;
      if (tile?.walkable) {
        p.pos.x = nx;
        p.pos.y = ny;
      }
    }
  }

  private gridToWorld(gx: number, gy: number): { x: number; y: number } {
    return gridToIso(gx, gy, { ...this.iso, originX: this.iso.originX + this.cameras.main.width / 2 });
  }

  private redrawAll(): void {
    this.tileGfx.clear();
    this.drawTiles();
    this.redrawEntities(true);
  }

  private drawTiles(): void {
    // simple full-map draw (MVP). Later optimize by camera bounds.
    const camW = this.cameras.main.width;
    const cfg = { ...this.iso, originX: this.iso.originX + camW / 2 };

    for (let y = 0; y < this.st.world.h; y++) for (let x = 0; x < this.st.world.w; x++) {
      const t = this.st.world.tiles[y * this.st.world.w + x];
      const p = gridToIso(x, y, cfg);
      const c = biomeColor(t.biome);
      const shade = Math.floor(0x20 * (t.h - 0.5));
      const col = Phaser.Display.Color.IntegerToColor(c);
      const rr = clamp(col.red + shade, 0, 255);
      const gg = clamp(col.green + shade, 0, 255);
      const bb = clamp(col.blue + shade, 0, 255);
      const final = Phaser.Display.Color.GetColor(rr, gg, bb);

      this.tileGfx.fillStyle(final, 1);
      this.tileGfx.beginPath();
      this.tileGfx.moveTo(p.x, p.y);
      this.tileGfx.lineTo(p.x + TILE_W / 2, p.y + TILE_H / 2);
      this.tileGfx.lineTo(p.x, p.y + TILE_H);
      this.tileGfx.lineTo(p.x - TILE_W / 2, p.y + TILE_H / 2);
      this.tileGfx.closePath();
      this.tileGfx.fillPath();

      // outline subtle
      this.tileGfx.lineStyle(1, 0x000000, 0.08);
      this.tileGfx.strokePath();
    }
  }

  private redrawEntities(full = false): void {
    if (full) {
      // clear existing
      for (const s of this.entitySprites.values()) (s as any).destroy?.();
      this.entitySprites.clear();
      this.entityLayer.removeAll(true);
    }

    for (const e of this.st.entities.values()) {
      let spr = this.entitySprites.get(e.id);
      if (!spr) {
        spr = this.makeSpriteFor(e);
        this.entitySprites.set(e.id, spr);
        this.entityLayer.add(spr as any);
      }
      this.updateSprite(e, spr);
    }

    // remove sprites for deleted entities
    for (const [id, spr] of Array.from(this.entitySprites.entries())) {
      if (!this.st.entities.has(id)) {
        (spr as any).destroy?.();
        this.entitySprites.delete(id);
      }
    }
  }

  private makeSpriteFor(e: AnyEntity): Phaser.GameObjects.GameObject {
    const g = this.add.graphics();
    (g as any).__id = e.id;
    return g;
  }

  private updateSprite(e: AnyEntity, spr: Phaser.GameObjects.GameObject): void {
    const g = spr as Phaser.GameObjects.Graphics;
    g.clear();

    const wpos = this.gridToWorld(e.pos.x, e.pos.y);

    // draw per type
    const selected = this.st.selectedId === e.id;
    const outlineAlpha = selected ? 0.9 : 0.15;

    if (e.type === "player") {
      g.fillStyle(0x5bd4ff, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillCircle(wpos.x, wpos.y + 4, 7);
      g.strokeCircle(wpos.x, wpos.y + 4, 9);
    } else if (e.type === "animal") {
      g.fillStyle(0xffc857, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillCircle(wpos.x, wpos.y + 6, 6);
      g.strokeCircle(wpos.x, wpos.y + 6, 8);
    } else if (e.type === "citizen") {
      const c = e as Citizen;
      const col = c.race === "elf" ? 0x89ffb0 : c.race === "orc" ? 0x9cff66 : 0xb6c6ff;
      g.fillStyle(col, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillCircle(wpos.x, wpos.y + 6, 6);
      g.strokeCircle(wpos.x, wpos.y + 6, 8);
      // gender marker
      g.fillStyle(c.gender === "M" ? 0x1a1a1a : 0xffffff, 0.7);
      g.fillCircle(wpos.x + 6, wpos.y + 2, 2.2);
    } else if (e.type === "tree") {
      const r = e as ResourceNode;
      g.fillStyle(0x1f6f3b, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillCircle(wpos.x, wpos.y + 2, 9);
      g.strokeCircle(wpos.x, wpos.y + 2, 11);
      // amount bar
      g.fillStyle(0x0b0f14, 0.6);
      g.fillRect(wpos.x - 10, wpos.y - 14, 20, 3);
      g.fillStyle(0x7dff9a, 0.9);
      g.fillRect(wpos.x - 10, wpos.y - 14, 20 * Phaser.Math.Clamp(r.amount / 80, 0, 1), 3);
    } else if (e.type === "rock") {
      const r = e as ResourceNode;
      g.fillStyle(0xb1b6bf, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillRoundedRect(wpos.x - 9, wpos.y - 2, 18, 12, 3);
      g.strokeRoundedRect(wpos.x - 11, wpos.y - 4, 22, 16, 4);
      g.fillStyle(0x0b0f14, 0.6);
      g.fillRect(wpos.x - 10, wpos.y - 14, 20, 3);
      g.fillStyle(0xffffff, 0.9);
      g.fillRect(wpos.x - 10, wpos.y - 14, 20 * Phaser.Math.Clamp(r.amount / 120, 0, 1), 3);
    } else if (e.type === "stockpile") {
      g.fillStyle(0xff6b6b, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillRoundedRect(wpos.x - 10, wpos.y - 4, 20, 14, 4);
      g.strokeRoundedRect(wpos.x - 12, wpos.y - 6, 24, 18, 5);
    } else if (e.type === "hut") {
      const s = e as Structure;
      const p = s.buildProgress ?? 1;
      g.fillStyle(0x7e5a3c, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillRoundedRect(wpos.x - 12, wpos.y - 10, 24, 16, 4);
      g.strokeRoundedRect(wpos.x - 14, wpos.y - 12, 28, 20, 5);
      if (p < 1) {
        g.fillStyle(0x0b0f14, 0.6);
        g.fillRect(wpos.x - 12, wpos.y - 18, 24, 3);
        g.fillStyle(0x5bd4ff, 0.9);
        g.fillRect(wpos.x - 12, wpos.y - 18, 24 * p, 3);
      }
    } else if (e.type === "newsBoard") {
      const s = e as Structure;
      const p = s.buildProgress ?? 1;
      g.fillStyle(0xf5f0d7, 1);
      g.lineStyle(2, 0xffffff, outlineAlpha);
      g.fillRoundedRect(wpos.x - 10, wpos.y - 10, 20, 14, 3);
      g.strokeRoundedRect(wpos.x - 12, wpos.y - 12, 24, 18, 4);
      if (p < 1) {
        g.fillStyle(0x0b0f14, 0.6);
        g.fillRect(wpos.x - 12, wpos.y - 18, 24, 3);
        g.fillStyle(0xffc857, 0.9);
        g.fillRect(wpos.x - 12, wpos.y - 18, 24 * p, 3);
      }
    }

    // Depth: iso Y
    (g as any).setDepth?.(wpos.y);
  }

  private drawAim(): void {
    const p = this.getPlayer();
    if (!p) return;
    const wp = this.gridToWorld(p.pos.x, p.pos.y);
    const pointer = this.input.activePointer;
    const mx = pointer.worldX;
    const my = pointer.worldY;

    this.aimLine.clear();
    this.aimLine.lineStyle(2, 0x5bd4ff, 0.35);
    this.aimLine.beginPath();
    this.aimLine.moveTo(wp.x, wp.y + 4);
    this.aimLine.lineTo(mx, my);
    this.aimLine.strokePath();

    this.aimLine.fillStyle(0xffffff, 0.65);
    this.aimLine.fillCircle(mx, my, 3);
  }

  private handleSelect(worldX: number, worldY: number): void {
    // pick nearest entity by distance in screen coords
    let bestId: number | undefined;
    let bestD = Infinity;

    for (const e of this.st.entities.values()) {
      const w = this.gridToWorld(e.pos.x, e.pos.y);
      const d = (w.x - worldX) ** 2 + (w.y - worldY) ** 2;
      if (d < bestD && d < 24 * 24) { // click radius
        bestD = d;
        bestId = e.id;
      }
    }

    this.st.selectedId = bestId;
    this.syncDomUI();
  }

  private syncDomUI(): void {
    const hud = document.getElementById("hud");
    const panel = document.getElementById("panel");
    if (!hud || !panel) return;

    const civ = Array.from(this.st.civs.values())[0];
    const pop = Array.from(this.st.entities.values()).filter(e => e.type === "citizen" && (e as Citizen).civId === civ?.id).length;
    const wood = civ ? invGet(civ.inventory, "wood") : 0;
    const stone = civ ? invGet(civ.inventory, "stone") : 0;
    const food = civ ? invGet(civ.inventory, "food") : 0;

    hud.textContent =
`Seed: ${this.st.seed}
Dia: ${this.st.day}
Tempo: ${this.st.timeScale === 0 ? "PAUSADO" : this.st.timeScale + "x"}
Civ: ${civ?.name ?? "-"}
Pop: ${pop}
Recursos: madeira=${wood} pedra=${stone} comida=${food}`;

    const sel = this.st.selectedId ? this.st.entities.get(this.st.selectedId) : undefined;
    if (!sel) {
      panel.textContent = "Clique numa entidade para inspecionar.";
      return;
    }

    // if near news board, show city events
    let extra = "";
    if (sel.type === "newsBoard" && civ) {
      const p = this.getPlayer();
      const near = p ? ((p.pos.x - sel.pos.x) ** 2 + (p.pos.y - sel.pos.y) ** 2) < 8 * 8 : false;
      if (near) {
        const last = civ.events.slice(-6).map(ev => `- ${formatTime(ev.t)} ${ev.msg}`).join("\n");
        extra = `\n\n== Notícias (${civ.name}) ==\n${last}`;
      } else {
        extra = "\n\n(Aproxime-se com o player para ler as notícias.)";
      }
    }

    panel.textContent = describeEntity(sel) + extra;
  }
}

function describeEntity(e: AnyEntity): string {
  if (e.type === "player") return `PLAYER\nPos: (${e.pos.x.toFixed(2)}, ${e.pos.y.toFixed(2)})`;
  if (e.type === "animal") return `ANIMAL\n${e.name ?? ""}\nFome: ${(e.hunger * 100).toFixed(0)}%\nPos: (${e.pos.x.toFixed(1)}, ${e.pos.y.toFixed(1)})`;
  if (e.type === "citizen") {
    const c = e as Citizen;
    return `CIDADÃO\n${c.name ?? ""}\nRaça: ${c.race} | Sexo: ${c.gender}\nIdade(dias): ${c.ageDays.toFixed(1)}\nFome: ${(c.hunger * 100).toFixed(0)}% | Energia: ${(c.energy * 100).toFixed(0)}%\nEstado: ${c.state}\nCarregando: ${JSON.stringify(c.carry)}`;
  }
  if (e.type === "tree" || e.type === "rock" || e.type === "ore") {
    const r = e as ResourceNode;
    return `RECURSO\n${e.name ?? e.type}\nTipo: ${r.kind}\nQtde: ${r.amount}\nPos: (${e.pos.x.toFixed(1)}, ${e.pos.y.toFixed(1)})`;
  }
  if (e.type === "stockpile" || e.type === "hut" || e.type === "newsBoard") {
    const s = e as Structure;
    return `ESTRUTURA\n${e.name ?? e.type}\nCivId: ${s.civId}\nConstrução: ${Math.round(((s.buildProgress ?? 1) * 100))}%\nPos: (${e.pos.x.toFixed(1)}, ${e.pos.y.toFixed(1)})`;
  }
  return `${e.type}`;
}

function formatTime(t: number): string {
  const day = Math.floor(t / 60);
  const sec = Math.floor(t % 60);
  return `D${day} ${sec}s`;
}
