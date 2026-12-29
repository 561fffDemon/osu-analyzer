const $ = (q) => document.querySelector(q),
  main = $("main"),
  app = $("#app"),
  a = "#78b4ff",
  red = "#ff796c";
const paths = {
  eye: "M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12",
  play: "M7 4L20 12L7 20Z",
  pause: "M8 5V19M16 5V19",
  graph: "M4 20V14M10 20V8M16 20V3M22 20V11",
  gear: "M9 3L10 1H14L15 4L18 5L21 5L23 9L21 11V14L22 17L19 20L16 19L14 22H10L8 19L5 20L2 17L3 14V10L1 8L4 4L7 5ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
  monitor: "M2 3H22V17H2ZM12 17V21M7 21H17",
  keys: "M1 5H23V19H1ZM5 9H6M10 9H11M15 9H16M19 9H20M7 14H17",
  folder: "M2 5H9L12 8H22V20H2Z",
  find: "M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L22 22",
  mania: "M3 4V20M9 4V20M15 4V20M21 4V20",
  standard:
    "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
  taiko: "M3 6C3 1 21 1 21 6C21 11 3 11 3 6V17C3 23 21 23 21 17V6",
  catch: "M2 10H22Q20 21 12 21Q4 21 2 10M9 9Q9 3 15 3L13 7",
  repeat: "M5 4V10H11M5 10A8 8 0 1 1 5 16",
};
const icon = (k) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
  paths[k] +
  '"/></svg>';
const modes = ["mania", "standard", "taiko", "catch"],
  pages = ["Разбор", "Реплеи", "Настройки"],
  sections = [
    "Общие",
    "Реплеи",
    "Аналитика",
    "Оверлей",
    "Горячие клавиши",
    "Анимации",
  ];
let data = [];
const detailCache = new Map();
let waveCache = null,
  skinCache = null;
let cfg = {
  language: 1,
  client: 0,
  scale: 100,
  alpha: 96,
  keys: ["F8", "Ctrl + F8", "Shift + F8", "Пробел", "←", "→", "R"],
  source0: "",
  source1: "",
};
try {
  Object.assign(cfg, JSON.parse(localStorage.getItem("osu-ui-v1")));
} catch {}
cfg.only = false;
if (cfg.source0 === "C:&#92;Games&#92;osu!") cfg.source0 = "";
for (const k of ["source0", "source1"])
  cfg[k] = String(cfg[k] || "")
    .replaceAll("&#92;", String.fromCharCode(92))
    .replaceAll("&amp;", "&");
if (
  cfg.source1 === "%APPDATA%\\osu" ||
  cfg.source1 === "%APPDATA%" + String.fromCharCode(92) + "osu"
)
  cfg.source1 = "";
let page = 1,
  sub = 0,
  mode = 0,
  id = 0,
  filter = -1,
  query = "",
  reverse = false,
  hidden = false,
  capture = -1,
  tm,
  playing = false,
  time = 72,
  speed = 0.5,
  idx = 0,
  frame,
  last,
  visibleIds = [];
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function toast(s) {
  clearTimeout(tm);
  $("#toast").hidden = false;
  $("#toast").textContent = tr(s);
  tm = setTimeout(() => ($("#toast").hidden = true), 2500);
}
function applyLanguage() {
  document.documentElement.lang = cfg.language === 1 ? "en" : "ru";
  for (const [selector, label] of Object.entries({
    "#eye": "Скрыть окно",
    "#back": "Показать оверлей",
    "#minimize": "Свернуть",
    "#quit": "Закрыть",
    nav: "Разделы",
  })) $(selector).setAttribute("aria-label", tr(label));
  window.dispatchEvent(new Event("language-change"));
}
function apply() {
  for (const name of ["Window", "Panels", "Lists", "Charts", "Controls"]) {
    document.body.classList.toggle("no" + name, cfg["motion" + name] === false);
  }
  app.style.setProperty("--alpha", cfg.alpha / 100);
  app.style.fontSize = cfg.scale + "%";
  $("#eye").title = tr("Скрыть") + " · " + tr(cfg.keys[0]);
  $("#back").innerHTML = icon("eye") + " " + esc(tr(cfg.keys[0]));
}
function save() {
  apply();
  window.dispatchEvent(new Event("shortcut-change"));
  try {
    localStorage.setItem("osu-ui-v1", JSON.stringify(cfg));
  } catch {
    toast(tr("Настройки действуют до закрытия страницы"));
  }
}
$("#eye").innerHTML = icon("eye");
function setHidden(value) {
  hidden = value;
  app.inert = hidden;
  app.classList.toggle("away", hidden);
  $("#back").hidden = !hidden;
}
$("#eye").onclick = $("#back").onclick = () => {
  setHidden(!hidden);
  window.dispatchEvent(new CustomEvent("overlay-toggle", { detail: hidden }));
  stop();
  if (hidden) $("#back").focus();
  else $("#eye").focus();
};

let busy = false,
  loaded = false,
  lastPaths = [],
  cacheSize = 0,
  skip = 0,
  generation = 0,
  clip = null,
  scanError = "",
  rejected = 0;
const pageSize = 40;
const request = (op, params = {}) => window.replayRequest({ op, ...params });
const sizeText = () =>
  (cacheSize / 1048576).toLocaleString(cfg.language === 1 ? "en-GB" : "ru-RU", { maximumFractionDigits: 2 }) +
  " " + tr("МБ");
