import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { spawnSync } from "node:child_process";
import { parse, presets } from "../plugins/devices/healthbar/config.js";
import plugin from "../plugins/devices/healthbar/index.js";

test("invalid capture and color settings fail before launch", () => {
  for (const input of [
    { x: 99, profile: "custom" },
    { camera: -1, source: "obs" },
    { title: "" },
    { direction: "foo" },
    { colors: "120,0,0-10,255,255" },
    { fps: 0 },
    { confirm: 1.1 },
    { resolution: "0x0" },
  ])
    assert.throws(() => parse(input));
});
test("only explicit connect launches, stale process cannot trigger, dispose stops", async () => {
  const children = [],
    events = [];
  const driver = plugin.create(
    { emit: (e) => events.push(e.type) },
    (file, args, options) => {
      assert.equal(options.shell, false);
      assert.match(file, /healthbar\.exe$/);
      assert.deepEqual(args, []);
      const p = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill() {
          this.stopped = true;
        },
      });
      children.push(p);
      queueMicrotask(() => p.emit("spawn"));
      return p;
    },
  );
  driver.execute({ action: "重建基线" });
  assert.equal(children.length, 0);
  await driver.connect({});
  await driver.connect({ title: "test" });
  assert.ok(children[0].stopped);
  const send = (p, d) =>
    p.stdout.write(
      JSON.stringify({
        size: [100, 100],
        roi: [0, 0, 100, 8],
        hp: 20,
        event: {
          hp: 20,
          previousHp: 20 - d,
          deltaHp: d,
          low: d < 0,
          send: true,
        },
      }) + "\n",
    );
  send(children[0], -10);
  send(children[1], -10);
  send(children[1], 5);
  assert.deepEqual(events, [
    "barDamage",
    "barChange",
    "barLow",
    "barHeal",
    "barChange",
  ]);
  driver.dispose();
  assert.ok(children[1].stopped);
  assert.equal(driver.status().connected, false);
});
function run(values, levels, w = 100, h = 10, paint) {
  const c = parse({
    profile: "custom",
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    confirm: 1,
    fps: 30,
    ...values,
  });
  const frames = levels.map((level) => {
    const frame = Buffer.alloc(w * h * 3);
    const x = Math.round((c.x * w) / 100),
      y = Math.round((c.y * h) / 100),
      rw = Math.round((w * c.width) / 100),
      rh = Math.round((h * c.height) / 100);
    for (let j = 0; j < rh; j++)
      for (let i = 0; i < rw; i++) {
        const f = {
          left: (rw - i - 1) / rw,
          right: i / rw,
          up: (rh - j - 1) / rh,
          down: j / rh,
        }[c.direction];
        if (f < level / 100)
          frame.set(
            paint ? paint(i, j) : [10, 180, 30],
            ((y + j) * w + x + i) * 3,
          );
      }
    return frame;
  });
  const r = spawnSync(
    process.env.BAR_EXE || "target/debug/healthbar",
    ["--raw", String(w), String(h)],
    {
      input: Buffer.concat([Buffer.from(JSON.stringify(c) + "\n"), ...frames]),
    },
  );
  assert.equal(r.status, 0, r.error?.message || r.stderr?.toString());
  return r.stdout
    .toString()
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
}
test("four growth directions, segmented red bars and dual hue intervals", () => {
  for (const direction of ["right", "left", "up", "down"]) {
    const vertical = ["up", "down"].includes(direction);
    const rows = run(
      { direction, colors: "0,80,80-10,255,255|170,80,80-179,255,255" },
      [100, 75, 50],
      vertical ? 8 : 100,
      vertical ? 100 : 8,
      (x, y) =>
        (vertical ? y : x) % 20 === 10
          ? [0, 0, 0]
          : x % 2
            ? [0, 0, 255]
            : [24, 0, 255],
    );
    // A separator can hide the final pixel of the filled segment.
    for (const [i, hp] of [100, 75, 50].entries())
      assert.ok(Math.abs(rows[i].hp - hp) <= 1);
  }
});
test("confirmation, same-direction cooldown, low threshold, heal, jump and HUD loss", () => {
  const rows = run(
    { confirm: 2 },
    [
      50, 50, 49, 20, 50, 30, 30, 24, 24, 35, 35, 99, 99, 0, 0, 0, 0, 0, 0, 80,
      80,
    ],
  );
  assert.deepEqual(
    rows
      .filter((r) => r.event)
      .map((r) => [r.event.deltaHp, r.event.send, r.event.low]),
    [
      [-20, true, false],
      [-6, false, true],
      [11, true, false],
    ],
  );
  assert.equal(run({ empty: 1 }, [15, 0])[1].event.zero, true);
  assert.equal(run({}, [15, 0])[1].hp, null);
});
test("ZZZ profiles at different scales, dark background, gradient and small residuals", () => {
  for (const [profile, [w, h]] of Object.entries({
    zzz: [1920, 1080],
    shot: [965, 579],
    clip: [994, 596],
    classic: [768, 432],
    compact: [1280, 720],
  })) {
    assert.ok(presets[profile]);
    const rows = run({ profile }, [100, 71, 36, 2], w, h, (i) => [
      16,
      160,
      Math.min(i, 150),
    ]);
    for (const [i, expected] of [100, 71, 36].entries())
      assert.ok(Math.abs(rows[i].hp - expected) < 1.5);
    assert.equal(rows[3].hp, null);
  }
});

