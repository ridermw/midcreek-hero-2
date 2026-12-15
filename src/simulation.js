export const START = { x: 700, y: 640 };
export const LEAK = { x: 852, y: 522 };

export const ROUTES = {
  foot: [
    { x: 744, y: 621 },
    { x: 784, y: 585 },
    { x: 816, y: 552 },
    LEAK,
  ],
  cart: [
    { x: 628, y: 590 },
    { x: 632, y: 520 },
    { x: 688, y: 465 },
    { x: 760, y: 448 },
    { x: 810, y: 476 },
    LEAK,
  ],
};

export function createGame() {
  return {
    phase: "start",
    route: null,
    step: 0,
    player: { ...START },
    fixed: false,
    moves: 0,
  };
}

export function startShift(game) {
  if (game.phase !== "start" && game.phase !== "won") return game;
  return { ...game, phase: "route", route: null, step: 0, player: { ...START }, fixed: false, moves: 0 };
}

export function chooseRoute(game, route) {
  if (game.phase !== "route" || !ROUTES[route]) return game;
  return { ...game, phase: "travel", route, step: 0, player: { ...START } };
}

export function advance(game) {
  if (game.phase !== "travel" || !game.route) return game;
  const nextStep = Math.min(game.step + 1, ROUTES[game.route].length);
  const player = ROUTES[game.route][nextStep - 1];
  return {
    ...game,
    step: nextStep,
    player: { ...player },
    moves: game.moves + 1,
    phase: nextStep === ROUTES[game.route].length ? "repair" : "travel",
  };
}

export function repair(game) {
  if (game.phase !== "repair") return game;
  return { ...game, fixed: true, phase: "won" };
}
