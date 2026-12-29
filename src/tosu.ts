type Packet = {
  client?: string;
  state?: { name?: string; number?: number };
  settings?: { skin?: { name?: string } };
  resultsScreen?: { playerName?: string };
  beatmap?: {
    checksum?: string;
    mode?: { number?: number };
    title?: string;
    artist?: string;
    version?: string;
  };
  play?: {
    playerName?: string;
    failed?: boolean;
    mode?: { number?: number };
    accuracy?: number;
    combo?: { current?: number };
    hits?: { "0"?: number; miss?: number };
  };
};
export function describe(packet: Packet): string {
  const { client, state, beatmap, play } = packet;
  const map = [beatmap?.artist, beatmap?.title].filter(Boolean).join(" — ");
  const misses = play?.hits?.["0"] ?? play?.hits?.miss;
  return [
    typeof client === "string" ? client : "osu!",
    state?.name,
    map,
    beatmap?.version,
    typeof play?.accuracy === "number" ? play.accuracy.toFixed(2) + "%" : "",
    typeof play?.combo?.current === "number" ? play.combo.current + "×" : "",
    typeof misses === "number" ? "Миссы: " + misses : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function connect(
  report: (text: string, online: boolean) => void,
  receive?: (packet: Packet) => void,
  disconnect?: () => void,
) {
  let delay = 1000;
  function open() {
    const socket = new WebSocket("ws://127.0.0.1:24050/websocket/v2");
    socket.onopen = () => {
      delay = 1000;
      report("Ожидание osu!", true);
    };
    socket.onmessage = ({ data }) => {
      try {
        const packet = JSON.parse(data);
        if (packet?.beatmap || packet?.state) {
          report(describe(packet), true);
          receive?.(packet);
        }
      } catch {
        report("Ошибка формата данных", false);
      }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      disconnect?.();
      report("Нет подключения · повторяем", false);
      setTimeout(open, delay);
      delay = Math.min(10000, delay * 2);
    };
  }
  open();
}

export type Round = {
  since: number;
  md: string;
  mode?: string;
  player?: string;
  client?: string;
};
export function watchRounds(
  start: () => void,
  finish: (round: Round) => void,
  cancel: () => void,
  now = Date.now,
) {
  let round: Round | undefined;
  let transitionSince: number | undefined,
    ended = false;
  return (packet: Packet) => {
    const state = packet.state;
    if (!state) return;
    const playing =
      state.number === 2 || /^(play|playing)$/i.test(state.name || "");
    const result =
      [7, 14, 17, 18].includes(state.number ?? -1) ||
      /^(results?(screen)?|ranking.*)$/i.test(state.name || "");
    const md = packet.beatmap?.checksum?.toLowerCase() || "";
    const valid = /^[a-f0-9]{32}$/.test(md) ? md : "";
    const mode = ["standard", "taiko", "catch", "mania"][
      packet.play?.mode?.number ?? packet.beatmap?.mode?.number ?? -1
    ];
    if (playing) {
      if (!round || ended || (valid && round.md && round.md !== valid)) {
        round = { since: now(), md: valid, client: packet.client };

        ended = false;
        start();
      }
      round.md = valid || round.md;
      round.mode = mode || round.mode;
      if (packet.play?.playerName) round.player = packet.play.playerName;

      transitionSince = undefined;
    } else if (!ended && round) {
      if (!result) {
        const menu =
          [0, 5, 11, 12, 13].includes(state.number ?? -1) ||
          /^(menu|selectPlay|songSelect|lobby|matchSetup|selectMulti)$/i.test(
            state.name || "",
          );
        transitionSince ??= now();
        if (!menu && now() - transitionSince <= 3000) return;
        ended = true;
        cancel();
        return;
      }
      ended = true;
      finish({
        ...round,
        md: round.md || valid,
        player: round.player || packet.resultsScreen?.playerName,
      });
    } else if (result && !round && !ended) {
      ended = true;
      if (valid)
        finish({
          since: now() - 15000,
          md: valid,
          client: packet.client,
          player: packet.resultsScreen?.playerName,
        });
    }
  };
}
