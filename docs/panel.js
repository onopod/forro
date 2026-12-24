const byId = (id) => document.getElementById(id);
const pad = byId("pad"),
  stick = byId("stick");
const labels = {
  S: "待機中",
  F: "前進",
  B: "後退",
  L: "左回転",
  R: "右回転",
  q: "左前",
  e: "右前",
  z: "左後ろ",
  c: "右後ろ",
  H: "ハート",
  W: "ウインク",
  T: "おしゃべり",
  V: "あいうえお",
  "!": "本体で停止",
  "-": "未接続",
};
// 1文字が約180ミリ秒。S は休止を表します。
const actions = [
  ["ダンス", "♬", "LLSRRRRSLLSFFSBBHH"],
  ["あいさつ", "✧", "WWLSRRSLHH"],
  ["腰ふり", "↔", "LSRRSLLSR"],
  ["ステップ", "⇅", "FFSBBSFFSBB"],
  ["ハート", "♥", "HHSHHSHHH"],
  ["ウインク", "◕", "WWSWWW"],
  ["おしゃべり", "…", "TTTTTTTTTTT"],
  ["あいうえお（実験）", "◉", "VVVVVVVVVVVVVV"],
];
let command = "S",
  connected = false,
  playing = null,
  pointer = null,
  turnPointer = null,
  walk = 0,
  turn = 0,
  muted = false;
