import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { register, unregister } from "@tauri-apps/plugin-global-shortcut";
import { connect } from "./tosu";
const el = (id: string) => document.getElementById(id)!;
const status = el("live");
declare function tr(key: string): string;
let lastReport = "Подключение…";
function report(text: string, online: boolean) {
  lastReport = text;
  text = tr(text).replace(/ · Миссы: (\d+)$/, " · " + tr("Миссы") + ": $1");
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle("blue", online);
}
function syncLanguage() {
  report(lastReport, status.classList.contains("blue"));
  if (isTauri()) void invoke("set_tray_language", {
    english: document.documentElement.lang === "en",
  });
}
window.addEventListener("language-change", syncLanguage);
syncLanguage();
if (isTauri()) {
  const win = getCurrentWindow();
  document.body.classList.add("native");
  el("minimize").hidden = false;
  el("minimize").onclick = () => void win.minimize();
  el("quit").hidden = false;
  el("quit").onclick = () => void win.close();
  document.querySelector("header")!.addEventListener("mousedown", (e) => {
    if (
      !(window as any).gameUI.config().pin &&
      e.button === 0 &&
      !(e.target as Element).closest("button")
    )
      void win.startDragging();
  });
  let bound = "";
  const ui = window as unknown as {
    overlay: {
      globalKey: string;
      key: () => string;
      toggle: () => void;
      notify: (s: string) => void;
      capturing: () => boolean;
    };
  };
  const toggle = () => {
    if (!ui.overlay.capturing()) ui.overlay.toggle();
  };
  async function bind() {
    const label = ui.overlay.key();
    const key = label
      .replaceAll(" ", "")
      .replace("Пробел", "Space")
      .replace("←", "Left")
      .replace("→", "Right");
    if (key === bound) return;
    if (bound) {
      await unregister(bound);
      bound = "";
      ui.overlay.globalKey = "";
    }
    try {
      await register(key, (e) => {
        if (e.state === "Pressed") toggle();
      });
      bound = key;
      ui.overlay.globalKey = label;
    } catch {
      (window as unknown as { gameUI: Controls }).gameUI.reveal();
      ui.overlay.notify(
        "Глобальная клавиша занята. Используйте кнопку с глазом.",
      );
    }
  }
  window.addEventListener("shortcut-change", () => void bind());
  void bind();
}

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { watchRounds, type Round } from "./tosu";
type Controls = {
  preferences: () => void;
  config: () => {
    only?: boolean;
    pin?: boolean;
    position?: number;
    after?: number;
    hidePlay?: boolean;
  };
  hidden: () => boolean;
  reveal: () => void;
  skin: (client: string, name: string) => void;
  finished: (round: Round, action: number) => Promise<void>;
  cancel: () => void;
};
if (isTauri()) {
  const ctl = (window as unknown as { gameUI: Controls }).gameUI;
  let manual = false,
    playing = false,
    hideTimer = 0;
  function policy() {
    const cfg = ctl.config();
    return invoke("window_policy", {
      only: cfg.only !== false,
      pin: !!cfg.pin,
      position: cfg.position || 0,
      settings: manual,
      hidden: ctl.hidden() || (cfg.only === true && !manual && playing && cfg.hidePlay !== false),
    });
  }
  let previousOnly = ctl.config().only !== false;
  window.addEventListener("shortcut-change", () => {
    const only = ctl.config().only !== false;
    if (only !== previousOnly) {
      manual = false;
      previousOnly = only;
    }
    void policy();
  });
  window.addEventListener("overlay-toggle", (e) => {
    clearTimeout(hideTimer);
    if ((e as CustomEvent<boolean>).detail) {
      manual = false;
      hideTimer = window.setTimeout(policy, 220);
    } else {
      void policy();
      if (!ctl.config().only) {
        const win = getCurrentWindow();
        void win.unminimize().then(() => win.setFocus());
      }
    }
  });
  void listen("preferences", async () => {
    manual = true;
    ctl.preferences();
    await policy();
    setTimeout(() => void getCurrentWindow().setFocus(), 220);
  });
  const handle = watchRounds(
    () => {
      playing = true;
      manual = false;
      ctl.cancel();
      void policy();
    },
    (round) => {
      playing = false;
      const action = ctl.config().after ?? 0;
      if (action !== 2) {
        ctl.reveal();
        void ctl.finished(round, action);
      }
      void policy();
    },
    () => {
      playing = false;
      void policy();
    },
  );
  Object.assign(window, {
    replayRequest: (request: unknown) => invoke("replays", { request }),
  });
  window.dispatchEvent(new Event("replays-ready"));
  void invoke<boolean>("open_preferences").then((open) => {
    if (open) {
      manual = true;
      ctl.preferences();
      void policy();
    }
  });
  void policy();
  connect(
    report,
    (packet) => {
      if (packet.settings?.skin?.name)
        ctl.skin(packet.client || "", packet.settings.skin.name);
      handle(packet);
    },
    () => {
      playing = false;
      void policy();
    },
  );
} else connect(report);
