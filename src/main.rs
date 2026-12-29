#[cfg(windows)]
mod capture;
mod detector;
#[cfg(windows)]
mod elevation;
mod hud;
use base64::{engine::general_purpose::STANDARD, Engine};
use detector::Detector;
use std::sync::atomic::{AtomicU64, Ordering};
static UPDATE: std::sync::Mutex<Option<Value>> = std::sync::Mutex::new(None);
static REQUEST: AtomicU64 = AtomicU64::new(0);
fn take_request() -> u64 {
    REQUEST.swap(0, Ordering::Relaxed)
}
unsafe fn send_preview(id: u64, ptr: *const u8, w: u32, h: u32, stride: i32, channels: i32) {
    let mut data = std::ptr::null();
    let len = snapshot(ptr, w as i32, h as i32, stride, channels, &mut data);
    if len == 0 {
        println!("{}", json!({"preview":id,"error":"预览编码失败"}));
        return;
    }
    let jpeg = STANDARD.encode(std::slice::from_raw_parts(data, len));
    println!(r#"{{"preview":{id},"width":{w},"height":{h},"jpeg":"{jpeg}"}}"#);
}

use serde_json::{json, Value};
use std::{
    io::{self, BufRead, Read},
    thread,
    time::{Duration, Instant},
};

extern "C" {
    fn snapshot(
        ptr: *const u8,
        w: i32,
        h: i32,
        stride: i32,
        channels: i32,
        out: *mut *const u8,
    ) -> usize;
    fn camera(
        index: i32,
        width: i32,
        height: i32,
        fps: i32,
        ptr: *mut *mut u8,
        w: *mut i32,
        h: *mut i32,
        stride: *mut i32,
    ) -> i32;
}
struct Service {
    det: Detector,
    clock: Instant,
    next: u64,
    frames: u64,
    period: u64,
}
impl Service {
    fn refresh(&mut self) -> bool {
        if let Some(config) = UPDATE.lock().unwrap().take() {
            let mut new = Detector::new(config);
            if ["avatar", "portrait", "ids", "faceDistance", "faceFrames"]
                .iter()
                .all(|k| self.det.c[*k] == new.c[*k])
            {
                new.hud = std::mem::take(&mut self.det.hud);
            }
            self.det = new;
            self.next = 0;
            return true;
        }
        false
    }
    fn sample(&mut self, hp: Option<f64>, size: [u32; 2], ms: u64, replay: bool) {
        let event = self.det.update(hp, ms);
        self.frames += 1;
        if replay || ms >= self.next || event.is_some() || self.det.hud.switched.is_some() {
            let rate = 1000 * self.frames / (ms - self.period + 1);
            println!(
                "{}",
                json!({"characterId":self.det.hud.active,"previousId":self.det.hud.switched,"numbers":self.det.hud.numbers,"hp":hp,"event":event,"ms":ms,"size":size,"roi":self.det.roi(size[0],size[1]),"rate":rate})
            );
            if ms >= self.next {
                self.next = ms + 300;
                self.period = ms;
                self.frames = 0
            }
        }
    }
    unsafe fn bgr(&mut self, ptr: *const u8, w: u32, h: u32, stride: i32, ms: u64, replay: bool) {
        let value = self.det.analyze(ptr, [w, h], [0, 0], stride, 3);
        self.sample(value, [w, h], ms, replay);
        let id = take_request();
        if id != 0 {
            send_preview(id, ptr, w, h, stride, 3)
        }
    }
    fn obs(&mut self, delay: Duration) {
        let (mut p, mut w, mut h, mut stride) = (std::ptr::null_mut(), 0, 0, 0);
        loop {
            self.refresh();
            let t = Instant::now();
            unsafe {
                if camera(
                    self.det.n("camera") as i32,
                    self.det.c["size"][0].as_i64().unwrap() as i32,
                    self.det.c["size"][1].as_i64().unwrap() as i32,
                    self.det.n("fps") as i32,
                    &mut p,
                    &mut w,
                    &mut h,
                    &mut stride,
                ) == 0
                {
                    println!("{}", json!({"state":"DirectShow 无画面，正在重试"}));
                    self.det.reset();
                    thread::sleep(Duration::from_secs(1));
                    continue;
                }
                self.bgr(
                    p,
                    w as u32,
                    h as u32,
                    stride,
                    self.clock.elapsed().as_millis() as u64,
                    false,
                )
            }
            thread::sleep(delay.saturating_sub(t.elapsed()))
        }
    }
}
fn main() {
    #[cfg(windows)]
    match elevation::setup() {
        Ok(true) => return,
        Ok(false) => {}
        Err(e) => {
            eprintln!("管理员授权已取消或启动失败 {e}");
            std::process::exit(1)
        }
    }
    #[cfg(windows)]
    if std::env::args().nth(1).as_deref() == Some("--windows") {
        capture::print_windows();
        return;
    }
    let mut input = io::stdin().lock();
    let mut line = String::new();
    input.read_line(&mut line).unwrap();
    let c: Value = serde_json::from_str(&line).unwrap();
    let delay = Duration::from_secs_f64(1. / c["fps"].as_f64().unwrap());
    let mut s = Service {
        det: Detector::new(c),
        clock: Instant::now(),
        next: 0,
        frames: 0,
        period: 0,
    };
    // Deterministic offline test mode. Only accessible via command-line arguments.
    let args: Vec<_> = std::env::args().collect();
    if args.get(1).is_some_and(|a| a == "--raw") {
        let w: u32 = args[2].parse().unwrap();
        let h: u32 = args[3].parse().unwrap();
        assert!((1..=16384).contains(&w) && (1..=16384).contains(&h));
        let mut buf = vec![0; (w * h * 3) as usize];
        if args.get(4).is_some_and(|v| v == "--preview") {
            REQUEST.store(1, Ordering::Relaxed)
        }
        let mut frame = 0;
        while input.read_exact(&mut buf).is_ok() {
            unsafe {
                s.bgr(
                    buf.as_ptr(),
                    w,
                    h,
                    (w * 3) as i32,
                    frame * 1000 / s.det.n("fps") as u64,
                    true,
                )
            }
            frame += 1;
        }
        return;
    }
    drop(input);
    thread::spawn(|| {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            if let Some(json) = line.strip_prefix("update ") {
                if let Ok(next) = serde_json::from_str(json) {
                    *UPDATE.lock().unwrap() = Some(next);
                }
            } else if let Ok(id) = line.parse::<u64>() {
                REQUEST.store(id, Ordering::Relaxed);
            }
        }
        std::process::exit(0)
    });
    // Avoid a 15.6 ms system tick rounding every short polling sleep up.
    #[cfg(windows)]
    unsafe {
        windows::Win32::Media::timeBeginPeriod(1);
    }
    if s.det.c["source"] == "obs" {
        s.obs(delay);
        return;
    }
    #[cfg(windows)]
    capture::run(&mut s, delay);
    #[cfg(not(windows))]
    panic!("Windows required");
}