const keys = new Set();
let startRequested = false;
const logBox = byId("log");
const startButton = byId("arm");
let following = true;
let pending = [];
function log(direction, text) {
  const now = new Date();
  const time =
    now.toTimeString().slice(0, 8) +
    "." +
    String(now.getMilliseconds()).padStart(3, "0");
  pending.push(time + " " + direction + " " + text);
}
// 表示はまとめて更新し、Bluetooth の処理を妨げないようにする。
setInterval(() => {
  if (!pending.length) return;
  const top = logBox.scrollTop;
  const lines = logBox.value.split("\n").filter(Boolean).concat(pending);
  pending = [];
  logBox.value = lines.slice(-2000).join("\n");
  logBox.scrollTop = following
    ? logBox.scrollHeight
    : Math.max(0, top - Math.max(0, lines.length - 2000) * 20.8);
}, 150);
byId("clear").onclick = () => {
  pending = [];
  logBox.value = "";
};
byId("follow").onclick = () => {
  following = !following;
  byId("follow").textContent = "自動追従 " + (following ? "ON" : "OFF");
  byId("follow").setAttribute("aria-pressed", following);
  if (following) logBox.scrollTop = logBox.scrollHeight;
};
function controls() {
  voice.update(connected, muted);
  byId("turnPad").setAttribute("aria-disabled", !connected);
  pad.setAttribute("aria-disabled", !connected);
  document
    .querySelectorAll("#cross button,#actions button,#turnButtons button")
    .forEach((button) => {
      button.disabled = !connected;
    });
  byId("audioHint").textContent = muted
    ? "音 OFF でも、声のボタンを押すと音が ON になります。"
    : "効果音はフォロ本体から鳴ります。";
}
startButton.onclick = () => {
  halt();
  startRequested = true;
  startButton.disabled = true;
  log("操作", "操作開始");
};
function halt() {
  voice.cancel();
  startRequested = false;
  command = "S";
  keys.clear();
  pointer = turnPointer = null;
  walk = turn = 0;
  byId("turnStick").style.left = "50%";
  playing = null;
  stick.style.left = stick.style.top = "50%";
  document
    .querySelectorAll(".active")
    .forEach((b) => b.classList.remove("active"));
}
byId("sound").onclick = () => {
  muted = !muted;
  controls();
  log("操作", muted ? "音 OFF" : "音 ON");
  halt();
  byId("sound").textContent = muted ? "音 OFF" : "音 ON";
};
for (const [name, icon, steps] of actions) {
  const button = document.createElement("button");
  button.dataset.voice = "VT".includes(steps[0]) ? "yes" : "no";
  button.innerHTML = "<b>" + icon + "</b>" + name;
  button.onclick = () => {
    halt();
    if (!connected) return;
    if (muted && button.dataset.voice === "yes") byId("sound").click();
    log("操作", name);
    playing = { steps, start: performance.now() };
    button.classList.add("active");
  };
  byId("actions").append(button);
}
// Each thumb owns one axis. Releasing one leaves the other active.
function combine() {
  const y =
    pointer !== null
      ? walk
      : Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"));
  const x =
    turnPointer !== null
      ? turn
      : Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
  command = ["qFe", "LSR", "zBc"][y + 1][x + 1];
  stick.style.top = 50 + 30 * y + "%";
  byId("turnStick").style.left = 50 + 30 * x + "%";
}
function bindAxis(element, horizontal, fixed) {
  function update(event) {
    if ((horizontal ? turnPointer : pointer) !== event.pointerId) return;
    const r = element.getBoundingClientRect();
    const position = horizontal
      ? (event.clientX - r.left) / r.width
      : (event.clientY - r.top) / r.height;
    const value = fixed ?? (position < 0.385 ? -1 : position > 0.615 ? 1 : 0);
    if (horizontal) turn = value;
    else walk = value;
    combine();
  }
  element.onpointerdown = (event) => {
    if (!connected || event.button !== 0) return;
    if ((horizontal ? turnPointer : pointer) !== null) return;
    if (voice.busy || playing) halt();
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    if (horizontal) turnPointer = event.pointerId;
    else pointer = event.pointerId;
    if (fixed !== undefined) element.classList.add("active");
    update(event);
  };
  element.onpointermove = update;
  element.onpointerup =
    element.onpointercancel =
    element.onlostpointercapture =
      (event) => {
        if ((horizontal ? turnPointer : pointer) !== event.pointerId) return;
        if (horizontal) {
          turnPointer = null;
          turn = 0;
        } else {
          pointer = null;
          walk = 0;
        }
        element.classList.remove("active");
        combine();
      };
}
bindAxis(pad, false);
bindAxis(byId("turnPad"), true);
bindAxis(byId("leftTurn"), true, -1);
bindAxis(byId("rightTurn"), true, 1);
function keyboard(event) {
  if (["Space", "Escape"].includes(event.code)) {
    event.preventDefault();
    halt();
    return;
  }
  if (event.target === logBox || event.target.type === "range") return;
  if (!event.code.startsWith("Arrow") || !connected) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.type === "keydown") {
    if (voice.busy || playing) halt();
    keys.add(event.code);
  } else if (!keys.delete(event.code)) return;
  combine();
}
window.onkeydown = window.onkeyup = keyboard;
window.onblur = halt;
document.onvisibilitychange = halt;
byId("stop").onpointerdown = byId("stop").onclick = halt;
for (const [index, symbol] of [..."↖↑↗←■→↙↓↘"].entries()) {
  const key = "qFeLSRzBc"[index];
  const button = document.createElement("button");
  button.textContent = symbol;
  button.setAttribute("aria-label", key === "S" ? "停止" : labels[key]);
  const x = (index % 3) - 1,
    y = Math.floor(index / 3) - 1;
  if (!x && !y) button.onpointerdown = halt;
  else if (!x || !y) bindAxis(button, !!x, x || y);
  else {
    button.onpointerdown = (event) => {
      if (!connected || pointer !== null || turnPointer !== null) return;
      if (voice.busy || playing) halt();
      button.setPointerCapture(event.pointerId);
      pointer = turnPointer = event.pointerId;
      walk = y;
      turn = x;
      button.classList.add("active");
      combine();
    };
    button.onlostpointercapture =
      button.onpointerup =
      button.onpointercancel =
        (event) => {
          if (pointer === event.pointerId && turnPointer === event.pointerId)
            halt();
        };
  }
  byId("cross").append(button);
}
controls();
const service = "a45f2000-1721-42d0-8c25-77874b6cc811";
const connect = byId("connect");
const tip = byId("tip");
const encoder = new TextEncoder();
let device,
  session = 0;