test("window picker distinguishes duplicate titles and exits after enumeration", async () => {
  const { listWindows } = await import("../plugins/devices/healthbar/index.js");
  const options = [
    { label: "绝区零 · PID 100", value: "#123@100" },
    { label: "绝区零 · PID 200", value: "#321@200" },
  ];
  const rows = await listWindows((file, args, opts, cb) => {
    assert.deepEqual(args, ["--windows"]);
    assert.equal(opts.shell, false);
    cb(null, JSON.stringify({ options }));
  });
  assert.deepEqual(rows.options, options);
  assert.equal(
    parse({ title: "", windowId: rows.options[1].value }).windowId,
    "#321@200",
  );
  assert.throws(() => parse({ windowId: "--raw" }));
  await assert.rejects(
    listWindows((file, args, opts, cb) => cb(null, "invalid")),
  );
  if (process.platform === "win32") {
    const r = spawnSync(
      process.env.BAR_EXE || "target/debug/healthbar.exe",
      ["--windows"],
      { encoding: "utf8", timeout: 5000 },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.ok(Array.isArray(JSON.parse(r.stdout).options));
  }
});

test("16:10 adaptive ROI and on-demand single JPEG use original pixel coordinates", () => {
  const c = parse({});
  const image = Buffer.alloc(2560 * 1600 * 3);
  for (let y = 68; y < 82; y++)
    for (let x = 358; x < 704; x++) image[(y * 2560 + x) * 3 + 1] = 180;
  const r = spawnSync(
    process.env.BAR_EXE || "target/debug/healthbar",
    ["--raw", "2560", "1600", "--preview"],
    {
      input: Buffer.concat([
        Buffer.from(JSON.stringify(c) + "\n"),
        image,
        image,
      ]),
      maxBuffer: 4e6,
    },
  );
  assert.equal(r.status, 0, r.stderr.toString());
  const rows = r.stdout
    .toString()
    .trim()
    .split("\n")
    .map((v) => JSON.parse(v));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].roi, [358, 70, 404, 9]);
  assert.ok(Math.abs(rows[0].hp - 85.8) < 0.3);
  assert.equal(rows[1].preview, 1);
  assert.equal(rows[1].width, 2560);
  assert.equal(Buffer.from(rows[1].jpeg, "base64").readUInt16BE(), 0xffd8);
  assert.equal(rows[2].hp, rows[0].hp);
});
test("admin opt-in, preview isolation and live apply without UAC restart", async () => {
  let p,
    calls = 0;
  const driver = plugin.create({ emit: () => {} }, (file, args) => {
    calls++;
    assert.equal(args[0], "--elevate");
    assert.match(args[1], /^[a-f0-9]{48}$/);
    p = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill() {},
    });
    queueMicrotask(() => p.emit("spawn"));
    return p;
  });
  const request = driver.routes["/plugin/preview/devices/healthbar"];
  assert.throws(request);
  await driver.connect({ privilege: "admin" });
  p.stdin.read();
  p.stdout.write('{"state":"connected"}\n');
  const result = request();
  assert.equal(request(), result);
  assert.equal(p.stdin.read().toString(), "1\n");
  p.stdout.write('{"preview":1,"jpeg":"private","width":2560,"height":1600}\n');
  assert.equal((await result).jpeg, "private");
  assert.ok(!JSON.stringify(driver.status()).includes("private"));
  await driver.connect({ privilege: "admin", profile: "custom", x: 10 });
  assert.equal(calls, 1);
  assert.match(p.stdin.read().toString(), /^update /);
  const aborted = request();
  driver.disconnect();
  await assert.rejects(aborted);
});
test(
  "Windows pipe handshake without elevation",
  { skip: process.platform !== "win32", timeout: 20000 },
  async () => {
    const { spawn } = await import("node:child_process");
    const { randomBytes } = await import("node:crypto");
    const { once } = await import("node:events");
    const child = spawn(
      process.env.BAR_EXE || "target/debug/healthbar.exe",
      ["--test-pipe", randomBytes(24).toString("hex")],
      { windowsHide: true },
    );
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    try {
      const ready = Promise.race([
        once(child.stdout, "data"),
        once(child, "close").then(() => {
          throw Error(errors || "No worker status");
        }),
      ]);
      child.stdin.write(
        JSON.stringify(
          parse({ title: "__nonexistent_capture_window_zzz_test__" }),
        ) + "\n",
      );
      const [buf] = await ready;
      assert.ok(JSON.parse(buf.toString().trim().split("\n")[0]).state);
    } finally {
      child.kill();
    }
  },
);

