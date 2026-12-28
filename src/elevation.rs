// The unprivileged launcher only forwards the existing line protocol.
// No window name, user text or configuration is passed to ShellExecute.
use std::{
    fs::{File, OpenOptions},
    io::{self, Read, Write},
    os::windows::{
        fs::OpenOptionsExt,
        io::{AsRawHandle, FromRawHandle, IntoRawHandle, OwnedHandle},
    },
    thread,
};
use windows::{
    core::{w, Error, Result, HSTRING},
    Win32::{
        Foundation::*,
        Storage::FileSystem::*,
        System::{Console::*, Pipes::*, Threading::*},
        UI::Shell::*,
    },
};

fn pipe_name(id: &str, side: &str) -> String {
    format!(r"\\.\pipe\bilizzz-{id}-{side}")
}
unsafe fn create(id: &str, side: &str) -> Result<File> {
    let h = CreateNamedPipeW(
        &HSTRING::from(pipe_name(id, side)),
        PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
        PIPE_REJECT_REMOTE_CLIENTS,
        1,
        65536,
        65536,
        0,
        None,
    );
    if h.is_invalid() {
        return Err(Error::from_win32());
    }
    Ok(File::from_raw_handle(h.0))
}
unsafe fn accept(file: &File, expected: u32) -> Result<()> {
    let pipe = HANDLE(file.as_raw_handle());
    if let Err(err) = ConnectNamedPipe(pipe, None) {
        if err.code() != ERROR_PIPE_CONNECTED.to_hresult() {
            return Err(err);
        }
    }
    let mut pid = 0;
    GetNamedPipeClientProcessId(pipe, &mut pid)?;
    if pid != expected || pid == 0 {
        return Err(Error::from(E_ACCESSDENIED));
    }
    Ok(())
}

unsafe fn proxy(id: &str, test: bool) -> Result<()> {
    let input = create(id, "in")?;
    let output = create(id, "out")?;
    let path = HSTRING::from(std::env::current_exe()?.as_os_str());
    let args = HSTRING::from(format!("--pipe {id}"));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: if test { w!("open") } else { w!("runas") },
        lpFile: windows::core::PCWSTR(path.as_ptr()),
        lpParameters: windows::core::PCWSTR(args.as_ptr()),
        nShow: 0,
        ..Default::default()
    };
    ShellExecuteExW(&mut info)?;
    let pid = GetProcessId(info.hProcess);
    if pid == 0 {
        return Err(Error::from_win32());
    }
    let child = OwnedHandle::from_raw_handle(info.hProcess.0);
    thread::spawn(move || {
        let _ = WaitForSingleObject(HANDLE(child.as_raw_handle()), INFINITE);
        // Also break a pending connect if the child failed during startup.
        thread::sleep(std::time::Duration::from_millis(500));
        std::process::exit(1)
    });
    accept(&input, pid)?;
    accept(&output, pid)?;
    thread::spawn(move || {
        let _ = io::copy(&mut io::stdin().lock(), &mut { input });
    });
    let mut out = io::stdout().lock();
    let mut buf = [0u8; 65536];
    let mut reader = output;
    while let Ok(n) = reader.read(&mut buf) {
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])?;
        out.flush()?;
    }
    Ok(())
}

pub fn setup() -> Result<bool> {
    let mut args = std::env::args().skip(1);
    let mode = args.next().unwrap_or_default();
    if !matches!(mode.as_str(), "--pipe" | "--elevate" | "--test-pipe") {
        return Ok(false);
    }
    let id = args.next().unwrap_or_default();
    if id.len() != 48 || !id.bytes().all(|ch| ch.is_ascii_hexdigit()) {
        return Err(Error::from(E_INVALIDARG));
    }
    unsafe {
        if mode == "--pipe" {
            // Separate handles allow capture output while the command reader blocks.
            let read = OpenOptions::new()
                .read(true)
                .security_qos_flags(0x10000)
                .open(pipe_name(&id, "in"))?;
            let write = OpenOptions::new()
                .write(true)
                .security_qos_flags(0x10000)
                .open(pipe_name(&id, "out"))?;
            SetStdHandle(STD_INPUT_HANDLE, HANDLE(read.into_raw_handle()))?;
            SetStdHandle(STD_OUTPUT_HANDLE, HANDLE(write.into_raw_handle()))?;
            return Ok(false);
        }
        if mode == "--elevate" && IsUserAnAdmin().as_bool() {
            return Ok(false);
        }
        proxy(&id, mode == "--test-pipe")?;
        Ok(true)
    }
}
