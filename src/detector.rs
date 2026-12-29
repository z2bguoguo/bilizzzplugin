use serde_json::{json, Value};
extern "C" {
    fn project(
        ptr: *const u8,
        w: i32,
        h: i32,
        stride: i32,
        channels: i32,
        ranges: *const u8,
        count: i32,
        vertical: i32,
        out: *mut u8,
    ) -> i32;
}
pub struct Detector {
    pub hud: crate::hud::Hud,
    pub c: Value,
    ranges: Vec<u8>,
    line: Vec<u8>,
    base: Option<f64>,
    last: Option<u64>,
    pending: i8,
    samples: Vec<f64>,
    fired: [Option<u64>; 2],
}
impl Detector {
    pub fn new(c: Value) -> Self {
        let ranges = c["ranges"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|v| v.as_array().unwrap())
            .map(|x| x.as_u64().unwrap() as u8)
            .collect();
        Self {
            c,
            ranges,
            hud: Default::default(),
            line: vec![],
            base: None,
            last: None,
            pending: 0,
            samples: vec![],
            fired: [None; 2],
        }
    }
    pub fn n(&self, k: &str) -> f64 {
        self.c[k].as_f64().unwrap()
    }
    pub fn bar(&self, w: u32, h: u32) -> [u32; 4] {
        let alt = self.c["aspectBox"]
            .as_object()
            .filter(|_| (w as f64 / h as f64 - 1.6).abs() < 0.015);
        let scale = |k: &str, d: u32| {
            let pct = alt
                .and_then(|b| b.get(k))
                .and_then(Value::as_f64)
                .unwrap_or_else(|| self.n(k));
            (pct * d as f64 / 100.).round() as u32
        };
        let x = scale("x", w).min(w - 1);
        let y = scale("y", h).min(h - 1);
        [
            x,
            y,
            scale("width", w).clamp(1, w - x),
            scale("height", h).clamp(1, h - y),
        ]
    }
    // Caller supplies a valid BGR(A) rectangle for the duration of project().
    pub unsafe fn measure(
        &mut self,
        ptr: *const u8,
        w: u32,
        h: u32,
        stride: i32,
        channels: i32,
    ) -> Option<f64> {
        let dir = self.c["direction"].as_str()?;
        let vertical = matches!(dir, "up" | "down");
        let len = if vertical { h } else { w } as usize;
        if len < 4 || self.ranges.is_empty() || self.ranges.len() % 6 != 0 {
            return None;
        }
        self.line.resize(len, 0);
        if project(
            ptr,
            w as i32,
            h as i32,
            stride,
            channels,
            self.ranges.as_ptr(),
            (self.ranges.len() / 6) as i32,
            vertical as i32,
            self.line.as_mut_ptr(),
        ) == 0
        {
            return None;
        }
        if matches!(dir, "up" | "left") {
            self.line.reverse()
        }
        self.read_line()
    }
    fn read_line(&self) -> Option<f64> {
        let len = self.line.len() as f64;
        let cutoff = self.n("cover") * 2.55;
        let start = (self.n("start") * len / 100.).round() as usize;
        let gap = (self.n("gap") * len / 100.).round() as usize;
        let (mut end, mut hits) = (0, 0);
        for (i, &v) in self.line.iter().enumerate() {
            if v as f64 >= cutoff {
                end = i + 1;
                hits += 1
            } else if (end == 0 && i >= start) || (end > 0 && i - end >= gap) {
                break;
            }
        }
        if end == 0 {
            return (self.n("empty") == 1. && self.line.iter().all(|&v| (v as f64) < cutoff))
                .then_some(0.);
        }
        if (end as f64) * 100. < self.n("minimum") * len
            || ((hits * 100) as f64) < self.n("density") * end as f64
        {
            return None;
        }
        Some((1000. * end as f64 / len).round() / 10.)
    }
    pub fn reset(&mut self) {
        self.base = None;
        self.samples.clear();
        self.last = None;
        self.fired = [None; 2]
    }
    pub fn update(&mut self, value: Option<f64>, ms: u64) -> Option<Value> {
        if self
            .last
            .is_some_and(|t| ms - t >= self.n("timeout") as u64)
        {
            self.reset()
        }
        let Some(hp) = value else {
            self.samples.clear();
            return None;
        };
        self.last = Some(ms);
        let delta = hp - self.base.unwrap_or(hp);
        let sign = if self.base.is_none() || delta.abs() > self.n("jump") {
            0
        } else if delta.abs() + 1e-8 < self.n("threshold") {
            self.samples.clear();
            return None;
        } else if delta > 0. {
            1
        } else {
            -1
        };
        if sign != self.pending {
            self.samples.clear();
            self.pending = sign;
        }
        self.samples.push(hp);
        if self.samples.len() < self.n("confirm") as usize {
            return None;
        }
        self.samples.sort_by(f64::total_cmp);
        let now = self.samples[self.samples.len() / 2];
        self.samples.clear();
        let old = self.base.replace(now)?;
        if sign == 0 {
            return None;
        }
        let idx = (sign > 0) as usize;
        let low = old > self.n("low") && now <= self.n("low");
        let zero = old > 0. && now == 0.;
        let send = self.fired[idx].is_none_or(|t| ms - t >= self.n("cooldown") as u64);
        if !send && !low && !zero {
            return None;
        }
        if send {
            self.fired[idx] = Some(ms)
        }
        Some(
            json!({"hp":now,"previousHp":old,"deltaHp":((now-old)*10.).round()/10.,"low":low,"zero":zero,"send":send,"stampMs":ms}),
        )
    }
}