import { inflateSync } from "node:zlib";
function replayFrames(options, w, h, frames) {
  const cfg = parse(options);
  const r = spawnSync(
    process.env.BAR_EXE || "target/debug/healthbar",
    ["--raw", String(w), String(h)],
    {
      input: Buffer.concat([
        Buffer.from(JSON.stringify(cfg) + "\n"),
        ...frames,
      ]),
    },
  );
  assert.equal(r.status, 0, r.stderr?.toString());
  return r.stdout
    .toString()
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s));
}
test("generic numeric OCR respects ROI, polarity, literal separators and denominator order", () => {
  // Packed 180x42 synthetic monochrome lines (OpenCV Hershey Simplex).
  const masks = {
    "25/100":
      "eJytkzGOgzAQRf/IkaYzewAEV9iSAm32SC4pIsV7M+8F9gxzBJcUURyPgSixXO40xJ/H+I0JwP/VRzM1vhlPzZTbnWNFRVxXwOIEuumqFKXQpQASElxjXm3x+U4pwz2+0CV/vh9WsS8XFsSL+d17OCZ9bKI7BhOWbks7LH2RG4XCwFi2WMxPKHJ/mCFxH/SESWGr9721z0GZihw0EXmeihuTyinMVn9sO6qzCQV2QvsoJHPOphqeyQ96cu9wJiFwNbwoZ2tYB41Z7h3WgHWhcBSzw7Nql/avA7LXNhOqASM+IVxOK9jugLOvtyqX9yJx7A/licQqTNKzd4eykYu6WHTs52FXTuuYvJrm171Skv1PkEKKKmfBCePtCZu1bP6NMeCKl2KPVrlmapspSTPum+lxjFW1PwiqgwcgyHpu",
    "100:25":
      "eJzV0UGOgzAMBdBveaRsELkAInMMFki9UmfHYlQyN3Nv4iNkyaIiNdWUoHCCZgX2k/MxwCceQYi42cMlcpZ3tYfLCA/Ar5jXd5UVeeGsoJx8wTcEJ78B6FzUfXBQ0tHFBI5Du1dpxUiaXMTEUnCjHNsWAxy6grFV1Fr4pgPGP26Awa81/lO7MS8FO7gO3QWYDplbXPEjdFd40r7GDUgbpArLthdLWGHbi3Wup8yYDMcqs23UXoYTJvs8PuMRrzEVdpHiIQZL7zeVjB9i9CyTh/Qg8QUjTXxX6yGwFvz63ZzmLPlxwHOibNPz6vIe7gu0wCnEcNgX+oHnCemyb4c=",
    "0|100":
      "eJy1kz1uwzAMhZ/AQZ2sHkBwrqECQn2ljJ5SFr0YjV5EQC+gMYNhhy6CmEW1BE258fEjwR8JeIg9N1Xippz+CvtC7BgDMBvVrZKQERYMZyMPC7EXt1a/iikx1aTZrwHnbOAxEA9CMgZXdjVgTH7GSO+lM3ChD34RjxxRd7VDSog4uklDP2GnStTQL7i4TzawE/WddIjJwnHzFcYXm2Xd4C7ZZd0Ft9u49hwQc6PnuwY80qR1dqv+G+bUa4c381w3OHkuvYFzr+cWVzRJzJK2c0ccFrzZcx/mDcZaaGUjn3TcJ1BFMCXwf0/0MXDjW10AAG9kmQ==",
    "80-100":
      "eJzVkrFtxDAMRT+jgp20gGGv4cKIV8kIKl0EsIIUt5aALKJswC4uDtbJomPknFvgVBH/P1OfooEnPG5BF2r1Bhcxqmpy4qw+OIduVXnMyMtWkGBeKKeqcpCOY/XhLvG1U1j4Iw21hVBqOUxVtegH2r6jH7RIk9HLk/kMtvqeomX02hm+R9KqgS9WlSdnFIY3gW2xNLMccA+fdrhbuQhnmHL08P/g8SHMUQo85+s9LHwBu1xe4S9cBiwxzjAl8/Ugc4PmyDzAyw5HOmCKbrPOcIPk9em2zrHd4WQ59L8xWhMVthR7nQqLC6KL8Jje6Vt0wCz7uvlu3Stm2eFRkHVs5ED1J8ALcIVR4hnPDd16dJw=",
    "50::100":
      "eJzVkTFuwzAMRb8goFyKaO1gWFfI6MFArpIjeNTUCuiQayno0Gv4CBo1BFZI00arIBcIp0f6+ZuWgBcsv8BHgSNo3hCwNVMVoGhqUuT6WlCLQMFpR3Y4hZJkRbpmRa4JZh7lcUFwiiqPZpas6BAUV9nGg3x4wGy/V1SZexnzZFCUVzP3Fme0ck3cB/coLwRy14LBJPMrkVIOecK0yh06Rh2f6QJak//LvIUarQx7UeNBHv92/hg4S8v86KLNzkD37Adhn8nvu9HIho3Uq5xpQ+CA0Nt0fGOZYmbUcfHIgQcsjz3jfnQz3/HNR9tc9+nGR62yF9zGC0wBJxvgU/Bl6w6Dc3BA",
  };
  const options = {
    reading: "ocr",
    font: "light",
    digits: "custom",
    digitsX: 10,
    digitsY: 0,
    digitsWidth: 90,
    digitsHeight: 100,
    confirm: 1,
  };
  function frame(key) {
    const bits = inflateSync(Buffer.from(masks[key], "base64"));
    const f = Buffer.alloc(200 * 42 * 3);
    for (let i = 0; i < 180 * 42; i++) {
      const start = (Math.floor(i / 180) * 200 + 20 + (i % 180)) * 3;
      if (bits[i >> 3] & (128 >> i % 8)) f.fill(255, start, start + 3);
    }
    return f;
  }
  for (const [key, separator, denominator, hp] of [
    ["25/100", "/", "last", 25],
    ["100:25", ":", "first", 25],
    ["0|100", "|", "last", 0],
    ["80-100", "-", "last", 80],
    ["50::100", "::", "last", 50],
  ]) {
    for (const font of ["light", "dark"]) {
      const f = frame(key);
      const [row] = replayFrames(
        { ...options, separator, denominator, font },
        200,
        42,
        [font === "dark" ? f.map((x) => 255 - x) : f],
      );
      assert.equal(row.hp, hp, key + " " + font);
      assert.deepEqual(row.numbers, [hp, 100]);
    }
  }
  for (const f of [frame("100:25"), Buffer.alloc(200 * 42 * 3)]) {
    assert.equal(
      replayFrames({ ...options, separator: ":" }, 200, 42, [f])[0].hp,
      null,
    );
  }
  for (const changes of [
    { digitsX: 12 },
    { separator: "" },
    { separator: "9" },
    { denominator: "x" },
    { roleIds: "1,1,2" },
  ])
    assert.throws(() => parse({ ...options, ...changes }));
});
test("ZZZ learns stable large portraits, keeps IDs after HUD loss and isolates HP baselines", () => {
  const opts = {
    avatar: "zzz",
    roleIds: "31,42,55",
    faceFrames: 2,
    portrait: "custom",
    portraitX: 0,
    portraitY: 0,
    portraitWidth: 50,
    portraitHeight: 100,
    profile: "custom",
    x: 50,
    y: 0,
    width: 50,
    height: 100,
    confirm: 1,
  };
  const portrait = (id, hp) => {
    const f = Buffer.alloc(200 * 32 * 3);
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 100; x++) {
        const i = (y * 200 + x) * 3;
        if (id && (id === 1 ? x < 50 : id === 2 ? x >= 50 : y < 16))
          f.fill(240, i, i + 3);
        if (x < hp) f[i + 301] = 255;
      }
    return f;
  };
  const a = portrait(1, 80),
    b = portrait(2, 60),
    c = portrait(3, 50);
  const rows = replayFrames(opts, 200, 32, [
    a,
    a,
    c,
    a,
    a,
    b,
    b,
    c,
    c,
    portrait(0, 10),
    c,
    c,
    a,
    a,
    portrait(1, 70),
  ]);
  assert.deepEqual(
    rows.filter((r) => r.previousId).map((r) => [r.previousId, r.characterId]),
    [
      [31, 42],
      [42, 55],
      [55, 31],
    ],
  );
  assert.equal(rows[9].characterId, null);
  assert.deepEqual(
    rows.filter((r) => r.event).map((r) => r.event.deltaHp),
    [-10],
  );
});
test("switch event and readable current values", async () => {
  const events = [];
  const p = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill() {},
  });
  const d = plugin.create({ emit: (event) => events.push(event) }, () => {
    queueMicrotask(() => p.emit("spawn"));
    return p;
  });
  await d.connect({ avatar: "zzz", reading: "ocr" });
  p.stdout.write(
    JSON.stringify({
      size: [100, 100],
      roi: [2, 5, 20, 8],
      characterId: 2,
      previousId: 1,
      numbers: [25, 100],
      hp: 25,
    }) + "\n",
  );
  assert.equal(d.status().characterId, 2);
  assert.equal(d.status().currentHp, 25);
  assert.equal(d.status().maxHp, 100);
  assert.deepEqual(
    events.map((e) => [e.type, e.previousId, e.characterId]),
    [["zzzSwitch", 1, 2]],
  );
  d.disconnect();
});
