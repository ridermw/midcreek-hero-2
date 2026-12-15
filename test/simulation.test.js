import test from "node:test";
import assert from "node:assert/strict";
import { advance, chooseRoute, createGame, repair, startShift } from "../src/simulation.js";

test("foot route reaches the repair action in four touch advances", () => {
  let game = startShift(createGame());
  game = chooseRoute(game, "foot");
  for (let step = 0; step < 4; step += 1) game = advance(game);
  assert.equal(game.phase, "repair");
  assert.equal(game.moves, 4);
  game = repair(game);
  assert.equal(game.phase, "won");
  assert.equal(game.fixed, true);
});

test("cart route stays longer than walking and wins with six advances", () => {
  let game = chooseRoute(startShift(createGame()), "cart");
  for (let step = 0; step < 5; step += 1) game = advance(game);
  assert.equal(game.phase, "travel");
  game = advance(game);
  assert.equal(game.phase, "repair");
  assert.equal(game.moves, 6);
});

test("reset returns to a playable start and invalid actions do not advance", () => {
  let game = createGame();
  assert.equal(advance(game), game);
  game = startShift(game);
  game = chooseRoute(game, "foot");
  game = advance(game);
  game = createGame();
  assert.equal(game.phase, "start");
  assert.equal(game.fixed, false);
  assert.equal(game.moves, 0);
  assert.equal(game.player.x, 700);
});

test("route selection cannot bypass the start or choose an unknown path", () => {
  const initial = createGame();
  assert.equal(chooseRoute(initial, "foot"), initial);
  const routePick = startShift(initial);
  assert.equal(chooseRoute(routePick, "teleport"), routePick);
});
