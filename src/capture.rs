use super::*;
use windows::{
    core::{factory, Interface, Result, BOOL},
    Graphics::{
        Capture::*,
        DirectX::{Direct3D11::IDirect3DDevice, DirectXPixelFormat},
    },
    Win32::{
        Foundation::*,
        Graphics::{
            Direct3D::*,
            Direct3D11::*,
            Dwm::*,
            Dxgi::{Common::*, IDXGIDevice},
            Gdi::ClientToScreen,
        },
        System::WinRT::{Direct3D11::*, Graphics::Capture::IGraphicsCaptureItemInterop, *},
        UI::{HiDpi::*, WindowsAndMessaging::*},
    },
};

unsafe extern "system" fn collect(hwnd: HWND, data: LPARAM) -> BOOL {
    if IsWindowVisible(hwnd).as_bool() {
        let mut buf = [0u16; 512];
        let n = GetWindowTextW(hwnd, &mut buf);
        if n > 0 {
            (*(data.0 as *mut Vec<(HWND, String)>))
                .push((hwnd, String::from_utf16_lossy(&buf[..n as usize])));
        }
    }
    BOOL(1)
}
fn windows_list() -> Vec<(HWND, String)> {
    let mut list = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut list as *mut _ as isize));
    }
    list
}

fn window_id(hwnd: HWND) -> (String, u32) {
    let mut pid = 0;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
    }
    (format!("#{}@{}", hwnd.0 as usize, pid), pid)
}

pub fn print_windows() {
    let options = windows_list()
        .into_iter()
        .map(|(hwnd, name)| {
            let (value, pid) = window_id(hwnd);
            json!({"value":value,"label":format!("{name} · PID {pid} · #{}", hwnd.0 as usize)})
        })
        .collect::<Vec<_>>();
    println!("{}", json!({"options":options}));
}

