import { randomBytes } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parse, settings } from "./config.js";
const exe = fileURLToPath(new URL("./healthbar.exe", import.meta.url));
export function listWindows(run = execFile) {
  return new Promise((resolve, reject) => {
    run(
      exe,
      ["--windows"],
      { windowsHide: true, shell: false, timeout: 5000, encoding: "utf8" },
      (error, output) => {
        if (error)
          return reject(
            Error("读取窗口失败，请检查插件是否完整安装。" + error.message),
          );
        try {
          const { options } = JSON.parse(output);
          if (!Array.isArray(options)) throw Error();
          resolve({ options });
        } catch {
          reject(Error("窗口列表无效，请更新采集程序。"));
        }
      },
    );
  });
}
export default {
  id: "healthbar",
  label: "血条检测 · 绝区零 / 通用",
  order: 40,
  description:
    "点击「刷新窗口」后从下拉列表选择游戏，点击「连接」开始或切换采集。窗口重建后请重新选择。OBS 模式请指定虚拟摄像头编号。连接后点击「可视化调整」，可暂停画面并拖动检测框。数字模式只框两组数和分隔符。绝区零角色按首次稳定上场顺序编号，换队后请断开再连接。",
  settings,
  actions: { 重建基线: [] },
  defaults: {},
  fields: {},
  variables: {
    connected: "服务运行",
    state: "采集状态",
    hp: "血量 %",
    characterId: "绝区零 · 当前角色 ID",
    currentHp: "OCR 当前值",
    maxHp: "OCR 上限",
    roi: "画面与检测框 x,y,w,h",
    rate: "实测检测 FPS",
    deltaHp: "最近变化",
  },
  create({ emit }, launch = spawn) {
    let proc,
      config,
      status = { connected: false };
    let pending,
      sequence = 0;
    function finish(data, error) {
      if (!pending) return;
      clearTimeout(pending.timer);
      const request = pending;
      pending = null;
      if (error) request.reject(Error(error));
      else request.resolve(data);
    }
    function preview() {
      if (!proc || !proc.stdin.writable) throw Error("请先连接采集窗口");
      if (pending) return pending.promise;
      const id = ++sequence;
      let resolve, reject;
      const promise = new Promise((ok, fail) => {
        resolve = ok;
        reject = fail;
      });
      pending = {
        id,
        promise,
        resolve,
        reject,
        timer: setTimeout(() => {
          if (pending?.id !== id) return;
          if (proc?.stdin.writable) proc.stdin.write("0\n");
          finish(null, "暂无画面，请检查采集窗口是否最小化或已关闭");
        }, 2500),
      };
      proc.stdin.write(id + "\n");
      return promise;
    }
    function disconnect() {
      finish(null, "采集已关闭");
      const p = proc;
      proc = null;
      status = { connected: false, state: "已停止" };
      if (p) {
        p.stdin.end();
        p.kill();
      }
    }
    function start(c) {
      disconnect();
      config = c;
      const elevated = c.source === "window" && c.privilege === "admin";
      const child = (proc = launch(
        exe,
        elevated ? ["--elevate", randomBytes(24).toString("hex")] : [],
        {
          windowsHide: true,
          shell: false,
          stdio: ["pipe", "pipe", "pipe"],
        },
      ));
      status = {
        connected: false,
        state: elevated ? "等待 Windows 管理员授权" : "正在启动",
      };
      const fail = (message) => {
        if (child !== proc) return;
        disconnect();
        status.state = message;
      };
      child.stdin.on("error", (e) => fail(e.message));
      child.on("error", (e) => fail(e.message));
      let error = "";
      child.stderr.on("data", (chunk) => {
        error = (error + chunk).slice(-400);
      });
      child.on("close", (code) => fail("服务已退出 " + code + " " + error));
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (child !== proc) return;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          return;
        }
        if (m.preview != null) {
          if (m.preview === pending?.id)
            finish({ jpeg: m.jpeg, width: m.width, height: m.height }, m.error);
          return;
        }
        if (m.state != null) {
          status = { connected: true, state: m.state };
          return;
        }
        if (!Array.isArray(m.size) || !Array.isArray(m.roi)) return;
        Object.assign(status, {
          connected: true,
          hp: m.hp,
          rate: m.rate,
          characterId: m.characterId ?? null,
          currentHp: m.numbers?.[0] ?? null,
          maxHp: m.numbers?.[1] ?? null,
          state:
            config.avatar === "zzz" && !m.characterId
              ? "等待稳定头像"
              : m.hp == null
                ? config.reading === "ocr"
                  ? "未识别血量数字"
                  : "未识别血条"
                : "检测中",
          roi: m.size.join("×") + " · " + m.roi.join(","),
        });
        if (
          config.avatar === "zzz" &&
          config.ids.includes(m.previousId) &&
          config.ids.includes(m.characterId) &&
          m.previousId !== m.characterId
        )
          emit({
            type: "zzzSwitch",
            characterId: m.characterId,
            previousId: m.previousId,
            time: Date.now(),
          });
        const e = m.event;
        if (!e || ![e.hp, e.previousHp, e.deltaHp].every(Number.isFinite))
          return;
        status.deltaHp = e.deltaHp;
        const send = (type) =>
          emit({
            type,
            characterId: m.characterId ?? 0,
            hp: e.hp,
            previousHp: e.previousHp,
            deltaHp: e.deltaHp,
            amountHp: Math.abs(e.deltaHp),
            time: Date.now(),
          });
        if (e.send) {
          send(e.deltaHp < 0 ? "barDamage" : "barHeal");
          send("barChange");
        }
        if (e.low) send("barLow");
        if (e.zero) send("barEmpty");
      });
      return new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("spawn", () => {
          if (proc === child) child.stdin.write(JSON.stringify(c) + "\n");
          resolve();
        });
      });
    }
    return {
      routes: {
        "/plugin/preview/devices/healthbar": preview,
        "/plugin/options/devices/healthbar/windowId": () => listWindows(),
      },
      connect(values) {
        const next = parse(values);
        if (
          proc?.stdin.writable &&
          status.connected &&
          [
            "source",
            "privilege",
            "windowId",
            "title",
            "match",
            "fps",
            "cursor",
            "client",
            "buffers",
            "camera",
            "resolution",
          ].every((k) => next[k] === config[k])
        ) {
          config = next;
          proc.stdin.write("update " + JSON.stringify(next) + "\n");
          status.deltaHp = null;
          return;
        }
        return start(next);
      },
      disconnect,
      dispose: disconnect,
      status: () => ({ ...status }),
      execute(op) {
        if (op.action === "重建基线" && proc?.stdin.writable)
          proc.stdin.write("update " + JSON.stringify(config) + "\n");
      },
    };
  },
};
