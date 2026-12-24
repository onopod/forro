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
  muted = false;
const keys = new Set();
function halt() {
  command = "S";
  keys.clear();
  pointer = null;
  playing = null;
  stick.style.left = stick.style.top = "50%";
  document
    .querySelectorAll(".active")
    .forEach((b) => b.classList.remove("active"));
}
byId("sound").onclick = () => {
  muted = !muted;
  halt();
  byId("sound").textContent = muted ? "音 OFF" : "音 ON";
};
for (const [name, icon, steps] of actions) {
  const button = document.createElement("button");
  button.innerHTML = "<b>" + icon + "</b>" + name;
  button.onclick = () => {
    halt();
    if (!connected || (muted && "VT".includes(steps[0]))) return;
    playing = { steps, start: performance.now() };
    button.classList.add("active");
  };
  byId("actions").append(button);
}
function drive(x, y) {
  const ratio = 36 / Math.max(1, Math.hypot(x, y));
  stick.style.left = 50 + x * ratio + "%";
  stick.style.top = 50 + y * ratio + "%";
  command =
    Math.hypot(x, y) < 0.23
      ? "S"
      : "RcBzLqFe"[(Math.round((Math.atan2(y, x) * 4) / Math.PI) + 8) % 8];
}
function drag(event) {
  if (pointer !== event.pointerId) return;
  const rect = pad.getBoundingClientRect();
  drive(
    ((event.clientX - rect.left) * 2) / rect.width - 1,
    ((event.clientY - rect.top) * 2) / rect.height - 1,
  );
}
pad.onpointerdown = (event) => {
  halt();
  if (!connected) return;
  pointer = event.pointerId;
  pad.setPointerCapture(pointer);
  drag(event);
};
pad.onpointermove = drag;
pad.onpointerup =
  pad.onpointercancel =
  pad.onlostpointercapture =
    (event) => {
      if (pointer === event.pointerId) halt();
    };
function keyboard(event) {
  if (["Space", "Escape"].includes(event.code)) {
    event.preventDefault();
    halt();
    return;
  }
  if (!event.code.startsWith("Arrow") || !connected) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.type === "keydown") {
    if (playing || pointer !== null) halt();
    keys.add(event.code);
  } else if (!keys.delete(event.code)) return;
  drive(
    keys.has("ArrowRight") - keys.has("ArrowLeft"),
    keys.has("ArrowDown") - keys.has("ArrowUp"),
  );
}
window.onkeydown = window.onkeyup = keyboard;
window.onblur = halt;
document.onvisibilitychange = halt;
byId("stop").onclick = halt;

// 方向ボタンを押している間だけ送信する。
for (const [index, symbol] of [..."↖↑↗←■→↙↓↘"].entries()) {
  const key = "qFeLSRzBc"[index];
  const button = document.createElement("button");
  button.textContent = symbol;
  button.setAttribute("aria-label", key === "S" ? "停止" : labels[key]);
  button.onpointerdown = (event) => {
    halt();
    if (!connected) return;
    button.setPointerCapture(event.pointerId);
    button.classList.add("active");
    drive((index % 3) - 1, Math.floor(index / 3) - 1);
  };
  button.onlostpointercapture =
    button.onpointerup =
    button.onpointercancel =
      halt;
  byId("cross").append(button);
}
const service = "a45f2000-1721-42d0-8c25-77874b6cc811";
const connect = byId("connect");
const tip = byId("tip");
const encoder = new TextEncoder();
let device,
  session = 0;
function disconnect(message) {
  session++;
  halt();
  connected = false;
  if (device?.gatt.connected) device.gatt.disconnect();
  device = null;
  connect.disabled = false;
  connect.textContent = "Bluetooth 接続";
  byId("status").textContent = "未接続";
  byId("motion").textContent = "停止";
  tip.textContent = message;
}
connect.onclick = async () => {
  if (device) return disconnect("切断しました。");
  if (!navigator.bluetooth) {
    tip.textContent =
      "Windows の Chrome または Edge でこのページを開いてください。";
    return;
  }
  connect.disabled = true;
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
    if (id !== session) return;
    connect.disabled = false;
    connect.textContent = "切断";
    let last = performance.now();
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
        const packet = encoder.encode(
          command + (playing && !muted ? "1" : "0"),
        );
        await output.writeValueWithResponse(packet);
        const value = await input.readValue();
        if (id !== session) return;
        const state = String.fromCharCode(value.getUint8(0));
        connected = state in labels && state !== "!" && state !== "-";
        if (!connected) halt();
        byId("status").textContent = connected ? "● 接続中" : "● 接続済み";
        byId("motion").textContent = labels[state] || "操作待ち";
        tip.textContent =
          state === "?"
            ? "フォロ本体の A ボタンを一度押して離してください。"
            : state === "!"
              ? "停止中です。本体のボタンを離してください。"
              : "十字キーを押している間だけ移動します。エモートはワンクリックで再生します。";
        setTimeout(tick, 45);
      } catch {
        if (id === session)
          disconnect("通信が途切れました。もう一度接続してください。");
      }
    }
    tick();
  } catch (error) {
    if (id === session)
      disconnect(
        error.name === "NotFoundError"
          ? "接続するには FOLO-1DC6 を選んでください。"
          : "接続できません。電源と他の端末の接続を確認してください。",
      );
  }
};
window.addEventListener("pagehide", () => disconnect("切断しました。"));
