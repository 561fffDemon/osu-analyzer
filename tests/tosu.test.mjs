import { test } from "node:test";
import assert from "node:assert/strict";
import { describe, connect } from "../src/tosu.ts";

test("tosu v2: карта, точность, комбо и миссы", () => {
  assert.equal(
    describe({
      client: "lazer",
      state: { name: "Playing" },
      beatmap: { artist: "A", title: "B", version: "4K" },
      play: { accuracy: 97.25, combo: { current: 0 }, hits: { 0: 0 } },
    }),
    "lazer · Playing · A — B · 4K · 97.25% · 0× · Миссы: 0",
  );
  assert.equal(
    describe({ client: "stable", state: { name: "Menu" } }),
    "stable · Menu",
  );
});
test("подключение, некорректный пакет и восстановление", (t) => {
  let socket;
  const orig = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = orig;
  });
  globalThis.WebSocket = class {
    constructor(url) {
      assert.equal(url, "ws://127.0.0.1:24050/websocket/v2");
      socket = this;
    }
  };
  let state;
  connect((text, ok) => (state = { text, ok }));
  socket.onopen();
  assert.equal(state.ok, true);
  socket.onmessage({ data: "{" });
  assert.equal(state.ok, false);
  socket.onmessage({
    data: '{"state":{"name":"Playing"},"play":{"hits":{"0":3}}}',
  });
  assert.equal(state.text, "osu! · Playing · Миссы: 3");
});
import { watchRounds } from "../src/tosu.ts";
test("play → resultScreen opens one matching round; retry starts another", () => {
  const rounds = [];
  let started = 0,
    now = 1000;
  const handle = watchRounds(
    () => started++,
    (r) => rounds.push(r),
    () => {},
    () => now,
  );
  const play = {
    state: { number: 2, name: "play" },
    client: "lazer",
    play: { playerName: "A", mode: { number: 3 } },
    beatmap: { checksum: "c".repeat(32) },
  };
  handle(play);
  handle(play);
  now = 15000;
  handle({ state: { name: "busy" } });
  now = 15500;
  handle({ state: { number: 7, name: "resultScreen" } });
  handle({ state: { number: 7 } });
  assert.equal(started, 1);
  assert.deepEqual(rounds, [
    {
      since: 1000,
      md: "c".repeat(32),
      client: "lazer",
      mode: "mania",
      player: "A",
    },
  ]);
  handle(play);
  handle({ state: { number: 7 } });
  assert.equal(rounds.length, 2);
});
test("failed attempt returning to menu does not open results", () => {
  let cancelled = 0,
    now = 1;
  const handle = watchRounds(
    () => {},
    () => assert.fail(),
    () => cancelled++,
    () => now,
  );
  handle({ state: { name: "Playing" }, play: { failed: true } });
  now = 3000;
  handle({ state: { name: "menu" } });
  assert.equal(cancelled, 1);
});
test("leaving before the first note never looks for a replay", () => {
  let now = 0,
    cancels = 0,
    finished = 0;
  const handle = watchRounds(
    () => {},
    () => finished++,
    () => cancels++,
    () => now,
  );
  handle({ state: { number: 2 }, play: { failed: false } });
  now = 250;
  handle({ state: { number: 5, name: "selectPlay" } });
  now = 4000;
  handle({ state: { number: 5 } });
  assert.equal(cancels, 1);
  assert.equal(finished, 0);
  handle({ state: { number: 2 } });
  now += 1700;
  handle({ state: { name: "busy" } });
  assert.equal(finished, 0);
  handle({ state: { number: 7, name: "resultScreen" } });
  assert.equal(finished, 1);
});