fn matches(c: &Value, h: HWND, name: &str) -> bool {
    if let Some(selected) = c["windowId"].as_str().filter(|id| !id.is_empty()) {
        return selected == window_id(h).0;
    }
    c["title"]
        .as_str()
        .unwrap()
        .split('|')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .any(|t| {
            if let Some(id) = t.strip_prefix('#') {
                return id.parse::<usize>().ok() == Some(h.0 as usize);
            }
            if c["match"] == "exact" {
                t.eq_ignore_ascii_case(name)
            } else {
                name.to_lowercase().contains(&t.to_lowercase())
            }
        })
}
pub fn run(s: &mut Service, delay: Duration) {
    unsafe {
        RoInitialize(RO_INIT_MULTITHREADED).unwrap();
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        loop {
            let list = windows_list();
            if let Some((h, name)) = list.iter().find(|(h, n)| {
                matches(&s.det.c, *h, n)
                    && !IsIconic(*h).as_bool()
                    && (s.det.c["match"] != "foreground" || GetForegroundWindow() == *h)
            }) {
                println!("{}", json!({"state":format!("正在连接 {name}")}));
                if let Err(e) = session(s, *h, delay) {
                    println!("{}", json!({"state":format!("WGC {e}")}));
                }
            } else {
                println!("{}", json!({"state":"等待目标窗口"}));
            }
            s.det.reset();
            thread::sleep(Duration::from_secs(1));
        }
    }
}
unsafe fn client_area(hwnd: HWND, w: u32, h: u32) -> Result<[u32; 4]> {
    let mut bounds = RECT::default();
    let mut rect = RECT::default();
    let mut origin = POINT::default();
    GetClientRect(hwnd, &mut rect)?;
    ClientToScreen(hwnd, &mut origin).ok()?;
    DwmGetWindowAttribute(
        hwnd,
        DWMWA_EXTENDED_FRAME_BOUNDS,
        &mut bounds as *mut _ as _,
        std::mem::size_of::<RECT>() as u32,
    )?;
    let x = (origin.x - bounds.left).max(0) as u32;
    let y = (origin.y - bounds.top).max(0) as u32;
    Ok([
        x,
        y,
        (rect.right as u32).min(w.saturating_sub(x)),
        (rect.bottom as u32).min(h.saturating_sub(y)),
    ])
}
unsafe fn session(s: &mut Service, hwnd: HWND, delay: Duration) -> Result<()> {
    let interop: IGraphicsCaptureItemInterop = factory::<GraphicsCaptureItem, _>()?;
    let item: GraphicsCaptureItem = interop.CreateForWindow(hwnd)?;
    let (mut dev, mut ctx) = (None, None);
    D3D11CreateDevice(
        None,
        D3D_DRIVER_TYPE_HARDWARE,
        HMODULE::default(),
        D3D11_CREATE_DEVICE_BGRA_SUPPORT,
        None,
        D3D11_SDK_VERSION,
        Some(&mut dev),
        None,
        Some(&mut ctx),
    )?;
    let (dev, ctx) = (dev.unwrap(), ctx.unwrap());
    let device: IDirect3DDevice =
        CreateDirect3D11DeviceFromDXGIDevice(&dev.cast::<IDXGIDevice>()?)?.cast()?;
    let format = DirectXPixelFormat::B8G8R8A8UIntNormalized;
    let size = item.Size()?;
    let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
        &device,
        format,
        s.det.n("buffers") as i32,
        size,
    )?;
    let session = pool.CreateCaptureSession(&item)?;
    let _ = session.SetIsCursorCaptureEnabled(s.det.n("cursor") == 1.);
    session.StartCapture()?;
    let mut staging = None;
    let mut preview = None;
    let mut preview_used = Instant::now();
    let mut last = Instant::now();
    let mut shape = None;
    while IsWindow(Some(hwnd)).as_bool()
        && !IsIconic(hwnd).as_bool()
        && (s.det.c["match"] != "foreground" || GetForegroundWindow() == hwnd)
    {
        let tick = Instant::now();
        if tick.duration_since(last) > Duration::from_secs(3) {
            println!("{}", json!({"state":"采集停滞，重新连接"}));
            break;
        }
        let Ok(frame) = pool.TryGetNextFrame() else {
            thread::sleep(Duration::from_millis(2));
            continue;
        };
        let actual = frame.ContentSize()?;
        if actual != size || actual.Width <= 0 || actual.Height <= 0 {
            break;
        }
        let (w, h) = (size.Width as u32, size.Height as u32);
        let [ox, oy, cw, ch] = if s.det.n("client") == 1. {
            client_area(hwnd, w, h)?
        } else {
            [0, 0, w, h]
        };
        if cw == 0 || ch == 0 {
            break;
        }
        if s.refresh() {
            shape = None;
        }
        let [x, y, rw, rh] = s.det.bounds(cw, ch);
        if shape != Some((cw, ch)) {
            let desc = D3D11_TEXTURE2D_DESC {
                Width: rw,
                Height: rh,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC {
                    Count: 1,
                    Quality: 0,
                },
                Usage: D3D11_USAGE_STAGING,
                CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                ..Default::default()
            };
            dev.CreateTexture2D(&desc, None, Some(&mut staging))?;
            preview = None;
            shape = Some((cw, ch));
            s.det.reset();
        }
        let tex: ID3D11Texture2D = frame
            .Surface()?
            .cast::<IDirect3DDxgiInterfaceAccess>()?
            .GetInterface()?;
        let dst = staging.as_ref().unwrap();
        let region = D3D11_BOX {
            left: ox + x,
            top: oy + y,
            right: ox + x + rw,
            bottom: oy + y + rh,
            front: 0,
            back: 1,
        };
        ctx.CopySubresourceRegion(dst, 0, 0, 0, 0, &tex, 0, Some(&region));
        let mut map = D3D11_MAPPED_SUBRESOURCE::default();
        ctx.Map(dst, 0, D3D11_MAP_READ, 0, Some(&mut map))?;
        let hp = s
            .det
            .analyze(map.pData.cast(), [cw, ch], [x, y], map.RowPitch as i32, 4);
        ctx.Unmap(dst, 0);
        let id = take_request();
        if id != 0 {
            if preview.is_none() {
                let mut desc = D3D11_TEXTURE2D_DESC::default();
                dst.GetDesc(&mut desc);
                desc.Width = cw;
                desc.Height = ch;
                dev.CreateTexture2D(&desc, None, Some(&mut preview))?;
            }
            let full = preview.as_ref().unwrap();
            let bounds = D3D11_BOX {
                left: ox,
                top: oy,
                right: ox + cw,
                bottom: oy + ch,
                front: 0,
                back: 1,
            };
            ctx.CopySubresourceRegion(full, 0, 0, 0, 0, &tex, 0, Some(&bounds));
            ctx.Map(full, 0, D3D11_MAP_READ, 0, Some(&mut map))?;
            send_preview(id, map.pData.cast(), cw, ch, map.RowPitch as i32, 4);
            ctx.Unmap(full, 0);
            preview_used = Instant::now();
        } else if preview.is_some() && preview_used.elapsed() > Duration::from_secs(2) {
            preview = None;
        }
        frame.Close()?;
        last = tick;
        s.sample(hp, [cw, ch], s.clock.elapsed().as_millis() as u64, false);
        thread::sleep(delay.saturating_sub(tick.elapsed()));
    }
    session.Close()?;
    pool.Close()
}