const dateText = (v) =>
  new Date(v).toLocaleString(cfg.language === 1 ? "en-GB" : "ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const acc = (d) => d.acc.toFixed(2).replace(".", cfg.language === 1 ? "." : ",") + "%";
const title = (d) => esc(d.title || tr("Карта") + " " + d.md.slice(0, 10));
const subtitle = (d) =>
  esc(
    [d.diff || tr("Нет локальной карты"), d.mods.join(" ")]
      .filter(Boolean)
      .join(" · "),
  );
const modesPresent = () => modes.filter((m) => data.some((d) => d.mode === m));
function countLabel() {
  return busy
    ? tr("Читаю локальные реплеи…")
    : scanError
      ? tr("Ошибка чтения")
      : loaded
        ? tr("Записей:") + " " +
          data.length +
          (rejected ? " · " + tr("пропущено:") + " " + rejected : "")
        : tr("Локальная библиотека");
}
function render(p = page) {
  stop();
  clip = null;
  waveCache = null;
  generation++;
  capture = -1;
  page = p === 0 && !data.length ? 1 : p;
  const d = data[id];
  $("nav").innerHTML = pages.map(tr)
    .map(
      (n, i) =>
        '<button ' +
        (i === 0 && !data.length ? 'disabled title="' + tr("Сначала добавьте реплей") + '" ' : "") +
        (i === page ? 'aria-current="page" ' : "") +
        'class="' +
        (i === page ? "on" : "") +
        '" onclick="render(' +
        i +
        ')">' +
        n +
        "</button>",
    )
    .join("");
  $("#title").innerHTML =
    "<h1>" +
    (!page ? title(d) : tr(pages[page])) +
    "</h1>" +
    (page === 1
      ? "<small>" + countLabel() + "</small>"
      : page
        ? ""
        : "<small>" +
          d.mode +
          " · " +
          acc(d) +
          " · " +
          d.miss +
          " " + tr("мисс.") + "</small>");
  main.innerHTML = "";
  [analysis, library, settings][page]();
}
async function scan(selectId) {
  if (busy) return;
  busy = true;
  scanError = "";
  if (page === 1) $("#title small").textContent = countLabel();
  try {
    let res = await request("scan", {
      source0: cfg.source0,
      source1: cfg.source1,
      stable: cfg.stable !== false,
      lazer: cfg.lazer !== false,
    });
    const selected = selectId || data[id]?.id;
    data = res.records;
    detailCache.clear();
    skinCache = null;
    cacheSize = res.size;
    lastPaths = res.paths;
    rejected = res.bad;
    id = Math.max(
      0,
      data.findIndex((d) => d.id === selected),
    );
    if (selectId) {
      query = "";
      filter = -1;
      reverse = false;
      skip = Math.floor(id / pageSize) * pageSize;
      page = 1;
    }
    if (!data.some((d) => d.mode === modes[filter])) filter = -1;
  } catch (e) {
    scanError = translatedMessage(e);
    toast(scanError);
  } finally {
    busy = false;
    loaded = true;
    if (page !== 0 || !data.length) render();
  }
}
async function importFiles(files) {
  if (!files.length || busy) return;
  let first,
    success = 0,
    fail = 0,
    error = "";
  busy = true;
  for (const file of files) {
    try {
      if (file.size > 33554432) throw Error(tr("Лимит файла 32 МБ"));
      const bytes = await new Promise((ok, no) => {
        const reader = new FileReader();
        reader.onload = () => ok(reader.result.split(",")[1]);
        reader.onerror = no;
        reader.readAsDataURL(file);
      });
      const rid = await request("import", { bytes });
      first ??= rid;
      success++;
    } catch (e) {
      fail++;
      error = translatedMessage(e);
    }
  }
  busy = false;
  if (success) await scan(first);
  toast(
    tr("Прочитано:") + " " +
      success +
      (fail ? " · " + tr("Ошибок:") + " " + fail + " " + error : " · " + tr("Дубли объединены")),
  );
}
function pick() {
  if (busy) return toast(tr("Дождитесь окончания чтения"));
  const f = document.createElement("input");
  f.type = "file";
  f.accept = ".osr";
  f.multiple = true;
  f.onchange = () => importFiles([...f.files]);
  f.click();
}
async function clearCache() {
  if (busy) return;
  try {
    cacheSize = await request("clear");
    detailCache.clear();
    skinCache = null;
    details();
    toast(tr("Кэш очищен. Файлы реплеев сохранены."));
    loaded = false;
  } catch (e) {
    toast(translatedMessage(e));
  }
}
function library() {
  if (!loaded && !busy && window.replayRequest) {
    scan();
    return;
  }
  main.innerHTML =
    '<div class="tools panel enter"><div class="tabs">' +
    [tr("Все"), ...modesPresent()]
      .map((m) => {
        const i = modes.indexOf(m);
        return (
          '<button class="' +
          (filter === i ? "on" : "") +
          '" onclick="filter=' +
          i +
          ';skip=0;library()">' +
          (i < 0 ? "" : icon(m)) +
          m +
          "</button>"
        );
      })
      .join("") +
    '</div><label class="search flex">' +
    icon("find") +
    '<input type="search" value="' +
    esc(query) +
    '" aria-label="' + tr("Поиск реплеев") + '" placeholder="' + tr("Карта, игрок или моды") + '" oninput="query=this.value;skip=0;rows()"></label><div class="flex"><button aria-label="' + tr("Обновить библиотеку") + '" title="' + tr("Обновить библиотеку") + '" onclick="scan()">' +
    icon("repeat") +
    '</button><button onclick="pick()">+ ' + tr("Импорт .osr") + '</button></div></div><div class="grid library enter"><div class="panel list"><table><thead><tr><th>' + tr("Карта") + '</th><th>' + tr("Режим") + '</th><th>' + tr("Точность") + '</th><th>' + tr("Миссы") + '</th><th><button id="sort" onclick="reverse=!reverse;skip=0;rows()"></button></th></tr></thead><tbody></tbody></table><div id="pager" class="between"></div></div><aside class="panel stack stats"></aside></div>';
  rows();
}
const searchText = new WeakMap();
function rows() {
  const term = query.trim().toLowerCase();

  visibleIds = [];
  for (let i = 0; i < data.length; i++) {
    const d = data[i];
    if (filter !== -1 && d.mode !== modes[filter]) continue;
    if (term) {
      if (!searchText.has(d))
        searchText.set(
          d,
          [d.title, d.artist, d.diff, d.player, d.mods.join(" "), d.md]
            .join(" ")
            .toLowerCase(),
        );
      if (!searchText.get(d).includes(term)) continue;
    }
    visibleIds.push(i);
  }
  if (reverse) visibleIds.reverse();
  if (skip >= visibleIds.length) skip = 0;
  const part = visibleIds.slice(skip, skip + pageSize);
  if (part.length && !part.includes(id)) id = part[0];
  $("#sort").textContent = tr("Дата") + " " + (reverse ? "↑" : "↓");
  $("tbody").innerHTML =
    part
      .map((i) => {
        let d = data[i];
        return (
          '<tr data-id="' +
          i +
          '" tabindex="0" onclick="choose(' +
          i +
          ')" ondblclick="render(0)" onkeydown="if(event.key===\'Enter\'){choose(' +
          i +
          ');render(0)}"><td title="' +
          title(d) +
          " · " +
          subtitle(d) +
          '"><b>' +
          title(d) +
          "</b><small>" +
          subtitle(d) +
          "</small></td><td>" +
          d.mode +
          "</td><td>" +
          acc(d) +
          '</td><td class="' +
          (d.miss ? "red" : "") +
          '">' +
          d.miss +
          "</td><td>" +
          dateText(d.date) +
          "</td></tr>"
        );
      })
      .join("");
  $(".list .empty")?.remove();
  if (!part.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.innerHTML = busy || (!loaded && !scanError)
      ? "<h2>" + tr("Ищем локальные реплеи…") + "</h2>"
      : scanError
        ? '<h2>' + tr("Не удалось прочитать библиотеку") + '</h2><p class="dim">' + esc(scanError) + '</p><button onclick="scan()">' + tr("Повторить") + '</button>'
        : data.length
          ? '<h2>' + tr("Ничего не найдено") + '</h2><p class="dim">' + tr("Измените запрос или выберите другой режим.") + '</p><button onclick="query=String();filter=-1;skip=0;library()">' + tr("Сбросить фильтры") + '</button>'
          : '<h2>' + tr("Добавьте первый реплей") + '</h2><p class="dim">' + tr("Выберите файл .osr для разбора или укажите папку osu! stable или lazer, чтобы найти все записи.") + '</p><button class="primary" onclick="pick()">' + tr("Выбрать .osr") + '</button><button onclick="sub=0;render(2)">' + tr("Указать папку osu!") + '</button>';
    $(".list").append(empty);
  }
  $("#pager").innerHTML = part.length
    ? "<button " +
      (skip ? "" : "disabled") +
      ' onclick="skip-=pageSize;rows()">←</button><small>' +
      (skip + 1) +
      "–" +
      (skip + part.length) +
      " " + tr("из") + " " +
      visibleIds.length +
      "</small><button " +
      (skip + part.length >= visibleIds.length ? "disabled" : "") +
      ' onclick="skip+=pageSize;rows()">→</button>'
    : "";
  $(".list").scrollTop = 0;
  choose(id);
}
function histogram(d) {
  const max = Math.max(1, ...Object.values(d.hits));
  return Object.entries(d.hits)
    .map(
      ([label, v]) =>
        '<div class="hit"><span>' +
        esc(tr(label)) +
        "</span>" +
        bar((100 * v) / max, /Мисс|−/.test(label) ? red : a) +
        "<span>" +
        v +
        "</span></div>",
    )
    .join("");
}
function choose(i) {
  id = i;
  document
    .querySelectorAll("tr[data-id]")
    .forEach((t) => t.classList.toggle("sel", +t.dataset.id === i));
  let d = data[id];
  $("aside").innerHTML = visibleIds.length
    ? '<div class="stack enter grow"><div><h2>' +
      title(d) +
      '</h2><p class="dim">' +
      d.mode +
      " · " +
      subtitle(d) +
      '</p><p class="dim">' +
      esc(d.player) +
      " · " +
      d.source +
      " · " +
      dateText(d.date) +
      '</p></div><div class="line flex"><div class="grow"><b class="big">' +
      acc(d) +
      '</b><p class="dim">' + tr("Точность") + '</p></div><div class="grow"><b class="big ' +
      (d.miss ? "red" : "") +
      '">' +
      d.miss +
      '</b><p class="dim">' + tr("Миссы") + '</p></div></div><div class="between">' + tr("Макс. комбо") + ' <b>' +
      d.combo +
      '×</b></div><div class="between">' + tr("Счёт") + ' <b>' +
      d.score.toLocaleString(cfg.language === 1 ? "en-GB" : "ru-RU") +
      '</b></div><h3 class="line">' + tr("Распределение попаданий") + '</h3>' +
      histogram(d) +
      '<button class="primary" onclick="render(0)">' +
      icon("graph") +
      " " + tr("Открыть разбор") + "</button></div>"
    : "<small>" + tr("Выберите запись") + "</small>";
}

function bar(v, c = a) {
  return (
    '<div class="bar"><i style="width:' +
    v +
    "%;background:" +
    c +
    '"></i></div>'
  );
}

const row = (s, v) => '<div class="row"><div>' + s + "</div>" + v + "</div>",
  section = (s, v) => '<div class="section"><h2>' + s + "</h2>" + v + "</div>";
function change(k, v) {
  cfg[k] = v;
  save();
  if (k === "language") {
    applyLanguage();
    render(page);
  }
  if (k === "client") details();
  if (["stable", "lazer"].includes(k)) scan();
}
const toggle = (k, def = true) =>
  '<button role="switch" aria-checked="' +
  (cfg[k] ?? def) +
  '" class="switch ' +
  ((cfg[k] ?? def) ? "on" : "") +
  '" onclick="change(\'' +
  k +
  "',this.classList.toggle('on'));this.setAttribute('aria-checked',cfg." +
  k +
  ')"></button>';
const select = (k, opts) =>
  "<select onchange=\"change('" +
  k +
  "',this.selectedIndex)\">" +
  opts
    .map(
      (o, i) =>
        "<option " + (cfg[k] === i ? "selected" : "") + ">" + o + "</option>",
    )
    .join("") +
  "</select>";
const range = (k, min, max) =>
  '<div class="range flex"><input type="range" min="' +
  min +
  '" max="' +
  max +
  '" step="5" value="' +
  cfg[k] +
  "\" oninput=\"this.nextElementSibling.value=this.value+'%';change('" +
  k +
  "',+this.value)\"><output>" +
  cfg[k] +
  "%</output></div>";
function step(k, v, u, delta) {
  let n = cfg[k] ?? v;
  return (
    '<div class="flex">' +
    n +
    " " +
    u +
    "<button onclick=\"change('" +
    k +
    "'," +
    Math.max(delta, n - delta) +
    ');details()">−</button><button onclick="change(\'' +
    k +
    "'," +
    Math.min(v * 5, n + delta) +
    ');details()">+</button></div>'
  );
}
const seg = (list, current, action) =>
  '<div class="seg">' +
  list
    .map(
      (v, i) =>
        '<button class="' +
        (i === current ? "on" : "") +
        '" onclick="' +
        action(i) +
        '">' +
        v +
        "</button>",
    )
    .join("") +
  "</div>";
function settings() {
  main.innerHTML =
    '<div class="grid enter"><div class="panel side">' +
    sections.map(tr)
      .map(
        (s, i) =>
          '<button onclick="sub=' +
          i +
          ';details()">' +
          icon(["gear", "play", "graph", "monitor", "keys", "play"][i]) +
          s +
          "</button>",
      )
      .join("") +
    '</div><div class="panel" id="details"></div></div>';
  details();
}
function details() {
  if (page !== 2 || !$("#details")) return;
  capture = -1;
  document
    .querySelectorAll(".side button")
    .forEach((b, i) => b.classList.toggle("sel", sub === i));
  let html = "",
    key = (i) =>
      '<button class="key" onclick="capture=' +
      i +
      ";this.textContent='" + tr("Нажмите клавишу…") + "'\">" +
      esc(tr(cfg.keys[i])) +
      "</button>";
  if (sub === 0)
    html =
      row("Язык / Language", seg(["RU", "ENG"], cfg.language, (i) => "change('language'," + i + ")")) +
      section(
        tr("Клиенты osu!"),
        row(
          tr("Источник данных"),
          seg(
            [tr("Авто"), "stable", "lazer"],
            cfg.client,
            (i) => "change('client'," + i + ")",
          ),
        ) +
          ["stable", "lazer"]
            .map((n, i) =>
              row(
                "osu!" +
                  n +
                  "<small>" +
                  esc(cfg["source" + i] || lastPaths[i] || tr("Авто")) +
                  "</small>",
                '<div class="flex"><button title="' + tr("Указать путь") + '" onclick="setPath(' +
                  i +
                  ')">' +
                  icon("folder") +
                  "</button></div>",
              ),
            )
            .join(""),
      ) +
      section(
        tr("Поведение оверлея"),
        row(
          tr("После прохождения карты"),
          select("after", [
            tr("Показать статистику"),
            tr("Открыть разбор"),
            tr("Не показывать"),
          ]),
        ) +
          row(tr("Скрывать оверлей во время игры"), toggle("hidePlay")) +
          row(tr("Только поверх osu! до перезапуска"), toggle("only")) +
          row(tr("Показать или скрыть оверлей"), key(0)),
      );
  if (sub === 1)
    html =
      section(
        tr("Импорт реплеев"),
        row(tr("Автоимпорт из osu!stable"), toggle("stable")) +
          row(tr("Автоимпорт из osu!lazer"), toggle("lazer")) +
          row(
            tr("Добавить вручную"),
            '<button onclick="pick()">' + tr("Выбрать .osr") + '</button>',
          ) +
          row(
            tr("Локальная библиотека"),
            '<button onclick="scan()">' + tr("Обновить") + '</button>',
          ),
      ) +
      section(
        tr("Хранение"),
        row(
          tr("Кэш библиотеки и разбора"),
          '<div class="flex">' +
            sizeText() +
            '<button onclick="clearCache()">' + tr("Очистить") + '</button></div>',
        ),
      );
  if (sub === 2) {
    let k = "m" + mode,
      labels = [
        [tr("Анализ по колонкам"), tr("Распознавать паттерны")],
        [tr("Траектория курсора"), tr("Анализировать слайдеры")],
        [tr("Различать дон и кацу"), tr("Показывать смену рук")],
        [tr("Траектория ловца"), tr("Показывать пропущенные капли")],
      ][mode];
    html =
      section(
        tr("Режим игры"),
        "<br>" + seg(modes, mode, (i) => "mode=" + i + ";details()"),
      ) +
      section(
        tr("Анализ") + " " + modes[mode],
        row(labels[0], toggle(k + "pos")) +
          row(tr("Распознавать паттерны"), toggle(k + "patterns")) +
          row(
            tr("Считать серией"),
            select(k + "group", [
              tr("От 3 миссов"),
              tr("От 2 миссов"),
              tr("От 4 миссов"),
              tr("От 5 миссов"),
            ]),
          ) +
          row(tr("Интервал между миссами"), step(k + "gap", 500, tr("мс"), 50)),
      );
  }
  if (sub === 3)
    html =
      section(
        tr("Внешний вид"),
        row(tr("Масштаб интерфейса"), range("scale", 80, 125)) +
          row(tr("Непрозрачность фона"), range("alpha", 40, 100)) +
          row(
            tr("Положение окна"),
            select("position", [tr("По центру"), tr("Слева"), tr("Справа")]),
          ) +
          row(tr("Закрепить окно"), toggle("pin", false)),
      ) +
      section(
        tr("Отображение реплея"),
        skinSettings() +
          row(tr("Прокрутка mania"), scrollSetting()) +
          row(tr("Подсвечивать миссы"), toggle("miss")) +
          row(tr("Показывать нажатия"), toggle("press")),
      );
  if (sub === 4)
    html =
      section(
        tr("Управление оверлеем"),
        [
          tr("Показать или скрыть оверлей"),
          tr("Открыть последний разбор"),
          tr("Открыть список реплеев"),
        ]
          .map((v, i) => row(v, key(i)))
          .join(""),
      ) +
      section(
        tr("Мини-реплей"),
        [
          tr("Пауза и продолжение"),
          tr("Предыдущая ошибка"),
          tr("Следующая ошибка"),
          tr("Начать с выбранной точки"),
        ]
          .map((v, i) => row(v, key(i + 3)))
          .join(""),
      );
  if (sub === 5)
    html = section(
      tr("Анимации"),
      [
        ["Window", tr("Открытие и скрытие")],
        ["Panels", tr("Переходы между вкладками")],
        ["Lists", tr("Выделение и прокрутка списков")],
        ["Charts", tr("Диаграммы и показатели")],
        ["Controls", tr("Кнопки и переключатели")],
        ["Replay", tr("Подсветка нажатий и круги приближения")],
      ]
        .map(([k, label]) => row(label, toggle("motion" + k)))
        .join(""),
    );
  $("#details").innerHTML =
    '<div class="enter">' +
    html +
    '<p class="dim">' +
    [
      tr("Укажите корневые папки клиентов. Оставьте поле пустым для автоматического поиска."),
      tr("Дубли объединяются. Очистка кэша не удаляет реплеи."),
      tr("Параметры сохраняются отдельно для каждого режима."),
      tr("Изменения сохраняются на этом устройстве."),
      tr("Нажмите сочетание для замены. Esc — отмена. Горячие клавиши работают в активной вкладке."),
      tr("Системное ограничение анимации имеет приоритет. Движение нот и время реплея не меняются."),
    ][sub] +
    "</p></div>";
  document
    .querySelectorAll(".row")
    .forEach((r) =>
      r
        .querySelectorAll("button,select,input")
        .forEach((b) =>
          b.setAttribute(
            "aria-label",
            r.firstChild.textContent + " " + (b.title || b.textContent),
          ),
        ),
    );
}
function setPath(i) {
  const p = prompt(
    tr("Папка клиента (пусто — авто)"),
    cfg["source" + i] || lastPaths[i] || "",
  );
  if (p !== null) {
    cfg["source" + i] = p.trim();
    save();
    scan();
  }
}
const fmt = (t) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");

let marks = [],
  anchor = 0;
function stamp(t) {
  return fmt(t / 1000) + "." + String(Math.floor(t % 1000)).padStart(3, "0");
}

let roundToken = 0,
  liveSkin = "",
  liveClient = "",
  art = {},
  skinName = "",
  missed = new Set(),
  pendingRound = "",
  errorView = "priority";
const scrollTime = () => Math.round(11475 / (Number(cfg.scroll) || 25));
function scrollSetting() {
  const v = Number(cfg.scroll) || 25;
  return (
    '<div class="range flex"><input type="range" min="1" max="40" step="1" value="' +
    v +
    '" aria-label="' + tr("Скорость прокрутки") + '" oninput="cfg.scroll=+this.value;this.nextElementSibling.textContent=cfg.scroll+\' · \'+scrollTime()+\' ' + tr("мс") + '\';draw()" onchange="save()"><output style="min-width:7em">' +
    v +
    " · " +
    scrollTime() +
    " " + tr("мс") + "</output></div>"
  );
}
function reveal() {
  if (hidden) $("#back").click();
}
function roundNotice(s) {
  pendingRound = s;
  let n = $("#roundNotice");
  if (!n) {
    n = document.createElement("span");
    n.id = "roundNotice";
    $(".connection").append(n);
  }
  n.textContent = s;
}
window.gameUI = {
  config: () => cfg,
  hidden: () => hidden,
  reveal,
  preferences() {
    reveal();
    sub = 0;
    render(2);
  },
  skin(client, name) {
    liveClient = client;
    liveSkin = name;
  },
  cancel() {
    roundToken++;
    roundNotice("");
    stop();
  },
  async finished(round, action) {
    const token = ++roundToken;
    stop();
    const exclude = data
      .filter((d) => d.date >= round.since - 3000 && d.md === round.md)
      .map((d) => d.id);
    roundNotice(tr("Ищу запись завершённой карты…"));
    let failure = "";
    for (const wait of [0, 450, 1000, 1800, 3000, 5000, 7500]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      if (token !== roundToken) return;
      try {
        const found = await request("recent", {
          ...round,
          source0: cfg.source0,
          source1: cfg.source1,
          exclude,
        });
        if (token !== roundToken) return;
        if (!found) continue;
        data = [found, ...data.filter((d) => d.id !== found.id)];
        query = "";
        filter = -1;
        skip = id = 0;
        reverse = false;
        roundNotice("");
        render(action === 1 ? 0 : 1);
        if (!found.title && !busy)
          await scan(found.id).then(() => {
            if (token === roundToken && action === 1) render(0);
          });
        return;
      } catch (e) {
        failure = translatedMessage(e);
      }
    }
    if (token === roundToken)
      roundNotice(
        failure || tr("Новый реплей не найден. Проверьте сохранение в osu!."),
      );
  },
};

let reportTab = 0,
  focusSection = null,
  skinScope = "all";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motion = (k) => cfg[k] !== false && !reducedMotion.matches;
function beforeError(t) {
  return Math.max(0, t - 3000);
}
function focusProblem(i) {
  const row = (reportTab === 1 ? clip.report.sections : clip.report.patterns)[
    i
  ];
  focusSection = reportTab === 1 ? row : null;
  document
    .querySelectorAll(".problem")
    .forEach((el, j) => el.classList.toggle("chosen", j === i));
  const same = marks.indexOf(row.at);
  seek(beforeError(row.at), same);
  if (same >= 0)
    $(".event.sel")?.scrollIntoView({
      block: "nearest",
      behavior: motion("motionLists") ? "smooth" : "instant",
    });
}
function setReport(tab) {
  reportTab = tab;
  focusSection = null;
  const d = data[id],
    report = clip.report;
  const panel = $("#report");
  if (!panel) return;
  const tabs = [tr("Результат"), tr("Участки"), tr("Паттерны")];
  panel.innerHTML =
    '<div class="report-tabs">' +
    tabs
      .map(
        (name, i) =>
          '<button aria-pressed="' +
          (tab === i) +
          '" onclick="setReport(' +
          i +
          ')">' +
          name +
          "</button>",
      )
      .join("") +
    '</div><div class="report-body stack enter"></div><button class="return" onclick="render(1)">' + tr("К реплеям") + '</button>';
  const body = panel.querySelector(".report-body");
  const events = clip.judgements;
  if (tab === 0) {
    const times = events
      .filter((e) => e[4] === "Мисс")
      .map((e) => e[0])
      .sort((a, b) => a - b);
    const key = "m" + modes.indexOf(d.mode);
    const threshold = [3, 2, 4, 5][cfg[key + "group"] || 0],
      gap = cfg[key + "gap"] || 500;
    let run = 0,
      peak = 0,
      at = 0;
    times.forEach((t, i) => {
      run = i && t - times[i - 1] <= gap ? run + 1 : 1;
      if (run > peak) {
        peak = run;
        at = times[i + 1 - run];
      }
    });
    body.innerHTML =
      '<div class="between"><b>' + tr("Точность") + ' · ' +
      acc(d) +
      '</b><b class="red">' + tr("Миссы") + ' · ' +
      d.miss +
      "</b></div>" +
      histogram(d) +
      '<div class="line between">' + tr("Макс. комбо") + ' <b>' +
      d.combo +
      '×</b></div><div class="between">' + tr("Кадры") + ' <b>' +
      clip.samples +
      "</b></div>" +
      (clip.offset == null
        ? ""
        : '<div class="between">' + tr("Среднее смещение") + ' <b>' +
          clip.offset +
          " " + tr("мс") + "</b></div>") +
      (peak >= threshold
        ? '<button onclick="seek(beforeError(' +
          at +
          "),marks.indexOf(" +
          at +
          '))">' + tr("Серия из") + ' ' +
          peak +
          " " + tr("миссов") + " · " +
          fmt(at / 1000) +
          "</button>"
        : "") +
      "<small>" + tr("На шкале отмечено") + " " +
      times.length +
      " " + tr("из") + " " +
      d.miss +
      " " + tr("миссов. Время попаданий оценено по реплею.") + "</small>";
  } else {
    const areas = tab === 1;
    const rows = areas ? report.sections : report.patterns;
    const enabled = cfg["m" + modes.indexOf(d.mode) + "patterns"] !== false;
    if (!areas && !enabled) {
      body.innerHTML =
        "<small>" + tr("Распознавание паттернов выключено в настройках аналитики.") + "</small>";
      draw();
      return;
    }
    const label = (r) =>
      areas ? fmt(r.start / 1000) + " – " + fmt(r.end / 1000) : esc(tr(r.label));
    const headline = areas ? tr("Сложные участки") : tr("Ошибки по паттернам");
    const explanation = report.inferred
      ? tr("Оценка по исходной карте. Раскладка конвертации неизвестна.")
      : tr("Оценка по карте и нажатиям. Один объект учитывается один раз.");
    body.innerHTML =
      "<h3>" +
      headline +
      "</h3>" +
      (!report.objects
        ? "<small>" + tr("Для анализа нужна локальная карта с совпадающим MD5.") + "</small>"
        : (!report.mapped
            ? "<small>" + tr("Не удалось привязать ошибки к объектам карты.") + "</small>"
            : "<small>" + tr("Выберите строку, чтобы перейти за 3 с до ошибки. Выше в списке — более частые и тяжёлые ошибки.") + "</small>") +
          rows
            .map((r, i) => {
              const percent = Math.round((1000 * r.problems) / r.total) / 10;
              const parts = Object.entries(r.counts)
                .filter(([g]) => g !== "Мисс")
                .map(([g, n]) => esc(g) + " × " + n)
                .join(" · ");
              return (
                '<button class="problem" style="--order:' +
                i +
                '" onclick="focusProblem(' +
                i +
                ')"><span class="between"><b>' +
                label(r) +
                '</b><b class="' +
                (r.miss ? "red" : "blue") +
                '">' +
                percent.toLocaleString(cfg.language === 1 ? "en-GB" : "ru-RU") +
                "%</b></span>" +
                bar(percent, r.miss ? red : a) +
                '<span class="between"><small>' + tr("Ошибки") + ' ' +
                r.problems +
                " " + tr("из") + " " +
                r.total +
                "</small><small>" + tr("Миссы") + " " +
                r.miss +
                "</small></span>" +
                (parts ? "<small>" + parts + "</small>" : "") +
                "</button>"
              );
            })
            .join("") +
          "<small>" +
          explanation +
          "</small>");
  }
  draw();
}
function skinKey(scope) {
  return scope === "all" ? "skin" : "skin_" + scope;
}
function skinSettings() {
  const common = skinScope === "all";
  const key = skinKey(skinScope);
  const names = [tr("Из игры"), tr("Полоски"), tr("Кольца"), tr("Загруженный")];
  const opts = common ? names : [tr("Как в общих настройках"), ...names];
  const file = cfg[common ? "customSkin" : "customSkin_" + skinScope];
  return (
    row(
      tr("Применять к"),
      '<select onchange="skinScope=this.value;details()">' +
        ["all", ...modes]
          .map(
            (v) =>
              '<option value="' +
              v +
              '" ' +
              (v === skinScope ? "selected" : "") +
              ">" +
              (v === "all" ? tr("Все режимы") : v) +
              "</option>",
          )
          .join("") +
        "</select>",
    ) +
    row(
      tr("Скин"),
      common || skinScope === "mania"
        ? select(key, opts)
        : "<select onchange=\"change('" +
            key +
            "',+this.value)\">" +
            [
              [0, tr("Как в общих настройках")],
              [1, tr("Из игры")],
              [2, tr("Встроенный")],
              [4, tr("Загруженный")],
            ]
              .map(
                ([value, label]) =>
                  '<option value="' +
                  value +
                  '" ' +
                  ((cfg[key] || 0) === value ? "selected" : "") +
                  ">" +
                  label +
                  "</option>",
              )
              .join("") +
            "</select>",
    ) +
    row(
      tr("Файл скина") + " <small>" + esc(file || tr("Архив .osk или .zip")) + "</small>",
      '<button onclick="uploadSkin()">' + tr("Загрузить .osk") + '</button>',
    )
  );
}
function skinChoice(mode) {
  const choice = cfg[skinKey(mode)] || 0;
  return {
    style: choice ? choice - 1 : cfg.skin || 0,
    scope: choice ? mode : "all",
  };
}

let pendingSkin = null;
function uploadSkin() {
  if (pendingSkin) return toast(tr("Скин загружается…"));
  const scope = skinScope;
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".osk,.zip";
  picker.onchange = async () => {
    const f = picker.files[0];
    if (!f || pendingSkin) return;
    pendingSkin = Promise.resolve().then(async () => {
      try {
        if (f.size > 67108864) throw Error(tr("Максимальный размер — 64 МБ"));
        const bytes = await new Promise((ok, no) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result.split(",")[1]);
          reader.onerror = no;
          reader.readAsDataURL(f);
        });
        await request("uploadSkin", { bytes, scope });
        skinCache = null;
        cfg[scope === "all" ? "customSkin" : "customSkin_" + scope] = f.name;
        change(skinKey(scope), scope === "all" ? 3 : 4);
        if (page === 2 && sub === 3) details();
        toast(tr("Скин загружен"));
      } catch (e) {
        toast(translatedMessage(e));
      } finally {
        pendingSkin = null;
      }
    });
    return pendingSkin;
  };
  picker.click();
}
async function skinFor(d, cols) {
  if (pendingSkin) await pendingSkin;
  const { style, scope } = skinChoice(d.mode);
  if (style === 1 || style === 2)
    return {
      name:
        d.mode === "mania"
          ? style === 1
            ? tr("Полоски")
            : tr("Кольца")
          : tr("Встроенный"),
      assets: {},
    };
  const client = liveClient
    ? /lazer/i.test(liveClient)
      ? "lazer"
      : "stable"
    : d.version >= 30000000
      ? "lazer"
      : "stable";
  try {
    const options = {
      source0: cfg.source0,
      source1: cfg.source1,
      mode: d.mode,
      cols,
      client,
      name: liveSkin,
      custom: style === 3,
      scope,
    };
    const key = JSON.stringify(options);
    if (skinCache?.key === key) return skinCache.value;
    const entry = (skinCache = { key: null });
    const result = await request("skin", options);
    const images = {},
      assets = {};
    await Promise.all(
      Object.entries(result.images).map(async ([path, bytes]) => {
        const img = new Image();
        img.src = "data:image/png;base64," + bytes;
        try {
          await img.decode();
        } catch {
          return;
        }
        const tint = document.createElement("canvas");
        tint.width = img.width;
        tint.height = img.height;
        const c = tint.getContext("2d");
        c.drawImage(img, 0, 0);
        c.globalCompositeOperation = "source-in";
        c.fillStyle = "#ff3939";
        c.fillRect(0, 0, img.width, img.height);
        let bounds = null;
        if (
          Object.entries(result.sprites).some(
            ([slot, src]) => src === path && /^(up|down)/.test(slot),
          )
        ) {
          const pixels = c.getImageData(0, 0, img.width, img.height).data;
          let top = img.height,
            bottom = -1;
          for (let i = 3; i < pixels.length; i += 4)
            if (pixels[i] > 40) {
              const y = Math.floor(i / (4 * img.width));
              top = Math.min(top, y);
              bottom = y;
            }
          if (bottom >= top) bounds = (top + bottom + 1) / 2;
        }
        if (d.mode !== "mania") {
          const pixels = c.getImageData(0, 0, img.width, img.height).data;
          let visible = false;
          for (let i = 3; i < pixels.length; i += 4)
            if (pixels[i] > 24) {
              visible = true;
              break;
            }
          if (!visible) return;
        }
        images[path] = { img, tint, bounds };
      }),
    );
    for (const [k, path] of Object.entries(result.sprites))
      assets[k] = images[path];
    if (d.mode === "standard" && !assets.hitcircle && !assets.hitcircleoverlay)
      return { name: tr("Встроенный standard"), assets };
    entry.value = { name: result.name, assets };
    entry.key = key;
    return entry.value;
  } catch (e) {
    toast(translatedMessage(e));
    return { name: tr("Кольца"), assets: {} };
  }
}
function sprite(c, key, x, y, w, h, miss = false) {
  const pair = art[key];
  if (!pair) return false;
  if (!/^[0-9]/.test(String(key)) && !/^(up|down)/.test(key)) {
    const ratio = Math.min(w / pair.img.width, h / pair.img.height);
    x += (w - pair.img.width * ratio) / 2;
    y += (h - pair.img.height * ratio) / 2;
    w = pair.img.width * ratio;
    h = pair.img.height * ratio;
  }
  c.drawImage(miss ? pair.tint : pair.img, x, y, w, h);
  return true;
}
function errorList() {
  let rows = clip.judgements.slice();
  if (errorView === "time") rows.sort((x, y) => x[0] - y[0]);
  else if (errorView !== "priority")
    rows = rows.filter((e) => e[4] === errorView);
  marks = rows.map((e) => e[0]);
  if (!marks.length)
    marks = [
      Math.max(0, clip.notes[0]?.[0] ?? clip.track.find((v) => v[1])?.[0] ?? 0),
    ];
  $(".moments").innerHTML =
    rows
      .map(
        ([t, label, v, col, grade], j) =>
          '<button class="event" onclick="jump(' +
          j +
          ')"><div><b>' +
          stamp(t) +
          '</b> <span class="grade ' +
          (grade === "Мисс" ? "critical" : "") +
          '">' +
          (grade === "Мисс" ? tr("Критично · мисс") : esc(grade)) +
          "</span><small>" +
          esc(tr(label)) +
          (col ? " · " + tr("колонка") + " " + col : "") +
          (v == null
            ? ""
            : " · " +
              (v > 0 ? "+" : "") +
              v +
              (label === "Ловец в стороне" ? " px" : " " + tr("мс"))) +
          "</small></div></button>",
      )
      .join("") || "<small>" + tr("Нет оценок для этой категории") + "</small>";
  jump(0);
}

