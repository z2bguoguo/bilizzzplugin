use crate::detector::Detector;
use std::ffi::CString;
type Rect = [u32; 4];
type Face = [i16; 96];
#[derive(Default)]
pub struct Hud {
    known: Vec<Face>,
    candidate: Option<(Face, u32)>,
    pub active: Option<u32>,
    last: Option<u32>,
    pub switched: Option<u32>,
    maximum: Option<u32>,
    pub numbers: Option<[u32; 2]>,
}
extern "C" {
    fn read_numbers(
        data: *const u8,
        w: i32,
        h: i32,
        stride: i32,
        channels: i32,
        style: i32,
        cutoff: i32,
        scale: f64,
        sep: *const i8,
        out: *mut u8,
    ) -> i32;
}
fn parse_number_pair(text: &str, separator: &str, reverse: bool) -> Option<[u32; 2]> {
    let (a, b) = text.split_once(separator)?;
    let integer = |s: &str| {
        if s.bytes().all(|v| v.is_ascii_digit()) && (s == "0" || !s.starts_with('0')) {
            s.parse::<u32>().ok()
        } else {
            None
        }
    };
    let (a, b) = (integer(a)?, integer(b)?);
    let (n, d) = if reverse { (b, a) } else { (a, b) };
    (d > 0 && n <= d).then_some([n, d])
}

