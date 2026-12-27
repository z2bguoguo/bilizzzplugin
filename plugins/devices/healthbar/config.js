const text = (label, value) => ({ label, default: value });
const number = (label, value, min, max) => ({
  label,
  default: value,
  type: "number",
  min,
  max,
});
export const settings = {
  source: {
    ...text("采集方式", "window"),
    options: [
      { value: "window", label: "指定窗口" },
      { value: "obs", label: "OBS 虚拟摄像机" },
    ],
  },
  windowId: {
    ...text("采集窗口", ""),
    placeholder: "按下方标题自动匹配",
    refresh: "刷新窗口",
  },
  title: text(
    "备用标题（自动匹配时使用，多个用 | 分隔）",
    "绝区零|Zenless Zone Zero",
  ),
  match: text("匹配 contains / exact / foreground", "contains"),
  fps: number("检测上限 FPS", 90, 1, 240),
  cursor: number("包含鼠标 0/1", 0, 0, 1),
  client: number("只取客户区 0/1", 1, 0, 1),
  buffers: number("采集缓冲帧", 2, 1, 4),
  camera: number("OBS 虚拟摄像头 DirectShow 编号", -1, -1, 64),
  resolution: text("OBS 请求分辨率", "1920x1080"),
  profile: text("预设 zzz / classic / compact / clip / shot / custom", "zzz"),
  x: number("自定义 左 %", 14, 0, 100),
  y: number("自定义 上 %", 4.85, 0, 100),
  width: number("自定义 宽 %", 15.6, 0.01, 100),
  height: number("自定义 高 %", 0.7, 0.01, 100),
  direction: text("填充 right / left / up / down", "right"),
  colors: text("HSV 下限-上限，多段用 | 分隔", "19,65,84-95,255,255"),
  cover: number("每列或行最低覆盖 %", 48, 1, 100),
  start: number("起点遮挡容差 %", 6, 0, 99),
  gap: number("允许连续空隙 %", 2, 0, 50),
  density: number("填充段最低密度 %", 80, 1, 100),
  minimum: number("最短有效填充 %", 4, 0, 100),
  empty: number("空白视为零血 0/1", 0, 0, 1),
  threshold: number("最小变化（百分点）", 3, 0.01, 100),
  confirm: number("连续确认帧", 3, 1, 60),
  jump: number("超过此变化重建基线（百分点）", 36, 1, 100),
  low: number("低血线 %", 25, 0, 100),
  cooldown: number("同向冷却 ms", 180, 0, 10000),
  timeout: number("丢失后重置 ms", 180, 1, 10000),
};
export const presets = {
  classic: [13, 4.25, 12.4, 0.7],
  compact: [14, 4.85, 10.9, 0.7],
  zzz: [14, 4.85, 15.6, 0.7],
  clip: [14.5, 4.4, 15.5, 0.65],
  shot: [14.2, 2.5, 15.8, 0.7],
};
export function parse(values = {}) {
  const c = {};
  for (const [k, f] of Object.entries(settings)) {
    const raw = values[k] ?? f.default;
    if (typeof raw !== "number" && typeof raw !== "string")
      throw Error(f.label);
    const v = String(raw).trim();
    if (f.type === "number") {
      if (
        !v ||
        !Number.isFinite(+v) ||
        +v < f.min ||
        +v > f.max ||
        (!["x", "y", "width", "height", "threshold"].includes(k) &&
          !Number.isInteger(+v))
      )
        throw Error(f.label + " 范围 " + f.min + " ~ " + f.max);
      c[k] = +v;
    } else c[k] = v;
  }
  if (c.source === "list") c.source = "window";
  if (c.windowId && !/^#\d+@\d+$/.test(c.windowId))
    throw Error("请刷新并重新选择窗口");
  for (const [k, allowed] of Object.entries({
    source: ["window", "obs"],
    profile: [...Object.keys(presets), "custom"],
    match: ["contains", "exact", "foreground"],
    direction: ["right", "left", "up", "down"],
  }))
    if (!allowed.includes(c[k])) throw Error(settings[k].label);
  if (
    c.source === "window" &&
    !c.windowId &&
    !c.title.replaceAll("|", "").trim()
  )
    throw Error("请选择窗口");
  if (c.source === "obs" && c.camera < 0)
    throw Error("请明确指定 OBS 虚拟摄像头编号，其他编号可能打开实体摄像头");
  c.size = c.resolution.split("x").map(Number);
  if (
    c.size.length !== 2 ||
    c.size.some((n) => !Number.isInteger(n) || n < 16 || n > 8192)
  )
    throw Error("分辨率无效");
  if (c.profile !== "custom")
    [c.x, c.y, c.width, c.height] = presets[c.profile];
  if (c.x + c.width > 100 || c.y + c.height > 100 || c.jump < c.threshold)
    throw Error("检测框越界或变化阈值大于跳变上限");
  c.ranges = c.colors.split("|").map((s) => {
    if (
      !/^\s*\d+\s*,\s*\d+\s*,\s*\d+\s*-\s*\d+\s*,\s*\d+\s*,\s*\d+\s*$/.test(s)
    )
      throw Error("HSV 格式错误");
    const a = s.split(/[,-]/).map(Number);
    if (a.some((v, i) => v > (i % 3 ? 255 : 179) || (i < 3 && v > a[i + 3])))
      throw Error("HSV 范围错误");
    return a;
  });
  if (c.ranges.length > 12) throw Error("最多 12 段颜色");
  return c;
}