async function analysis() {
  const d = data[id],
    token = generation;
  main.innerHTML = '<div class="panel">' + tr("Читаю кадры реплея и карту…") + '</div>';
  try {
    let result = detailCache.get(d);
    if (!result) {
      result = await request("detail", { id: d.id });
      if (token !== generation) return;
      if (detailCache.size >= 2) detailCache.delete(detailCache.keys().next().value);
      detailCache.set(d, result);
      request("size")
        .then((n) => (cacheSize = n))
        .catch(() => {});
    }
    const style = await skinFor(d, result.cols);
    if (token !== generation) return;
    clip = result;
    art = style.assets;
    skinName = style.name;
    missed = new Set(
      clip.judgements
        .filter((e) => e[4] === "Мисс")
        .map((e) => e[0] + ":" + (e[3] || 0)),
    );
    errorView = "priority";
    const options = [
      ["priority", tr("Критичные первыми")],
      ["time", tr("По времени")],
      ["Мисс", tr("Только миссы")],
      ...(d.mode === "mania"
        ? ["200", "100", "50"]
        : d.mode === "standard"
          ? ["100", "50"]
          : d.mode === "taiko"
            ? ["150"]
            : []
      ).map((v) => [v, tr("Только") + " " + v]),
    ];

    main.innerHTML =
      '<div class="panel wave"><canvas id="wave" aria-label="' + tr("Шкала записи") + '"></canvas></div><div class="grid analysis enter"><div class="panel stack events"><h3>' + tr("Ошибки") + ' · ' +
      clip.judgements.length +
      '</h3><select aria-label="' + tr("Сортировка ошибок") + '" onchange="errorView=this.value;errorList()">' +
      options
        .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
        .join("") +
      '</select><div class="moments"></div><div class="player stack line"><div class="between"><b id="clock"></b><small>' +
      fmt(clip.duration / 1000) +
      '</small></div><input id="scrub" type="range" min="0" max="' +
      clip.duration +
      '" step="1" aria-label="' + tr("Время") + '" oninput="seek(+this.value)"><div class="flex"><button aria-label="' + tr("Пауза или воспроизведение") + '" id="play" onclick="play()"></button><button onclick="speed=speed===.5?1:speed===1?1.5:.5;this.textContent=speed+\'×\'">' +
      speed +
      '×</button><button title="' + tr("С выбранной точки") + '" onclick="repeatClip()">' +
      icon("repeat") +
      '</button></div></div></div><div class="panel stack"><div class="between"><h3>' + tr("Действия игрока") + '</h3><small>' +
      d.mode +
      (clip.cols ? " · " + clip.cols + "K" : "") +
      '</small></div><div class="stage"><canvas id="field"></canvas></div><div class="note">' +
      "<b>" +
      esc(tr(skinName).replace(/ · экспорт$/, cfg.language === 1 ? " · export" : " · экспорт")) +
      "</b> · " +
      esc(translatedMessage(clip.reason)) +
      (d.mode === "mania" ? scrollSetting() : "") +
      '</div></div><div id="report" class="panel stack stats"></div></div>';
    $("#wave").onclick = (e) =>
      seek(
        Math.max(
          0,
          Math.min(1, (e.offsetX - 20) / (e.target.clientWidth - 40)),
        ) * clip.duration,
      );
    errorList();
    setReport(0);
  } catch (e) {
    if (token === generation)
      main.innerHTML =
        '<div class="panel stack">' + tr("Не удалось прочитать запись.") + ' ' +
        esc(translatedMessage(e)) +
        '<button onclick="render(1)">' + tr("К реплеям") + '</button></div>';
  }
}
function stop() {
  cancelAnimationFrame(frame);
  playing = false;
  if ($("#play")) $("#play").innerHTML = icon("play");
}
function jump(j) {
  if (!clip || !marks.length) return;
  idx = (j + marks.length) % marks.length;
  focusSection = null;
  seek(beforeError(marks[idx]), idx);
  $(".event.sel")?.scrollIntoView({
    block: "nearest",
    behavior: motion("motionLists") ? "smooth" : "instant",
  });
}
function seek(t, selected = marks.indexOf(t)) {
  if (!clip) return;
  const resume = playing;
  stop();
  anchor = time = Math.min(clip.duration, Math.max(0, t));
  if (selected >= 0) idx = selected;
  $(".event.sel")?.classList.remove("sel");
  $(".moments")?.children[selected]?.classList.add("sel");
  draw();
  if (resume && time < clip.duration) play();
}
function repeatClip() {
  if (!clip) return;
  stop();
  time = anchor;
  play();
}
function play() {
  if (!clip || !$("#play")) return;
  if (playing) return stop();
  if (time >= clip.duration) time = anchor < clip.duration ? anchor : 0;
  playing = true;
  $("#play").innerHTML = icon("pause");
  last = performance.now();
  frame = requestAnimationFrame(tick);
}
function tick(now) {
  if (!playing || !clip) return;
  time = Math.min(time + Math.max(0, now - last) * speed, clip.duration);
  last = now;
  draw();
  if (time >= clip.duration) stop();
  else frame = requestAnimationFrame(tick);
}
function upper(list, t) {
  let l = 0,
    r = list.length;
  while (l < r) {
    let j = (l + r) >> 1;
    if (list[j][0] <= t) l = j + 1;
    else r = j;
  }
  return l;
}
function surface(q) {
  const el = $(q),
    w = el.clientWidth,
    h = el.clientHeight,
    r = devicePixelRatio || 1;
  if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) {
    el.width = Math.round(w * r);
    el.height = Math.round(h * r);
  }
  const c = el.getContext("2d");
  c.setTransform(r, 0, 0, r, 0, 0);
  c.clearRect(0, 0, w, h);
  c.font = "13px Segoe UI";
  c.textAlign = "center";
  return [c, w, h];
}
const noteEnds = new WeakMap();
function firstVisible(notes, min) {
  let ends = noteEnds.get(notes);
  if (!ends) {
    ends = new Float64Array(notes.length);
    let max = -Infinity;
    for (let i = 0; i < notes.length; i++) {
      max = Math.max(max, notes[i][5] ?? notes[i][0]);
      ends[i] = max;
    }
    noteEnds.set(notes, ends);
  }
  let lo = 0,
    hi = ends.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ends[mid] < min) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function draw() {
  if (page !== 0 || !clip || !$("#field")) return;
  $("#clock").textContent = stamp(time);
  $("#scrub").value = time;
  let [c, w, h] = surface("#wave");
  const pos = (t) => 20 + (t / clip.duration) * (w - 40);
  const target = c,
    r = devicePixelRatio || 1;
  if (
    !waveCache ||
    waveCache.clip !== clip ||
    waveCache.w !== w ||
    waveCache.h !== h ||
    waveCache.r !== r ||
    waveCache.section !== focusSection ||
    waveCache.miss !== cfg.miss
  ) {
    const layer = document.createElement("canvas");
    layer.width = target.canvas.width;
    layer.height = target.canvas.height;
    c = layer.getContext("2d");
    c.setTransform(r, 0, 0, r, 0, 0);
    c.font = target.font;
    c.textAlign = "center";
    if (focusSection) {
      c.fillStyle = "rgba(86,206,250,.16)";
      c.fillRect(
        pos(focusSection.start),
        h * 0.18,
        pos(focusSection.end) - pos(focusSection.start),
        h * 0.59,
      );
    }
    c.fillStyle = "#414654";
    c.fillRect(20, h * 0.5, w - 40, 2);
    c.fillStyle = "#707788";
    for (const [t, mask] of clip.track)
      if (mask && t >= 0) c.fillRect(pos(t), h * 0.4, 1, h * 0.2);
    if (cfg.miss !== false) {
      c.fillStyle = red;
      for (const [t, , , , grade] of clip.judgements) {
        c.fillStyle = grade === "Мисс" ? red : a;
        c.fillRect(pos(t) - 1, h * 0.28, 2, h * 0.44);
      }
    }
    c.fillStyle = "#aeb5bf";
    let ticks = Math.max(1, Math.floor(w / 105));
    for (let i = 0; i <= ticks; i++)
      c.fillText(
        fmt(((clip.duration / 1000) * i) / ticks),
        pos((clip.duration * i) / ticks),
        h - 8,
      );

    waveCache = { clip, w, h, r, section: focusSection, miss: cfg.miss, layer };
  }
  c = target;
  if (w && h) c.drawImage(waveCache.layer, 0, 0, w, h);
  c.fillStyle = a;
  c.fillRect(pos(time) - 1, 6, 2, h * 0.72);
  [c, w, h] = surface("#field");
  const mode = data[id].mode,
    keys = clip.cols,
    show = cfg.press !== false;
  const i = Math.max(0, upper(clip.track, time) - 1),
    [, mask, x, y] = clip.track[i];
  function box(x, y, b, d, color) {
    c.fillStyle = color;
    c.fillRect(x, y, b, d);
  }
  function dot(x, y, r, color, fill = false) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.lineWidth = 2;
    c.strokeStyle = c.fillStyle = color;
    fill ? c.fill() : c.stroke();
  }
  box(0, 0, w, h, "#090a0d");

  const isMiss = (t, lane = 0) =>
    cfg.miss !== false && missed.has(t + ":" + lane);
  if (keys) {
    const base = h - 42;
    const width = Math.min(w, keys * Math.max(40, base * 0.18));
    const b = width / keys,
      left = (w - width) / 2;
    const duration = scrollTime(),
      py = (t) => base - ((t - time) * base) / duration;
    const size = Math.max(8, Math.min(b - 3, base * 0.15));
    const cx = (k) => left + (k + 0.5) * b;
    function note(t, k, end = t, hit = null) {
      const taken = hit != null && time >= hit;
      if ((taken && time >= end) || (taken && end === t)) return;
      const bad = isMiss(t, k + 1) || isMiss(end, k + 1);
      const y = py(t),
        tail = py(end);
      if (y < -size || tail > base + size) return;
      const center = cx(k);
      if (end > t) {
        const top = Math.max(-h, tail),
          bottom = taken ? base : Math.min(h, y);
        if (
          !sprite(c, k + "L", center - size / 2, top, size, bottom - top, bad)
        )
          box(
            center - size * 0.22,
            top,
            size * 0.44,
            bottom - top,
            bad ? red : "#345676",
          );
        sprite(c, k + "T", center - size / 2, tail - size / 2, size, size, bad);
      }
      if (taken) return;
      const key = end > t && art[k + "H"] ? k + "H" : k;
      if (!sprite(c, key, center - size / 2, y - size / 2, size, size, bad)) {
        const color = bad ? "#ff3939" : k % 2 ? a : "white";
        if (skinChoice(mode).style === 1)
          box(center - size / 2, y - 5, size, 10, color);
        else {
          dot(center, y, size * 0.4, color);
          dot(center, y, size * 0.34, color);
        }
      }
      if (bad) {
        c.fillStyle = "#ff4949";
        c.font = "bold 14px Segoe UI";
        c.fillText("×", center, Math.min(y, base) + 5);
      }
    }
    for (let k = 0; k < keys; k++) {
      box(left + k * b, 0, 1, h, "#25272d");
      const pressed = show && !!((mask >> k) & 1);
      if (show && motion("motionReplay")) {
        const age = time - clip.track[i][0];
        if (
          age >= 0 &&
          age < 130 &&
          ((mask & ~(clip.track[i - 1]?.[1] || 0)) >> k) & 1
        ) {
          c.globalAlpha = 0.22 * (1 - age / 130);
          box(cx(k) - b / 2, base - 40, b, 40, a);
          c.globalAlpha = 1;
        }
      }
      const x = cx(k) - b / 2;
      const slot = (pressed ? "down" : "up") + k;
      const receptor = art[slot];
      if (receptor) {
        const scale = size / receptor.img.width;
        const pivot = receptor.bounds ?? receptor.img.height / 2;
        sprite(
          c,
          slot,
          cx(k) - size / 2,
          base - pivot * scale,
          size,
          receptor.img.height * scale,
        );
      } else {
        box(x + 2, base + 6, b - 4, 28, pressed ? "#157eab" : "#272932");
        c.fillStyle = "white";
        c.fillText(k + 1, cx(k), base + 24);
      }
    }
    box(left, base, width, 2, a);
    if (clip.lanes) {
      for (
        let n = firstVisible(clip.notes, time - duration * 0.1);
        n < clip.notes.length;
        n++
      ) {
        const [t, nx, ny, type, s, end] = clip.notes[n];
        if (t > time + duration * 1.12) break;
        if (end < time - duration * 0.1) continue;
        note(
          t,
          Math.min(keys - 1, Math.floor((nx * keys) / 512)),
          end,
          clip.hitTimes[n],
        );
      }
    } else {
      for (
        let j = Math.max(0, i - 2);
        j < clip.track.length && clip.track[j][0] <= time + duration * 1.1;
        j++
      ) {
        const [t, m] = clip.track[j];
        for (let k = 0; k < keys; k++)
          if (time < t && ((m & ~(clip.track[j - 1]?.[1] || 0)) >> k) & 1)
            note(t, k);
      }
      if (cfg.miss !== false)
        for (const [t, , , col, grade] of clip.judgements) {
          if (grade === "Мисс" && !col && Math.abs(t - time) <= duration) {
            box(left, py(t) - 2, width, 4, red);
            c.fillStyle = red;
            c.fillText(tr("Мисс · колонка неизвестна"), w / 2, py(t) - 8);
          }
        }
    }
  } else {
    if (mode === "standard") {
      const scale = Math.min(w / 512, h / 384);
      c.translate((w - 512 * scale) / 2, (h - 384 * scale) / 2);
      w = 512 * scale;
      h = 384 * scale;
    }
    for (
      let j = upper(clip.notes, time - 130);
      j < clip.notes.length && clip.notes[j][0] < time + 900;
      j++
    ) {
      if (clip.hitTimes[j] != null && time >= clip.hitTimes[j]) continue;
      let [t, nx, ny, ty, s] = clip.notes[j];
      const bad = isMiss(t);
      if (mode === "standard") {
        if (data[id].mods.includes("HR")) ny = 384 - ny;
        const px = (w * nx) / 512,
          py = (h * ny) / 384,
          r = Math.max(10, w / 20);
        const body =
          ty & 2 && art.sliderstartcircle ? "sliderstartcircle" : "hitcircle";
        const overlay =
          ty & 2 && art.sliderstartcircleoverlay
            ? "sliderstartcircleoverlay"
            : "hitcircleoverlay";
        if (t > time && motion("motionReplay")) {
          const ar = r * (1 + (1.5 * (t - time)) / 900);
          c.globalAlpha = 0.68;
          if (
            !sprite(c, "approachcircle", px - ar, py - ar, ar * 2, ar * 2, bad)
          )
            dot(px, py, ar, bad ? red : a);
          c.globalAlpha = 1;
        }
        const painted = sprite(c, body, px - r, py - r, 2 * r, 2 * r, bad);
        if (!painted && !art[overlay])
          dot(px, py, r, bad ? red : t < time ? a : "white");
        sprite(c, overlay, px - r, py - r, 2 * r, 2 * r, bad);
      }
      if (mode === "taiko") {
        const px = 40 + ((t - time) * (w - 50)) / 900;
        dot(px, h / 2, 15, bad ? red : s & 10 ? a : "#f6f7fa", true);
        sprite(c, "don", px - 15, h / 2 - 15, 30, 30, bad);
        sprite(c, "overlay", px - 15, h / 2 - 15, 30, 30, bad);
        if (bad) dot(px, h / 2, 18, red);
      }
      if (mode === "catch") {
        const px = (w * nx) / 512,
          py = h - 24 - ((t - time) * h) / 900;
        if (!sprite(c, "fruit", px - 12, py - 12, 24, 24, bad))
          dot(px, py, 9, bad ? red : a, true);
      }
    }
    if (mode === "standard") {
      for (let j = i; j >= 0 && clip.track[j][0] > time - 180; j--)
        dot(
          (clip.track[j][2] * w) / 512,
          (clip.track[j][3] * h) / 384,
          2,
          "#3692ab",
          true,
        );
      if (!sprite(c, "cursor", (x * w) / 512 - 10, (y * h) / 384 - 10, 20, 20))
        dot((x * w) / 512, (y * h) / 384, show && mask ? 10 : 5, a, true);
    } else if (mode === "taiko") dot(40, h / 2, 22, mask && show ? a : "white");
    else if (!sprite(c, "catcher", (x * w) / 512 - 30, h - 55, 60, 55))
      box((x * w) / 512 - 30, h - 24, 60, 8, "white");
  }
}

