import { LEAK, ROUTES, START } from "./simulation.js";

const ink = "#152532";
const pale = "#eef1ef";
const teal = "#42bdb2";
const yellow = "#f4ca42";
const lime = "#9cdd4f";

function createSceneCommands() {
  const commands = [];
  const poly = (points, fill, stroke = ink, width = 3, alpha = 1) =>
    commands.push({ kind: "poly", points, fill, stroke, width, alpha });
  const line = (points, color = ink, width = 3, alpha = 1) =>
    commands.push({ kind: "line", points, color, width, alpha });
  const circle = (x, y, r, fill, stroke = ink, width = 2, alpha = 1) =>
    commands.push({ kind: "circle", x, y, r, fill, stroke, width, alpha });
  const text = (value, x, y, size, color = ink, weight = 700, alpha = 1) =>
    commands.push({ kind: "text", value, x, y, size, color, weight, alpha });
  const box = (x, y, w, d, h, top = pale, front = "#dbe0e2", side = "#aebac2") => {
    const a = { x, y };
    const b = { x: x + w, y: y - w * 0.47 };
    const c = { x: x + w + d, y: y - w * 0.47 + d * 0.47 };
    const e = { x: x + d, y: y + d * 0.47 };
    poly(
      [
        { x: a.x + 13, y: a.y + h + 18 },
        { x: b.x + 13, y: b.y + h + 18 },
        { x: c.x + 13, y: c.y + h + 18 },
        { x: e.x + 13, y: e.y + h + 18 },
      ],
      "#4d606b",
      "#4d606b",
      1,
      0.22,
    );
    poly([a, e, { x: e.x, y: e.y + h }, { x: a.x, y: a.y + h }], front, ink, 4);
    poly([e, c, { x: c.x, y: c.y + h }, { x: e.x, y: e.y + h }], side, ink, 4);
    poly([a, b, c, e], top, ink, 4);
    return { a, b, c, e, h };
  };
  return { commands, poly, line, circle, text, box };
}

