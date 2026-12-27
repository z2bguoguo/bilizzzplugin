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
    "点击「刷新窗口」后从下拉列表选择游戏，点击「连接」开始或切换采集。窗口重建后请重新选择。OBS 模式请指定虚拟摄像头编号。改框请选 custom。",
  settings,
  actions: { 重建基线: [] },
  defaults: {},
  fields: {},
  variables: {
    connected: "服务运行",
    state: "采集状态",
    hp: "血量 %",
    roi: "画面与检测框 x,y,w,h",
    rate: "实测检测 FPS",
    deltaHp: "最近变化",
  },
  create({ emit }, launch = spawn) {
    let proc,
      config,
      status = { connected: false };
    function disconnect() {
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
      const child = (proc = launch(exe, [], {
        windowsHide: true,
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
      }));
      status = { connected: false, state: "正在启动" };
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
      child.on("exit", (code) => fail("服务已退出 " + code + " " + error));
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (child !== proc) return;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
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
          state: m.hp == null ? "未识别血条" : "检测中",
          roi: m.size.join("×") + " · " + m.roi.join(","),
        });
        const e = m.event;
        if (!e || ![e.hp, e.previousHp, e.deltaHp].every(Number.isFinite))
          return;
        status.deltaHp = e.deltaHp;
        const send = (type) =>
          emit({
            type,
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
        "/plugin/options/devices/healthbar/windowId": () => listWindows(),
      },
      connect: (values) => start(parse(values)),
      disconnect,
      dispose: disconnect,
      status: () => ({ ...status }),
      execute(op) {
        if (op.action === "重建基线" && proc) return start(config);
      },
    };
  },
};