window.addEventListener("resize", draw);

function keyName(e) {
  let k =
    {
      " ": "Пробел",
      ArrowLeft: "←",
      ArrowRight: "→",
      ArrowUp: "↑",
      ArrowDown: "↓",
    }[e.key] ||
    (/^Key[A-Z]$/.test(e.code)
      ? e.code.slice(-1)
      : e.key.length === 1
        ? e.key.toUpperCase()
        : e.key);
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", k]
    .filter(Boolean)
    .join(" + ");
}
window.addEventListener("keydown", (e) => {
  if (
    e.repeat ||
    ["Control", "Shift", "Alt", "Meta"].includes(e.key) ||
    e.metaKey
  )
    return;
  let k = keyName(e);
  if (capture >= 0) {
    e.preventDefault();
    if (e.key !== "Escape") {
      if (cfg.keys.some((v, i) => v === k && i !== capture))
        toast(tr("Сочетание уже используется"));
      else {
        cfg.keys[capture] = k;
        save();
      }
    }
    details();
    return;
  }
  let n = cfg.keys.indexOf(k);
  if (n === 0 && window.overlay.globalKey === k) {
    e.preventDefault();
    return;
  }
  if (
    n === -1 ||
    (n > 0 && (hidden || /INPUT|SELECT/.test(e.target.tagName))) ||
    (n >= 3 && page !== 0)
  )
    return;
  e.preventDefault();
  [
    () => window.overlay.toggle(),
    () => render(0),
    () => render(1),
    play,
    () => jump(idx - 1),
    () => jump(idx + 1),
    repeatClip,
  ][n]();
});
window.overlay = {
  globalKey: "",
  key: () => cfg.keys[0],
  toggle: () => (hidden ? $("#back").click() : $("#eye").click()),
  notify: toast,
  capturing: () => capture >= 0,
};
applyLanguage();
$("#live").textContent = tr("Подключение…");
apply();
window.addEventListener("replays-ready", () => scan());
render();
