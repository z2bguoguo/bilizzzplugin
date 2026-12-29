const text = (label, value) => ({ label, default: value });
const number = (label, value, min, max) => ({
  label,
  default: value,
  type: "number",
  min,
  max,
});
const boxes = {
  digits: {
    label: "血量数字",
    normal: [25000 / 1920, 8400 / 1080, 10000 / 1920, 2200 / 1080],
    wide: [25000 / 1920, 7, 10000 / 1920, 2200 / 1200],
    when: { reading: "ocr" },
  },
  portrait: {
    label: "当前角色大头像",
    normal: [7.29, 4.91, 4.95, 4.17],
    wide: [7.29, 4.42, 4.95, 3.75],
    when: { avatar: "zzz" },
  },
};
function boxSettings(key) {
  const { label, normal, wide, when } = boxes[key];
  const fields = ["X", "Y", "Width", "Height"].map((v) => key + v);
  const option = {
    ...text(label + "位置", "auto"),
    when,
    options: [
      { value: "auto", label: "绝区零 · 自动适配" },
      { value: "custom", label: "自定义区域" },
    ],
    region: {
      label: "框选" + label,
      fields,
      custom: "custom",
      presets: { auto: normal, wide },
      adaptive: { auto: { aspect: 1.6, preset: "wide" } },
    },
  };
  return {
    [key]: option,
    ...Object.fromEntries(
      fields.map((name, i) => [
        name,
        {
          ...number(
            label + [" 左", " 上", " 宽", " 高"][i] + " %",
            wide[i],
            i >= 2 ? 0.01 : 0,
            100,
          ),
          when: { ...when, [key]: "custom" },
        },
      ]),
    ),
  };
}
export const settings = {
  source: {
    ...text("采集方式", "window"),
    options: [
      { value: "window", label: "指定窗口" },
      { value: "obs", label: "OBS 虚拟摄像机" },
    ],
  },
  privilege: {
    ...text("采集权限", "normal"),
    options: [
      { label: "普通权限", value: "normal" },
      { label: "管理员权限（连接时请求 UAC）", value: "admin" },
    ],
    when: { source: "window" },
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
  reading: text("血量判定依据", "bar"),
  ...boxSettings("digits"),
  font: text("OCR 数字样式", "zzz"),
  denominator: text("分母（血量上限）", "last"),
  separator: text("数字分隔符", "/"),
  cutoff: number("二值化阈值（通用样式，0 自动）", 0, 0, 254),
  avatar: text("绝区零 · 当前角色识别", "off"),
  ...boxSettings("portrait"),
  faceDistance: number("头像差异容差", 20, 3, 80),
  faceFrames: number("头像连续确认帧", 4, 1, 60),
  roleIds: text("按首次上场顺序指定三个 ID", "1,2,3"),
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
  zzz1610: [14, 4.4, 15.8, 0.55],
  classic: [13, 4.25, 12.4, 0.7],
  compact: [14, 4.85, 10.9, 0.7],
  zzz: [14, 4.85, 15.6, 0.7],
  clip: [14.5, 4.4, 15.5, 0.65],
  shot: [14.2, 2.5, 15.8, 0.7],
};
function choices(key, label, options, editable = false) {
  Object.assign(settings[key], {
    label,
    editable,
    options: Object.entries(options).map(([value, label]) => ({
      value,
      label,
    })),
  });
}
choices("reading", "血量判定依据", {
  bar: "进度条颜色",
  ocr: "数字 OCR · 当前值与上限",
});
choices("font", "OCR 数字样式", {
  zzz: "绝区零 · 斜体白字 /",
  light: "通用 · 浅字深底",
  dark: "通用 · 深字浅底",
});
choices("denominator", "分母（血量上限）", {
  last: "分隔符后方 · 当前 / 上限",
  first: "分隔符前方 · 上限 / 当前",
});
choices(
  "separator",
  "数字分隔符",
  { "/": "斜杠 /", "|": "竖线 |", ":": "冒号 :", "-": "横线 -" },
  true,
);
choices("avatar", "绝区零 · 当前角色识别", {
  off: "关闭",
  zzz: "按大头像首次上场顺序编号",
});
for (const k of ["font", "denominator", "separator", "cutoff"])
  settings[k].when = { reading: "ocr" };
for (const k of ["faceFrames", "faceDistance", "roleIds"])
  settings[k].when = { avatar: "zzz" };
for (const k of [
  "profile",
  "direction",
  "colors",
  "cover",
  "start",
  "gap",
  "density",
  "minimum",
  "empty",
])
  settings[k].when = { reading: "bar" };
choices("match", "窗口匹配方式", {
  contains: "标题包含",
  exact: "标题完全一致",
  foreground: "仅采集匹配的前台窗口",
});
choices("profile", "血条位置预设", {
  zzz: "绝区零 · 自动适配 16:9 / 16:10",
  zzz1610: "绝区零 · 16:10（2560×1600）",
  classic: "绝区零 · 经典布局",
  compact: "绝区零 · 短血条",
  clip: "带边框录屏",
  shot: "顶部裁切截图",
  custom: "自定义检测框",
});
choices("direction", "填充方向", {
  right: "从左到右",
  left: "从右到左",
  up: "从下到上",
  down: "从上到下",
});
for (const [key, title] of Object.entries({
  cursor: "显示鼠标",
  client: "只采集窗口客户区",
  empty: "空白画面视为零血",
}))
  choices(key, title, { 0: "关闭", 1: "开启" });
choices("buffers", "采集缓冲帧", {
  1: "1 帧",
  2: "2 帧（默认）",
  3: "3 帧",
  4: "4 帧",
});
for (const [key, list] of Object.entries({
  cutoff: [0, 90, 125, 150, 180, 210],
  faceDistance: [10, 15, 20, 25, 30],
  faceFrames: [1, 2, 3, 4, 6, 10],
  fps: [15, 24, 30, 45, 60, 90, 120, 144, 165, 240],
  resolution: [
    "1280x720",
    "1920x1080",
    "1920x1200",
    "2560x1440",
    "2560x1600",
    "3840x2160",
  ],
  confirm: [1, 2, 3, 4, 5, 8, 10],
  threshold: [0.5, 1, 2, 3, 5, 10],
  low: [10, 15, 20, 25, 30, 40, 50],
  cooldown: [0, 50, 100, 180, 250, 500, 1000],
  timeout: [100, 180, 250, 500, 1000],
  jump: [20, 30, 36, 50, 75, 100],
  cover: [25, 40, 48, 50, 60, 75, 90],
  density: [50, 65, 75, 80, 90, 100],
  gap: [0, 1, 2, 3, 5, 10],
  start: [0, 2, 4, 6, 8, 10],
  minimum: [0, 1, 2, 4, 5, 10],
}))
  choices(
    key,
    settings[key].label,
    Object.fromEntries(list.map((v) => [v, String(v)])),
    true,
  );
choices(
  "colors",
  "血条颜色 · HSV",
  {
    "19,65,84-95,255,255": "绝区零 · 黄绿渐变",
    "0,90,90-10,255,255|170,90,90-179,255,255": "红色",
    "35,65,65-90,255,255": "绿色",
    "95,80,70-130,255,255": "蓝色",
    "0,0,195-179,55,255": "白色",
  },
  true,
);
settings.profile.region = {
  fields: ["x", "y", "width", "height"],
  custom: "custom",
  presets,
  adaptive: { zzz: { aspect: 1.6, preset: "zzz1610" } },
};
for (const k of ["camera", "resolution"]) settings[k].when = { source: "obs" };
for (const k of ["windowId", "title", "match", "buffers", "client", "cursor"])
  settings[k].when = { source: "window" };
for (const k of settings.profile.region.fields)
  settings[k].when = { profile: "custom", reading: "bar" };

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
        (!Object.keys(boxes).some((key) =>
          settings[key].region.fields.includes(k),
        ) &&
          !["x", "y", "width", "height", "threshold"].includes(k) &&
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
    reading: ["bar", "ocr"],
    avatar: ["off", "zzz"],
    font: ["zzz", "light", "dark"],
    denominator: ["first", "last"],
    source: ["window", "obs"],
    privilege: ["normal", "admin"],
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
  for (const [key, b] of Object.entries(boxes)) {
    if (!["auto", "custom"].includes(c[key])) throw Error(b.label + "位置无效");
    const auto = c[key] === "auto";
    const box = auto ? b.normal : settings[key].region.fields.map((k) => c[k]);
    if (box[0] + box[2] > 100.000001 || box[1] + box[3] > 100.000001)
      throw Error(b.label + "框越界");
    c[key] = { auto, box, wide: b.wide };
  }
  c.ids = c.roleIds.split(/[,，]/).map(Number);
  if (
    c.ids.length !== 3 ||
    new Set(c.ids).size !== 3 ||
    c.ids.some((n) => !Number.isInteger(n) || n < 1 || n > 2147483647)
  )
    throw Error("请输入三个不同的正整数 ID，用逗号分隔");
  if (
    c.reading === "ocr" &&
    (!/^[!-~]{1,4}$/.test(c.separator) || /\d/.test(c.separator))
  )
    throw Error("分隔符限 1～4 个可见 ASCII 非数字字符");
  if (c.reading === "ocr" && c.font === "zzz" && c.separator !== "/")
    throw Error("绝区零斜体仅支持 /，自定义分隔符请选择通用数字样式");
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
  if (c.profile === "zzz")
    c.aspectBox = Object.fromEntries(
      settings.profile.region.fields.map((k, i) => [k, presets.zzz1610[i]]),
    );
  return c;
}
