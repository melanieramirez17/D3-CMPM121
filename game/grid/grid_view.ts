// The only folder allowed to import Phaser, and for one job: drawing the grid.
// Input, the HUD, sound, and the order of events all live outside it.
import Phaser from "phaser";
import type { Cell, GameEvent, GameState, Terrain } from "../../core/mod.ts";
import type { Direction } from "../../core/rules.ts";
import { terrainAt } from "../../core/mod.ts";
import squirrelLeft from "../../assets/squirrel_left.png";
import squirrelRight from "../../assets/squirrel_right.png";
import squirrelBack from "../../assets/squirrel_back.png";
import squirrelFront from "../../assets/squirrel_front.png";

export const CELL_SIZE = 32;
const VIEW_WIDTH = 800;
const VIEW_HEIGHT = 600;
const WALK_MS = 120;
const BUMP_MS = 60;
const BUMP_COLOR = 0xe0533d;
const COLLECT_COLOR = 0x0CE244;
const COLLECT_MS = 70;
const EMPTY_COLOR = 0xe0533d;

const TERRAIN_COLORS: Record<Terrain, number> = {
  meadow: 0x819E6E,
  forest: 0x3C6B45,
  water: 0x53A1C4,
  snow: 0xD0E5EE,
};

// Enough cells to cover the view, plus a margin so that the camera can lag behind
// the player without showing an unpainted edge.
const CELLS_ACROSS = 16;
const CELLS_DOWN = 13;

function cellCenter({ x, y }: Cell): Cell {
  return {
    x: x * CELL_SIZE + CELL_SIZE / 2,
    y: y * CELL_SIZE + CELL_SIZE / 2,
  };
}

// One output of the presenter. It shows events; it decides nothing.
// Humble Object: http://xunitpatterns.com/Humble%20Object.html
export class GridView extends Phaser.Scene {
  private readonly seed: number;
  private readonly start: Cell;
  private ground!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Sprite;

  constructor(state: GameState) {
    super("grid");
    this.seed = state.seed;
    this.start = { ...state.player };
  }

  preload() {
    this.load.image("squirrelLeft", squirrelLeft);
    this.load.image("squirrelRight", squirrelRight);
    this.load.image("squirrelBack", squirrelBack);
    this.load.image("squirrelFront", squirrelFront);
  }

  create() {
    this.ground = this.add.graphics();
    const { x, y } = cellCenter(this.start);

    this.marker = this.add.sprite(x, y, "squirrelLeft");
    this.marker.setDisplaySize(CELL_SIZE, CELL_SIZE);

    this.cameras.main.startFollow(this.marker, true, 0.2, 0.2);
    this.drawCellsAround(this.start);
    this.fitToDisplay();
  }

  // Phaser has no device-pixel setting of its own. So the canvas backing store is
  // CSS size times devicePixelRatio, the CSS size stays put, and a camera zoom lets
  // all drawing stay in logical pixels. The media query fires when the ratio changes:
  // a move to another monitor, or browser zoom. The view's CSS size is fixed, so plain
  // window resizes need nothing here.
  private fitToDisplay() {
    const ratio = globalThis.devicePixelRatio || 1;
    this.scale.resize(
      Math.round(VIEW_WIDTH * ratio),
      Math.round(VIEW_HEIGHT * ratio),
    );
    this.scale.canvas.style.width = `${VIEW_WIDTH}px`;
    this.scale.canvas.style.height = `${VIEW_HEIGHT}px`;
    this.cameras.main.setZoom(ratio);
    matchMedia(`(resolution: ${ratio}dppx)`).addEventListener(
      "change",
      () => this.fitToDisplay(),
      { once: true },
    );
  }

  show(event: GameEvent): Promise<void> {
    switch (event.type) {
      case "moved":
        this.drawCellsAround(event.to);
        return this.walk(event.to, event.direction);
      case "blocked":
        return this.bump(event.at, event.toward);
      case "gathered":
        return this.flash(COLLECT_COLOR, COLLECT_MS);
      case "empty":
        return this.flash(EMPTY_COLOR, COLLECT_MS);
      case "crafted":
        return Promise.resolve();
      case "cantCraft":
        return Promise.resolve();
      case "won":
        return Promise.resolve();
      default:
        // A new event type fails to type-check here until it has a presentation.
        event satisfies never;
        return Promise.resolve();
    }
  }

  private walk(to: Cell, direction: Direction): Promise<void> {
    switch (direction) {
      case ("north"):
        this.marker.setTexture("squirrelBack");
        break;
      case ("south"):
        this.marker.setTexture("squirrelFront");
        break;
      case ("east"):
        this.marker.setTexture("squirrelRight");
        break;
      case ("west"):
        this.marker.setTexture("squirrelLeft");
        break;
    }
    return new Promise((done) => {
      this.tweens.add({
        targets: this.marker,
        ...cellCenter(to),
        duration: WALK_MS,
        onComplete: () => done(),
      });
    });
  }

  // Lurch part of the way toward the blocked cell, flash, and come back.
  private bump(at: Cell, toward: Cell): Promise<void> {
    const start = cellCenter(at);
    const target = cellCenter(toward);
    this.marker.setTint(BUMP_COLOR);
    return new Promise((done) => {
      this.tweens.add({
        targets: this.marker,
        x: start.x + (target.x - start.x) * 0.3,
        y: start.y + (target.y - start.y) * 0.3,
        duration: BUMP_MS,
        yoyo: true,
        onComplete: () => {
          this.marker.clearTint();
          done();
        },
      });
    });
  }

  // Gather animation
  private flash(color: number, duration: number): Promise<void> {
    this.marker.setTint(color);
    return new Promise((done) => {
      this.tweens.add({
        targets: this.marker,
        scale: this.marker.setDisplaySize(CELL_SIZE * 1.2, CELL_SIZE * 1.2),
        alpha: 0.1,
        duration: duration,
        yoyo: true,
        onComplete: () => {
          this.marker.clearTint();
          this.marker.setDisplaySize(CELL_SIZE, CELL_SIZE);
          this.marker.setAlpha(1);
          done();
        },
      });
    });
  }

  // Paint only what is near the camera. Asking the core again costs little, and
  // the world itself is never stored.
  private drawCellsAround({ x: centerX, y: centerY }: Cell) {
    this.ground.clear();
    for (let y = centerY - CELLS_DOWN; y <= centerY + CELLS_DOWN; y++) {
      for (let x = centerX - CELLS_ACROSS; x <= centerX + CELLS_ACROSS; x++) {
        this.ground.fillStyle(TERRAIN_COLORS[terrainAt(this.seed, x, y)]);
        this.ground.fillRect(
          x * CELL_SIZE,
          y * CELL_SIZE,
          CELL_SIZE - 1,
          CELL_SIZE - 1,
        );
      }
    }
  }
}

// Resolves once Phaser has booted and the scene exists. Phaser's input and audio
// are off: this project only asks it to draw.
export function startGridView(
  parent: HTMLElement,
  state: GameState,
): Promise<GridView> {
  return new Promise((ready) => {
    const view = new GridView(state);
    new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      backgroundColor: "#443f3b",
      banner: false,
      audio: { noAudio: true },
      input: { keyboard: false, mouse: false, touch: false, gamepad: false },
      scene: view,
      callbacks: {
        postBoot: () => ready(view),
      },
    });
  });
}