struct Patch {
    ptr: *const u8,
    w: u32,
    h: u32,
    stride: i32,
    channels: i32,
}
impl Patch {
    // Only sample 32 cells of the large portrait. Reject flat backgrounds and fades.
    unsafe fn face(&self) -> Option<Face> {
        if self.w < 16 || self.h < 8 {
            return None;
        }
        let mut grid = [0; 96];
        for j in 0..16 {
            for i in 0..32 {
                let y = (2 * j + 1) * self.h / 32;
                let x = (2 * i + 1) * self.w / 64;
                let offset =
                    y as usize * self.stride as usize + x as usize * self.channels as usize;
                let idx = 3 * ((j / 4) * 8 + i / 4) as usize;
                for c in 0..3 {
                    grid[idx + c] += *self.ptr.add(offset + c) as i16;
                }
            }
        }
        for x in &mut grid {
            *x /= 16;
        }
        let mut light = 0;
        let mut dark = 0;
        for rgb in grid.chunks_exact(3) {
            let l = rgb.iter().sum::<i16>() / 3;
            light += i32::from(l > 196);
            dark += i32::from(l < 153);
        }
        (light >= 2 && dark >= 2).then_some(grid)
    }
}
fn distance(a: &Face, b: &Face) -> u32 {
    a.iter()
        .zip(b)
        .map(|(x, y)| x.abs_diff(*y) as u32)
        .sum::<u32>()
        / 96
}
impl Hud {
    fn track(&mut self, f: Option<Face>, threshold: u32, frames: u32, ids: &[u32; 3]) {
        self.switched = None;
        let Some(face) = f else {
            self.candidate = None;
            self.active = None;
            return;
        };
        let count = match &self.candidate {
            Some((prev, n)) if distance(prev, &face) <= threshold => n.saturating_add(1),
            _ => 1,
        };
        self.candidate = Some((face, count));
        let closest = self
            .known
            .iter()
            .enumerate()
            .map(|(i, p)| (distance(p, &face), i))
            .min();
        let slot = match closest {
            Some((dist, i)) if dist <= threshold => Some(i),
            _ if self.known.len() < 3 && count >= frames => {
                self.known.push(face);
                Some(self.known.len() - 1)
            }
            _ => None,
        };
        self.active = slot.filter(|_| count >= frames).map(|i| ids[i]);
        if let Some(id) = self.active {
            if let Some(old) = self.last.replace(id).filter(|&old| old != id) {
                self.switched = Some(old)
            }
        }
    }
}
impl Detector {
    fn region(&self, key: &str, w: u32, h: u32) -> Rect {
        let cfg = &self.c[key];
        let vals = if cfg["auto"] == true && (w as f64 / h as f64 - 1.6).abs() < 0.015 {
            &cfg["wide"]
        } else {
            &cfg["box"]
        };
        let scale = |i: usize, d: u32| (vals[i].as_f64().unwrap() * d as f64 / 100.).round() as u32;
        let (x, y) = (scale(0, w).min(w - 1), scale(1, h).min(h - 1));
        [
            x,
            y,
            scale(2, w).clamp(1, w - x),
            scale(3, h).clamp(1, h - y),
        ]
    }
    pub fn roi(&self, w: u32, h: u32) -> Rect {
        if self.c["reading"] == "ocr" {
            self.region("digits", w, h)
        } else {
            self.bar(w, h)
        }
    }
    pub fn bounds(&self, w: u32, h: u32) -> Rect {
        let [x, y, r, b] = self.roi(w, h);
        if self.c["avatar"] != "zzz" {
            return [x, y, r, b];
        }
        let [u, v, p, q] = self.region("portrait", w, h);
        [
            x.min(u),
            y.min(v),
            (x + r).max(u + p) - x.min(u),
            (y + b).max(v + q) - y.min(v),
        ]
    }
    // Input covers at least bounds(w,h). Both patches borrow this frame only.
    pub unsafe fn analyze(
        &mut self,
        ptr: *const u8,
        [w, h]: [u32; 2],
        origin: [u32; 2],
        stride: i32,
        channels: i32,
    ) -> Option<f64> {
        let patch = |[x, y, w, h]: Rect| Patch {
            ptr: ptr.add(
                (y - origin[1]) as usize * stride as usize
                    + (x - origin[0]) as usize * channels as usize,
            ),
            w,
            h,
            stride,
            channels,
        };
        self.hud.numbers = None;
        if self.c["avatar"] == "zzz" {
            let f = patch(self.region("portrait", w, h)).face();
            let ids = std::array::from_fn(|i| self.c["ids"][i].as_u64().unwrap() as u32);
            self.hud.track(
                f,
                self.n("faceDistance") as u32,
                self.n("faceFrames") as u32,
                &ids,
            );
            if self.hud.active.is_none() || self.hud.switched.is_some() {
                self.reset()
            }
            self.hud.active?;
        }
        let p = patch(self.roi(w, h));
        if self.c["reading"] != "ocr" {
            return self.measure(p.ptr, p.w, p.h, stride, channels);
        }
        let sep = self.c["separator"].as_str()?;
        let cs = CString::new(sep).ok()?;
        let style = match self.c["font"].as_str()? {
            "zzz" => 2,
            "dark" => 1,
            _ => 0,
        };
        let mut out = [0u8; 24];
        let len = read_numbers(
            p.ptr,
            p.w as i32,
            p.h as i32,
            stride,
            channels,
            style,
            self.n("cutoff") as i32,
            if self.c["digits"]["auto"] == true {
                w as f64 / 1920.
            } else {
                0.
            },
            cs.as_ptr(),
            out.as_mut_ptr(),
        );
        let text = std::str::from_utf8(&out[..len as usize]).ok()?;
        let [n, d] = parse_number_pair(text, sep, self.c["denominator"] == "first")?;
        if self.hud.maximum.replace(d).is_some_and(|old| old != d) {
            self.reset();
        }
        self.hud.numbers = Some([n, d]);
        Some((1000. * n as f64 / d as f64).round() / 10.)
    }
}
#[test]
fn ratios() {
    assert_eq!(
        parse_number_pair("250::1000", "::", false),
        Some([250, 1000])
    );
    assert_eq!(parse_number_pair("1000|0", "|", true), Some([0, 1000]));
    for t in [
        "5/0",
        "20/10",
        "1/2/3",
        "/50",
        "-1/5",
        "9|10",
        "4294967296/1",
    ] {
        assert!(parse_number_pair(t, "/", false).is_none())
    }
}
