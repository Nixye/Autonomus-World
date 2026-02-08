import Phaser from "phaser";
import { MainScene } from "./scenes/MainScene";

const parent = document.getElementById("app") ?? undefined;

new Phaser.Game({
  type: Phaser.AUTO,
  parent,
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: "#0b0f14",
  pixelArt: true,
  physics: { default: "arcade" },
  scene: [MainScene],
});

window.addEventListener("resize", () => {
  const game = Phaser.GAMES[0];
  if (!game) return;
  game.scale.resize(window.innerWidth, window.innerHeight);
});
