import { buildScene } from "../scene.js";

export function createCanvasRenderer(canvas, onFrame) {
  const context = canvas.getContext("2d", { alpha: false, desynchronized: true });
  if (!context) throw new Error("Canvas 2D is not available in this browser.");
  const staticCanvas = document.createElement("canvas");
  const staticContext = staticCanvas.getContext("2d", { alpha: true });
  if (!staticContext) throw new Error("An offscreen 2D canvas is not available in this browser.");
  let game;
  let staticCommands;
  let cachedFault;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let worldScale = 1;
  let cameraX = 768;
  let cameraY = 512;
  let requestId = 0;
  let active = false;
  const onResize = () => {
    resize();
    schedule();
  };

  const resize = () => {
    const bounds = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(bounds.width, 1);
    height = Math.max(bounds.height, 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    staticCanvas.width = canvas.width;
    staticCanvas.height = canvas.height;
    worldScale = Math.max(width / 1536, height / 1024);
    cameraX = width / height < 0.95 ? 724 : 768;
    cameraY = 512;
    staticCommands = undefined;
  };

  const setWorldTransform = (target) => {
    target.setTransform(
      worldScale * dpr,
      0,
      0,
      worldScale * dpr,
      (width / 2 - cameraX * worldScale) * dpr,
      (height / 2 - cameraY * worldScale) * dpr,
    );
  };

  const drawCommands = (target, commands) => {
    for (const command of commands) {
      target.globalAlpha = command.alpha ?? 1;
      target.lineWidth = command.width ?? 1;
      target.lineJoin = "round";
      target.lineCap = "round";
      if (command.kind === "poly") {
        target.beginPath();
        target.moveTo(command.points[0].x, command.points[0].y);
        for (const point of command.points.slice(1)) target.lineTo(point.x, point.y);
        target.closePath();
        if (command.fill) {
          target.fillStyle = command.fill;
          target.fill();
        }
        if (command.stroke) {
          target.strokeStyle = command.stroke;
          target.stroke();
        }
      } else if (command.kind === "line") {
        target.beginPath();
        target.moveTo(command.points[0].x, command.points[0].y);
        for (const point of command.points.slice(1)) target.lineTo(point.x, point.y);
        target.strokeStyle = command.color;
        target.stroke();
      } else if (command.kind === "circle") {
        target.beginPath();
        target.arc(command.x, command.y, command.r, 0, Math.PI * 2);
        target.fillStyle = command.fill;
        target.fill();
        if (command.stroke) {
          target.strokeStyle = command.stroke;
          target.stroke();
        }
      } else if (command.kind === "text") {
        target.font = `${command.weight} ${command.size}px Arial, sans-serif`;
        target.fillStyle = command.color;
        target.fillText(command.value, command.x, command.y);
      }
    }
    target.globalAlpha = 1;
  };

  const draw = (timestamp) => {
    requestId = 0;
    if (!active) return;
    const started = performance.now();
    const scene = buildScene(game, timestamp);
    if (!staticCommands || cachedFault !== game.fixed) {
      staticCommands = scene.static;
      cachedFault = game.fixed;
      staticContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      const backdrop = staticContext.createLinearGradient(0, 0, width, height);
      backdrop.addColorStop(0, "#ccd7dc");
      backdrop.addColorStop(1, "#7f929d");
      staticContext.fillStyle = backdrop;
      staticContext.fillRect(0, 0, width, height);
      setWorldTransform(staticContext);
      drawCommands(staticContext, staticCommands);
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(staticCanvas, 0, 0);
    setWorldTransform(context);
    drawCommands(context, scene.dynamic);
    onFrame(performance.now() - started);
  };

  const schedule = () => {
    if (active && !requestId) requestId = requestAnimationFrame(draw);
  };

  return {
    start(nextGame) {
      game = nextGame;
      resize();
      active = true;
      window.addEventListener("resize", onResize, { passive: true });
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
    },
  };
}