export function buildStaticScene(fixed) {
  const { commands, poly, line, circle, text, box } = createSceneCommands();
  poly([{ x: -180, y: 120 }, { x: 1510, y: -430 }, { x: 1830, y: 860 }, { x: 0, y: 1290 }], "#dce3e5", ink, 7);
  poly([{ x: -130, y: 820 }, { x: 1000, y: 415 }, { x: 1690, y: 700 }, { x: 410, y: 1120 }], "#bac6cc", "#778791", 5);

  for (let i = 0; i < 10; i += 1) {
    const x = -180 + i * 210;
    line([{ x, y: 112 }, { x: x + 420, y: 1014 }], i % 2 ? "#b7c1c6" : "#c5ced1", 2, 0.7);
  }
  for (let i = 0; i < 8; i += 1) {
    const y = 55 + i * 144;
    line([{ x: -110, y }, { x: 1420, y: y - 560 }], "#b5c0c5", 2, 0.62);
  }

  for (const [a, b] of [
    [{ x: -30, y: 782 }, { x: 1040, y: 335 }],
    [{ x: 116, y: 980 }, { x: 1180, y: 540 }],
    [{ x: -150, y: 475 }, { x: 650, y: 127 }],
    [{ x: 150, y: 110 }, { x: 1170, y: 690 }],
    [{ x: 450, y: -20 }, { x: 1380, y: 512 }],
  ]) {
    line([a, b], "#e7b92c", 12, 0.95);
    line([a, b], "#f9dc6b", 3, 0.9);
  }

  const rackSet = [
    [35, 75, 152, 72, 196], [173, 151, 150, 70, 196], [310, 226, 150, 70, 194],
    [447, 301, 148, 70, 194], [584, 376, 146, 70, 194], [718, 450, 145, 70, 188],
    [854, 525, 144, 68, 182], [989, 597, 144, 68, 174],
    [470, -22, 130, 65, 183], [588, 42, 130, 65, 183], [706, 106, 130, 65, 183],
    [824, 170, 130, 65, 183], [942, 234, 130, 65, 183], [1060, 298, 130, 65, 183],
  ];

  rackSet.forEach(([x, y, w, d, h], index) => {
    const alarm = index === 6 && !fixed;
    const r = box(x, y, w, d, h, index % 3 === 0 ? "#f5f6f1" : "#e4e9e9", "#d0d8da", "#a9b5bc");
    const dx = r.c.x - r.e.x;
    const dy = r.c.y - r.e.y;
    const facePoint = (fraction, down = 0) => ({ x: r.e.x + dx * fraction, y: r.e.y + dy * fraction + down });
    for (let row = 0; row < 7; row += 1) {
      const down = 15 + row * 23;
      const left = facePoint(0.08, down);
      const right = facePoint(0.91, down);
      const rightLow = facePoint(0.91, down + 16);
      const leftLow = facePoint(0.08, down + 16);
      poly(
        [left, right, rightLow, leftLow],
        alarm && row === 4 ? "#733d38" : row % 2 ? "#2a3e4c" : "#354c5a",
        "#172a37",
        1.8,
      );
      for (let col = 1; col < 8; col += 1) {
        const fraction = 0.08 + col * 0.103;
        const a = facePoint(fraction, down + 4);
        const b = facePoint(fraction, down + 12);
        line([a, b], "#778993", 1.2, 0.8);
      }
      for (let led = 0; led < 5; led += 1) {
        const point = facePoint(0.13 + led * 0.15, down + 5);
        circle(point.x, point.y, 1.9, alarm && row === 4 ? "#ff764e" : led === 0 ? "#69d8c6" : "#82a2ad", "#182d39", 0.8);
      }
    }
    poly(
      [
        { x: r.a.x + 10, y: r.a.y + 30 },
        { x: r.e.x - 7, y: r.e.y + 30 },
        { x: r.e.x - 7, y: r.e.y + h - 12 },
        { x: r.a.x + 10, y: r.a.y + h - 12 },
      ],
      "#c5ced1",
      "#85949c",
      2,
    );
    for (let vent = 0; vent < 6; vent += 1) {
      const y0 = r.a.y + 56 + vent * 19;
      line([{ x: r.a.x + 14, y: y0 }, { x: r.e.x - 11, y: y0 + d * 0.47 }], "#87969d", 2, 0.76);
    }
    line([{ x: r.a.x + 8, y: r.a.y + h - 15 }, { x: r.a.x + 8, y: r.a.y + 20 }], "#f4f4ed", 4, 0.8);
    line([{ x: r.a.x + 84, y: r.a.y + h - 8 }, { x: r.a.x + 84, y: r.a.y + 17 }], "#f4f4ed", 4, 0.7);
    line([{ x: r.a.x + 17, y: r.a.y + 8 }, { x: r.b.x + 16, y: r.b.y + 8 }], "#ffffff", 4, 0.72);
    for (let coolingRib = 0; coolingRib < 4; coolingRib += 1) {
      const t = 0.16 + coolingRib * 0.14;
      line(
        [
          { x: r.a.x + (r.b.x - r.a.x) * t, y: r.a.y + (r.b.y - r.a.y) * t + 6 },
          { x: r.e.x + (r.c.x - r.e.x) * t, y: r.e.y + (r.c.y - r.e.y) * t + 6 },
        ],
        "#b5c1c5",
        2,
        0.85,
      );
    }
    if (alarm) {
      poly(
        [
          { x: x + 42, y: y - 22 },
          { x: x + 74, y: y - 38 },
          { x: x + 106, y: y - 22 },
          { x: x + 106, y: y + 26 },
          { x: x + 42, y: y + 58 },
        ],
        "#773b36",
        "#e85543",
        4,
      );
      text("ALERT", x + 49, y + 5, 11, "#ffb18e", 900);
    }
  });

  for (let i = 0; i < 12; i += 1) {
    const x = -20 + i * 115;
    const y = 123 + i * 62;
    line([{ x, y }, { x: x + 860, y: y + 491 }], "#243440", 14, 0.95);
    line([{ x: x + 1, y: y - 5 }, { x: x + 860, y: y + 486 }], "#788790", 4, 0.85);
    line([{ x: x + 4, y: y + 4 }, { x: x + 862, y: y + 495 }], "#f0bf30", 5, 0.95);
    for (let t = 0; t < 8; t += 1) {
      const xx = x + t * 108;
      const yy = y + t * 62;
      line([{ x: xx, y: yy - 8 }, { x: xx + 23, y: yy + 7 }], "#a6b0b4", 2, 0.9);
      line([{ x: xx + 14, y: yy - 4 }, { x: xx + 37, y: yy + 11 }], "#101f2a", 1.5, 0.8);
    }
    if (i % 3 === 0) {
      line([{ x: x + 160, y: y + 85 }, { x: x + 145, y: y + 20 }, { x: x + 148, y: y - 20 }], "#182733", 8);
      circle(x + 148, y - 20, 7, "#111f2a", "#080e13", 2);
    }
  }

  const coolers = [[105, 582], [310, 710], [500, 822]];
  coolers.forEach(([x, y], i) => {
    const c = box(x, y, 150, 75, 116, "#e7eceb", "#d1dadd", "#abb8bf");
    poly(
      [
        { x: c.a.x + 23, y: c.a.y + 25 },
        { x: c.a.x + 83, y: c.a.y - 2 },
        { x: c.a.x + 123, y: c.a.y + 17 },
        { x: c.a.x + 63, y: c.a.y + 44 },
      ],
      "#87949a",
      ink,
      3,
    );
    circle(c.a.x + 75, c.a.y + 21, 28, "#34444d", "#182733", 4);
    circle(c.a.x + 75, c.a.y + 21, 5, "#a9d8d5", "#192a33", 2);
    for (let blade = 0; blade < 4; blade += 1) {
      const angle = (Math.PI * blade) / 2;
      const direction = { x: Math.cos(angle), y: Math.sin(angle) };
      const side = { x: -direction.y, y: direction.x };
      poly(
        [
          { x: c.a.x + 75 + side.x * 4, y: c.a.y + 21 + side.y * 4 },
          { x: c.a.x + 75 + direction.x * 23 + side.x * 8, y: c.a.y + 21 + direction.y * 23 + side.y * 8 },
          { x: c.a.x + 75 + direction.x * 27 - side.x * 2, y: c.a.y + 21 + direction.y * 27 - side.y * 2 },
          { x: c.a.x + 75 + direction.x * 6 - side.x * 4, y: c.a.y + 21 + direction.y * 6 - side.y * 4 },
        ],
        "#bac8cc",
        "#d9e0df",
        1.5,
      );
    }
    poly([{ x: c.a.x + 23, y: c.a.y + 62 }, { x: c.a.x + 54, y: c.a.y + 48 }, { x: c.a.x + 54, y: c.a.y + 92 }, { x: c.a.x + 23, y: c.a.y + 106 }], "#39a99e", ink, 3);
    text(`CR-${String(i + 1).padStart(2, "0")}`, c.a.x + 25, c.a.y + 117, 10, "#e9f4f2", 800);
  });

  line([{ x: -42, y: 720 }, { x: 254, y: 592 }, { x: 526, y: 743 }, { x: 788, y: 886 }], "#178f89", 28);
  line([{ x: -42, y: 714 }, { x: 254, y: 586 }, { x: 526, y: 737 }, { x: 788, y: 880 }], "#5dd1c2", 10);
  for (let i = 0; i < 9; i += 1) {
    const x = 25 + i * 84;
    const y = 690 + i * 22;
    line([{ x, y }, { x: x + 20, y: y + 12 }], "#d0eee4", 2, 0.7);
  }
  for (const x of [165, 448, 650]) {
    line([{ x, y: 615 + x * 0.28 }, { x, y: 652 + x * 0.28 }], "#e9b72b", 8);
    circle(x, 615 + x * 0.28, 6, "#e9b72b", ink, 2);
  }

  return commands;
}

