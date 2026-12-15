import { Application, Container, Graphics, Text } from "pixi.js";
import { buildScene } from "../scene.js";

const parseColor = (value) => {
  const match = /^#([0-9a-f]{6})$/i.exec(value ?? "");
  return match ? Number.parseInt(match[1], 16) : 0x152532;
};

export async function createPixiRenderer(canvas, onFrame) {
  const app = new Application();
  await app.init({
    canvas,
    autoStart: false,
    backgroundColor: 0x95a6af,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: "webgl",
    powerPreference: "high-performance",
  });
  app.stop();
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  const staticScene = new Graphics();
  const dynamicScene = new Graphics();
  const textLayer = new Container();
  const textPool = [];
  app.stage.addChild(staticScene, dynamicScene, textLayer);
  let game;
  let staticCommands;
  let cachedFault;
  let requestId = 0;
  let active = false;
  let width = 1;
  let height = 1;
  let worldScale = 1;
  let cameraX = 768;
  let cameraY = 512;

  const drawGraphics = (target, commands) => {
    target.clear();
    for (const command of commands) {
      const fill = command.fill ? { color: parseColor(command.fill), alpha: command.alpha ?? 1 } : undefined;
      const stroke = command.stroke
        ? { color: parseColor(command.stroke), width: command.width ?? 1, alpha: command.alpha ?? 1 }
        : undefined;
      if (command.kind === "poly") {
        target.poly(command.points.flatMap(({ x, y }) => [x, y]));
        if (fill) target.fill(fill);
        if (stroke) target.stroke(stroke);
      } else if (command.kind === "line") {
        target.moveTo(command.points[0].x, command.points[0].y);
        for (const point of command.points.slice(1)) target.lineTo(point.x, point.y);
        target.stroke({ color: parseColor(command.color), width: command.width ?? 1, alpha: command.alpha ?? 1 });
      } else if (command.kind === "circle") {
        target.circle(command.x, command.y, command.r);
        if (fill) target.fill(fill);
        if (stroke) target.stroke(stroke);
      }
    }
  };

  const drawText = (commands) => {
    let textIndex = 0;
    for (const command of commands) {
      if (command.kind !== "text") continue;
      let label = textPool[textIndex];
      if (!label) {
        label = new Text({ text: command.value, style: { fontFamily: "Arial", fontSize: command.size, fontWeight: command.weight, fill: command.color } });
        textPool.push(label);
        textLayer.addChild(label);
      }
      label.text = command.value;
      label.style.fontSize = command.size;
      label.style.fontWeight = command.weight;
      label.style.fill = command.color;
      label.alpha = command.alpha ?? 1;
      label.position.set(command.x, command.y - command.size);
      label.visible = true;
      textIndex += 1;
    }
    for (let i = textIndex; i < textPool.length; i += 1) textPool[i].visible = false;
  };

  const resize = () => {
    const bounds = canvas.parentElement.getBoundingClientRect();
    width = Math.max(bounds.width, 1);
    height = Math.max(bounds.height, 1);
    app.renderer.resize(width, height);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    worldScale = Math.max(width / 1536, height / 1024);
    cameraX = width / height < 0.95 ? 724 : 768;
    cameraY = 512;
    const x = width / 2 - cameraX * worldScale;
    const y = height / 2 - cameraY * worldScale;
    staticScene.scale.set(worldScale);
    staticScene.position.set(x, y);
    dynamicScene.scale.set(worldScale);
    dynamicScene.position.set(x, y);
    textLayer.scale.set(worldScale);
    textLayer.position.set(x, y);
    staticCommands = undefined;
  };

  const render = (timestamp) => {
    requestId = 0;
    if (!active) return;
    const started = performance.now();
    const scene = buildScene(game, timestamp);
    if (!staticCommands || cachedFault !== game.fixed) {
      staticCommands = scene.static;
      cachedFault = game.fixed;
      drawGraphics(staticScene, staticCommands);
    }
    drawGraphics(dynamicScene, scene.dynamic);
    drawText([...staticCommands, ...scene.dynamic]);
    app.render();
    onFrame(performance.now() - started);
  };

  const schedule = () => {
    if (active && !requestId) requestId = requestAnimationFrame(render);
  };
  const onResize = () => {
    resize();
    schedule();
  };

  window.addEventListener("resize", onResize, { passive: true });
  resize();
  return {
    start(nextGame) {
      game = nextGame;
      active = true;
      schedule();
    },
    update(nextGame) {
      game = nextGame;
      schedule();
    },
    destroy() {
      active = false;
      cancelAnimationFrame(requestId);
      window.removeEventListener("resize", onResize);
      app.destroy(false, { children: true });
    },
  };
}