function disconnect(message) {
  session++;
  voice.attach(null);
  halt();
  connected = false;
  if (device?.gatt.connected) device.gatt.disconnect();
  device = null;
  connect.disabled = false;
  connect.textContent = "Bluetooth 接続";
  byId("status").textContent = "未接続";
  byId("motion").textContent = "停止";
  tip.textContent = message;
  startButton.disabled = true;
  startButton.textContent = "操作開始";
  byId("setup").dataset.mode = "";
  controls();
  log("接続", message);
}
connect.onclick = async () => {
  if (device) return disconnect("切断しました。");
  if (!navigator.bluetooth) {
    tip.textContent =
      "Bluetooth に対応した Android 版 Chrome またはパソコンの Chrome・Edge で開いてください。";
    return;
  }
  connect.disabled = true;
  log("接続", "機器を選択中");
  const id = ++session;
  try {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ name: "FOLO-1DC6" }],
      optionalServices: [service],
    });
    device.addEventListener(
      "gattserverdisconnected",
      () => {
        if (id === session)
          disconnect("接続が切れました。もう一度接続してください。");
      },
      { once: true },
    );
    const server = await device.gatt.connect();
    const remote = await server.getPrimaryService(service);
    const output = await remote.getCharacteristic(
      service.replace("2000", "2001"),
    );
    const input = await remote.getCharacteristic(
      service.replace("2000", "2002"),
    );
    const channel = await remote.getCharacteristic(service.replace("2000","2003"))
      .catch(error => { if (error.name !== "NotFoundError") throw error; return null; });
    if (id !== session) return;
    voice.attach(channel);
    connect.disabled = false;
    connect.textContent = "切断";
    log("接続", device.name || "FOLO-1DC6");
    let last = performance.now(),
      requestedAt = 0;
    async function tick() {
      if (id !== session) return;
      const now = performance.now();
      if (now - last > 300 || !document.hasFocus()) halt();
      last = now;
      if (playing) {
        command = playing.steps[Math.floor((now - playing.start) / 180)];
        if (!command) halt();
      }
      try {
        if (voice.busy) {
          await voice.step(output,input);
          if (id === session) setTimeout(tick, 0);
          return;
        }
        const tx = startRequested
          ? "A0"
          : command + (playing && !muted ? "1" : "0");
        startRequested = false;
        if (tx === "A0") requestedAt = now;
        const packet = encoder.encode(tx);
        log(
          "TX →",
          tx +
            " " +
            (tx === "A0" ? "操作開始" : tx[0] === "S" ? "停止" : labels[tx[0]]),
        );
        await output.writeValueWithResponse(packet);
        const value = await input.readValue();
        if (id !== session) return;
        const state = new TextDecoder().decode(value);
        const description =
          state === "?" ? "操作開始待ち" : labels[state] || "不明な応答";
        log("RX ←", state + " " + description);
        connected =
          Object.hasOwn(labels, state) && state !== "!" && state !== "-";
        if (!connected && !startRequested) halt();
        startButton.disabled = connected || startRequested;
        startButton.textContent = connected ? "操作中" : "操作開始";
        byId("setup").dataset.mode = connected ? "ready" : "waiting";
        byId("status").textContent = connected ? "● 操作可能" : "● 接続済み";
        byId("motion").textContent = description;
        tip.textContent = connected
          ? "左手で前後に移動、右手で体を左右に回転。両手で同時に操作できます。"
          : state === "!"
            ? "本体で停止しました。ボタンを離し、画面の「操作開始」を押してください。"
            : "接続できました。右の「操作開始」を押してください。";
        if (connected) requestedAt = 0;
        if (state === "?" && requestedAt && now - requestedAt > 1200)
          tip.textContent =
            "操作開始の応答がありません。旧版の本体では A ボタンを押して離すか、本体を更新してください。";
        controls();
        setTimeout(tick, 45);
      } catch (error) {
        log("エラー", error.message);
        if (id === session)
          disconnect("通信が途切れました。もう一度接続してください。");
      }
    }
    tick();
  } catch (error) {
    log("エラー", error.message);
    if (id === session)
      disconnect(
        error.name === "NotFoundError"
          ? "接続するには FOLO-1DC6 を選んでください。"
          : "接続できません。電源と他の端末の接続を確認してください。",
      );
  }
};
window.addEventListener("pagehide", () => disconnect("切断しました。"));

const portrait = matchMedia("(max-width:680px)");
function placeLog() {
  const target = portrait.matches
    ? byId("mobileLog")
    : byId("actions").parentElement;
  target.append(byId("logbar"), logBox);
  byId("actions").lastElementChild.lastChild.textContent = portrait.matches
    ? "あいうえお"
    : "あいうえお（実験）";
  if (following) logBox.scrollTop = logBox.scrollHeight;
}
placeLog();
portrait.addEventListener("change", placeLog);
byId("switchPad").onclick = () => {
  halt();
  const cross = byId("cross").classList.toggle("visible");
  pad.classList.toggle("hidden", cross);
  byId("switchPad").textContent = cross ? "スティックに変更" : "十字キーに変更";
};
const install = byId("install");
const hint = byId("installHint");
let installEvent;
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone)
  install.hidden = true;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event;
  install.textContent = "アプリをインストール";
});
window.addEventListener("appinstalled", () => {
  install.hidden = true;
  hint.hidden = true;
});
install.onclick = async () => {
  halt();
  if (installEvent) {
    const prompt = installEvent;
    installEvent = null;
    await prompt.prompt();
    return;
  }
  hint.hidden = !hint.hidden;
  hint.textContent = /iPhone|iPad/.test(navigator.userAgent)
    ? "Safari の共有からホーム画面に追加できます。Safari では Bluetooth 操作は使えません。"
    : "Chrome のメニューから「ホーム画面に追加」または「アプリをインストール」を選んでください。";
};
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker
    .register("./sw.js")
    .catch((error) => log("エラー", error.message));
}