export function buildDynamicScene(game, time = 0) {
  const { commands, poly, line, circle, text, box } = createSceneCommands();
  if (game.route) {
    const route = [START, ...ROUTES[game.route]];
    const shown = game.phase === "won" ? route.length : Math.max(1, game.step + 1);
    for (let i = 0; i < shown - 1; i += 1) {
      const color = game.route === "foot" ? "#53d0c0" : "#ff9b53";
      line([route[i], route[i + 1]], "#17303a", 16, 0.82);
      line([route[i], route[i + 1]], color, 8, 0.95);
      for (const point of [route[i], route[i + 1]]) circle(point.x, point.y, 7, color, "#17303a", 2);
    }
  }

  const cartX = game.route === "cart" ? game.player.x - 88 : START.x - 90;
  const cartY = game.route === "cart" ? game.player.y + 29 : START.y + 28;
  const cart = box(cartX, cartY, 62, 33, 54, "#df4f39", "#9d332c", "#742e2c");
  poly([{ x: cart.a.x + 10, y: cart.a.y + 8 }, { x: cart.a.x + 40, y: cart.a.y - 7 }, { x: cart.a.x + 55, y: cart.a.y }, { x: cart.a.x + 25, y: cart.a.y + 16 }], "#f3a347", "#4b3030", 2);
  for (const dx of [10, 52]) circle(cart.a.x + dx, cart.a.y + 53, 8, "#25333b", "#111b21", 2);
  line([{ x: cart.e.x - 3, y: cart.e.y - 4 }, { x: cart.e.x - 18, y: cart.e.y + 12 }], "#2a3840", 4);
  void cart;

  if (!game.fixed) {
    const pulse = 0.62 + (Math.sin(time / 180) + 1) * 0.16;
    for (let i = 5; i > 0; i -= 1) {
      circle(LEAK.x, LEAK.y + 40, 17 + i * 11, "#1eb9cf", "#1eb9cf", 1, pulse / (i + 1));
    }
    poly(
      [
        { x: LEAK.x - 70, y: LEAK.y + 43 },
        { x: LEAK.x - 52, y: LEAK.y + 26 },
        { x: LEAK.x - 29, y: LEAK.y + 31 },
        { x: LEAK.x - 9, y: LEAK.y + 19 },
        { x: LEAK.x + 15, y: LEAK.y + 33 },
        { x: LEAK.x + 39, y: LEAK.y + 25 },
        { x: LEAK.x + 68, y: LEAK.y + 48 },
        { x: LEAK.x + 42, y: LEAK.y + 67 },
        { x: LEAK.x - 44, y: LEAK.y + 66 },
      ],
      "#29c7d7",
      "#198e9e",
      3,
      0.88,
    );
    circle(LEAK.x - 13, LEAK.y + 4 + Math.sin(time / 160) * 4, 8, "#3ce2ed", "#167e8b", 2);
    circle(LEAK.x + 17, LEAK.y + 18, 5, "#e2ffff", "#238d98", 2);
    circle(LEAK.x + 34, LEAK.y + 52, 4, "#e3ffff", "#238d98", 2);
    poly([{ x: LEAK.x + 7, y: LEAK.y - 20 }, { x: LEAK.x + 25, y: LEAK.y - 29 }, { x: LEAK.x + 25, y: LEAK.y - 4 }, { x: LEAK.x + 7, y: LEAK.y + 5 }], "#24c9de", "#167e8b", 2);
    circle(LEAK.x + 16, LEAK.y - 42, 3, "#36d5e0", "#167e8b", 1);
    poly([{ x: LEAK.x + 7, y: LEAK.y - 86 }, { x: LEAK.x + 33, y: LEAK.y - 99 }, { x: LEAK.x + 59, y: LEAK.y - 86 }, { x: LEAK.x + 59, y: LEAK.y - 47 }, { x: LEAK.x + 33, y: LEAK.y - 34 }, { x: LEAK.x + 7, y: LEAK.y - 47 }], "#e34437", ink, 4);
    text("!", LEAK.x + 25, LEAK.y - 52, 26, "#fff7e8", 900);
  } else {
    circle(LEAK.x, LEAK.y + 42, 38, "#49d9c9", "#217f77", 3, 0.5);
    text("SEALED", LEAK.x - 126, LEAK.y + 105, 12, "#10313a", 900);
  }

  const p = game.player;
  circle(p.x + 2, p.y + 35, 35, "#42545c", "#26363e", 1, 0.22);
  line([{ x: p.x - 11, y: p.y + 67 }, { x: p.x - 15, y: p.y + 93 }], "#26323a", 9);
  line([{ x: p.x + 12, y: p.y + 67 }, { x: p.x + 17, y: p.y + 92 }], "#26323a", 9);
  poly([{ x: p.x - 24, y: p.y + 91 }, { x: p.x - 10, y: p.y + 88 }, { x: p.x - 1, y: p.y + 94 }, { x: p.x - 23, y: p.y + 99 }], "#15252e", ink, 2);
  poly([{ x: p.x + 7, y: p.y + 92 }, { x: p.x + 22, y: p.y + 89 }, { x: p.x + 31, y: p.y + 95 }, { x: p.x + 9, y: p.y + 101 }], "#15252e", ink, 2);
  poly([{ x: p.x - 26, y: p.y + 18 }, { x: p.x + 24, y: p.y + 15 }, { x: p.x + 30, y: p.y + 63 }, { x: p.x + 12, y: p.y + 74 }, { x: p.x - 22, y: p.y + 67 }], "#49616d", ink, 3);
  poly([{ x: p.x - 20, y: p.y + 16 }, { x: p.x + 18, y: p.y + 14 }, { x: p.x + 26, y: p.y + 49 }, { x: p.x + 6, y: p.y + 58 }, { x: p.x - 19, y: p.y + 50 }], lime, ink, 3);
  line([{ x: p.x - 2, y: p.y + 17 }, { x: p.x + 2, y: p.y + 54 }], "#f2f7df", 5);
  line([{ x: p.x - 24, y: p.y + 25 }, { x: p.x - 43, y: p.y + 45 }, { x: p.x - 30, y: p.y + 55 }], "#dfb78a", 8);
  line([{ x: p.x + 21, y: p.y + 23 }, { x: p.x + 34, y: p.y + 41 }, { x: p.x + 22, y: p.y + 51 }], "#dfb78a", 8);
  circle(p.x - 30, p.y + 56, 6, "#bd8f6e", ink, 2);
  circle(p.x + 20, p.y + 52, 6, "#bd8f6e", ink, 2);
  poly([{ x: p.x - 17, y: p.y - 9 }, { x: p.x - 10, y: p.y - 26 }, { x: p.x + 13, y: p.y - 26 }, { x: p.x + 23, y: p.y - 12 }, { x: p.x + 18, y: p.y - 5 }, { x: p.x - 15, y: p.y - 4 }], "#0c91d4", ink, 3);
  line([{ x: p.x - 17, y: p.y - 9 }, { x: p.x + 22, y: p.y - 10 }], "#64d6f1", 3);
  circle(p.x - 4, p.y + 1, 17, "#d5a77f", ink, 3);
  poly([{ x: p.x - 19, y: p.y + 12 }, { x: p.x + 14, y: p.y + 9 }, { x: p.x + 25, y: p.y + 20 }, { x: p.x - 25, y: p.y + 26 }], "#e3ba94", ink, 2);
  if (game.phase === "repair") {
    circle(p.x + 43, p.y + 14, 20, "#13a3df", "#122b39", 3);
    text("✓", p.x + 36, p.y + 22, 20, "#fff", 900);
  }
  line([{ x: p.x - 3, y: p.y + 47 }, { x: p.x + 27, y: p.y + 39 }], "#172a35", 3);

  if (game.phase === "route") {
    poly([{ x: START.x - 44, y: START.y + 38 }, { x: START.x + 45, y: START.y + 5 }, { x: START.x + 82, y: START.y + 25 }, { x: START.x - 8, y: START.y + 60 }], "#45b7a5", "#164c50", 3, 0.84);
    text("SELECT ROUTE", START.x - 50, START.y - 30, 13, "#183441", 900);
  }

  return commands;
}
