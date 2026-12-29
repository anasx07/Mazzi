#[cfg(target_os = "windows")]
mod imp {
    use std::cell::RefCell;
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        CreateBitmap, CreateDIBSection, DeleteObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, HBITMAP, HDC,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        DefSubclassProc, ITaskbarList3, SetWindowSubclass, TaskbarList, THBF_DISABLED,
        THBF_ENABLED, THB_FLAGS, THB_ICON, THB_TOOLTIP, THBN_CLICKED, THUMBBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, DestroyIcon, RegisterWindowMessageW, HICON, ICONINFO, WM_COMMAND,
    };

    const SUBCLASS_ID: usize = 0x4D5A_5442; // "MZTB"
    const BTN_PREV: u32 = 1001;
    const BTN_PLAY_PAUSE: u32 = 1002;
    const BTN_NEXT: u32 = 1003;

    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    static TASKBAR_CREATED_MSG: OnceLock<u32> = OnceLock::new();

    #[derive(Clone, Copy)]
    struct ThumbIcons {
        prev: HICON,
        play: HICON,
        pause: HICON,
        next: HICON,
    }

    struct TaskbarState {
        list: ITaskbarList3,
        icons: ThumbIcons,
        buttons_added: bool,
        is_playing: bool,
        has_track: bool,
    }

    thread_local! {
        static STATE: RefCell<Option<TaskbarState>> = const { RefCell::new(None) };
    }

    #[derive(Clone, Copy)]
    enum IconKind {
        Prev,
        Play,
        Pause,
        Next,
    }

    /// Distance from point (px, py) to axis-aligned rounded rectangle centered at (cx, cy).
    fn sd_box(px: f32, py: f32, cx: f32, cy: f32, hx: f32, hy: f32) -> f32 {
        let dx = (px - cx).abs() - hx;
        let dy = (py - cy).abs() - hy;
        dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0)
    }

    /// Signed distance from point `p` to line segment `a`–`b`.
    fn sd_segment(px: f32, py: f32, ax: f32, ay: f32, bx: f32, by: f32) -> f32 {
        let pax = px - ax;
        let pay = py - ay;
        let bax = bx - ax;
        let bay = by - ay;
        let h = ((pax * bax + pay * bay) / (bax * bax + bay * bay)).clamp(0.0, 1.0);
        (pax - bax * h).hypot(pay - bay * h)
    }

    /// Signed distance to triangle (negative inside).
    fn sd_triangle(
        px: f32,
        py: f32,
        ax: f32,
        ay: f32,
        bx: f32,
        by: f32,
        cx: f32,
        cy: f32,
    ) -> f32 {
        let d = sd_segment(px, py, ax, ay, bx, by)
            .min(sd_segment(px, py, bx, by, cx, cy))
            .min(sd_segment(px, py, cx, cy, ax, ay));
        let s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        let s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
        let s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
        let has_neg = s1 < 0.0 || s2 < 0.0 || s3 < 0.0;
        let has_pos = s1 > 0.0 || s2 > 0.0 || s3 > 0.0;
        let inside = !(has_neg && has_pos);
        if inside {
            -d
        } else {
            d
        }
    }

    /// Render a crisp, anti-aliased 32x32 white media icon as a Win32 HICON.
    fn create_media_icon(kind: IconKind) -> Result<HICON, String> {
        const SIZE: i32 = 32;
        let mut pixels = vec![0u32; (SIZE * SIZE) as usize];

        for y in 0..SIZE {
            for x in 0..SIZE {
                let px = x as f32 + 0.5;
                let py = y as f32 + 0.5;
                let dist = match kind {
                    IconKind::Play => sd_triangle(px, py, 10.5, 6.5, 10.5, 25.5, 25.5, 16.0),
                    IconKind::Pause => sd_box(px, py, 11.2, 16.0, 2.7, 9.0)
                        .min(sd_box(px, py, 20.8, 16.0, 2.7, 9.0)),
                    IconKind::Prev => sd_box(px, py, 8.2, 16.0, 1.5, 8.8)
                        .min(sd_triangle(px, py, 24.0, 7.2, 24.0, 24.8, 10.5, 16.0)),
                    IconKind::Next => sd_box(px, py, 23.8, 16.0, 1.5, 8.8)
                        .min(sd_triangle(px, py, 8.0, 7.2, 8.0, 24.8, 21.5, 16.0)),
                };
                // Smooth 1.2px anti-aliased edge
                let alpha = (0.6 - dist).clamp(0.0, 1.0);
                if alpha > 0.0 {
                    let a = (alpha * 255.0).round() as u32;
                    // Premultiplied BGRA (white: R=G=B=a)
                    let c = a;
                    pixels[(y * SIZE + x) as usize] = (a << 24) | (c << 16) | (c << 8) | c;
                }
            }
        }

        unsafe {
            let bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: SIZE,
                    biHeight: -SIZE, // top-down DIB
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                bmiColors: [Default::default()],
            };

            let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
            let hbm_color: HBITMAP = CreateDIBSection(
                Some(HDC::default()),
                &bmi,
                DIB_RGB_COLORS,
                &mut bits,
                None,
                0,
            )
            .map_err(|e| format!("CreateDIBSection failed: {e}"))?;

            if bits.is_null() {
                let _ = DeleteObject(hbm_color.into());
                return Err("CreateDIBSection returned null buffer".to_string());
            }

            std::ptr::copy_nonoverlapping(
                pixels.as_ptr() as *const u8,
                bits as *mut u8,
                pixels.len() * 4,
            );

            // Empty 1bpp AND mask (alpha channel in DIB controls transparency)
            let mask_bytes = vec![0u8; (SIZE * SIZE / 8) as usize];
            let hbm_mask: HBITMAP =
                CreateBitmap(SIZE, SIZE, 1, 1, Some(mask_bytes.as_ptr() as *const _));

            let icon_info = ICONINFO {
                fIcon: true.into(),
                xHotspot: 0,
                yHotspot: 0,
                hbmMask: hbm_mask,
                hbmColor: hbm_color,
            };

            let hicon = CreateIconIndirect(&icon_info);
            let _ = DeleteObject(hbm_color.into());
            let _ = DeleteObject(hbm_mask.into());
            let _ = COLORREF(0);
            hicon.map_err(|e| format!("CreateIconIndirect failed: {e}"))
        }
    }

    fn write_tooltip(dst: &mut [u16; 260], text: &str) {
        dst.fill(0);
        for (i, ch) in text.encode_utf16().take(259).enumerate() {
            dst[i] = ch;
        }
    }

    fn build_buttons(icons: &ThumbIcons, is_playing: bool, has_track: bool) -> [THUMBBUTTON; 3] {
        let flags = if has_track {
            THBF_ENABLED
        } else {
            THBF_DISABLED
        };

        let mut prev = THUMBBUTTON {
            dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
            iId: BTN_PREV,
            hIcon: icons.prev,
            dwFlags: flags,
            ..Default::default()
        };
        write_tooltip(&mut prev.szTip, "Previous");

        let mut play_pause = THUMBBUTTON {
            dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
            iId: BTN_PLAY_PAUSE,
            hIcon: if is_playing { icons.pause } else { icons.play },
            dwFlags: flags,
            ..Default::default()
        };
        write_tooltip(
            &mut play_pause.szTip,
            if is_playing { "Pause" } else { "Play" },
        );

        let mut next = THUMBBUTTON {
            dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
            iId: BTN_NEXT,
            hIcon: icons.next,
            dwFlags: flags,
            ..Default::default()
        };
        write_tooltip(&mut next.szTip, "Next");

        [prev, play_pause, next]
    }

    fn apply_buttons(hwnd: HWND, state: &mut TaskbarState) {
        let buttons = build_buttons(&state.icons, state.is_playing, state.has_track);
        unsafe {
            if !state.buttons_added {
                if state.list.ThumbBarAddButtons(hwnd, &buttons).is_ok() {
                    state.buttons_added = true;
                }
            } else {
                let _ = state.list.ThumbBarUpdateButtons(hwnd, &buttons);
            }
        }
    }

    fn create_taskbar_list() -> Option<ITaskbarList3> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let list: ITaskbarList3 =
                CoCreateInstance(&TaskbarList, None, CLSCTX_INPROC_SERVER).ok()?;
            list.HrInit().ok()?;
            Some(list)
        }
    }

    fn get_or_init_state(hwnd: HWND) {
        STATE.with(|cell| {
            let mut slot = cell.borrow_mut();
            if slot.is_none() {
                let Some(list) = create_taskbar_list() else {
                    return;
                };
                let (Ok(prev), Ok(play), Ok(pause), Ok(next)) = (
                    create_media_icon(IconKind::Prev),
                    create_media_icon(IconKind::Play),
                    create_media_icon(IconKind::Pause),
                    create_media_icon(IconKind::Next),
                ) else {
                    return;
                };
                let mut st = TaskbarState {
                    list,
                    icons: ThumbIcons {
                        prev,
                        play,
                        pause,
                        next,
                    },
                    buttons_added: false,
                    is_playing: false,
                    has_track: false,
                };
                apply_buttons(hwnd, &mut st);
                *slot = Some(st);
            } else if let Some(st) = slot.as_mut() {
                // Re-add buttons after Explorer restart
                st.buttons_added = false;
                apply_buttons(hwnd, st);
            }
        });
    }

    unsafe extern "system" fn subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _uid_subclass: usize,
        _dw_ref_data: usize,
    ) -> LRESULT {
        let created_msg = TASKBAR_CREATED_MSG.get().copied().unwrap_or(0);
        if created_msg != 0 && msg == created_msg {
            get_or_init_state(hwnd);
            return DefSubclassProc(hwnd, msg, wparam, lparam);
        }

        if msg == WM_COMMAND {
            let hi = ((wparam.0 >> 16) & 0xFFFF) as u32;
            if hi == THBN_CLICKED {
                let id = (wparam.0 & 0xFFFF) as u32;
                let action = match id {
                    BTN_PREV => Some("prev"),
                    BTN_PLAY_PAUSE => Some("play-pause"),
                    BTN_NEXT => Some("next"),
                    _ => None,
                };
                if let (Some(action), Some(app)) = (action, APP_HANDLE.get()) {
                    let _ = app.emit("mazzi:taskbar-action", action);
                }
                return LRESULT(0);
            }
        }

        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    pub fn init(app: &AppHandle) {
        let _ = APP_HANDLE.set(app.clone());
        let handle = app.clone();

        let _ = app.run_on_main_thread(move || {
            let Some(window) = handle.get_webview_window("main") else {
                return;
            };
            let Ok(raw_hwnd) = window.hwnd() else {
                return;
            };
            let hwnd = HWND(raw_hwnd.0);

            unsafe {
                let wide_msg: Vec<u16> = "TaskbarButtonCreated\0".encode_utf16().collect();
                let msg = RegisterWindowMessageW(windows::core::PCWSTR(wide_msg.as_ptr()));
                let _ = TASKBAR_CREATED_MSG.set(msg);

                let _ = SetWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID, 0);
            }

            get_or_init_state(hwnd);
        });
    }

    pub fn update(app: &AppHandle, is_playing: bool, has_track: bool) {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            let Some(window) = handle.get_webview_window("main") else {
                return;
            };
            let Ok(raw_hwnd) = window.hwnd() else {
                return;
            };
            let hwnd = HWND(raw_hwnd.0);

            STATE.with(|cell| {
                let mut slot = cell.borrow_mut();
                if let Some(st) = slot.as_mut() {
                    if st.is_playing == is_playing && st.has_track == has_track && st.buttons_added
                    {
                        return;
                    }
                    st.is_playing = is_playing;
                    st.has_track = has_track;
                    apply_buttons(hwnd, st);
                } else {
                    drop(slot);
                    get_or_init_state(hwnd);
                    if let Some(st) = cell.borrow_mut().as_mut() {
                        st.is_playing = is_playing;
                        st.has_track = has_track;
                        apply_buttons(hwnd, st);
                    }
                }
            });
        });
    }

    #[allow(dead_code)]
    pub fn cleanup_icons() {
        STATE.with(|cell| {
            if let Some(st) = cell.borrow_mut().take() {
                unsafe {
                    let _ = DestroyIcon(st.icons.prev);
                    let _ = DestroyIcon(st.icons.play);
                    let _ = DestroyIcon(st.icons.pause);
                    let _ = DestroyIcon(st.icons.next);
                }
            }
        });
    }
}

#[cfg(target_os = "windows")]
pub use imp::{cleanup_icons, init, update};

#[cfg(not(target_os = "windows"))]
pub fn init(_app: &tauri::AppHandle) {}

#[cfg(not(target_os = "windows"))]
pub fn update(_app: &tauri::AppHandle, _is_playing: bool, _has_track: bool) {}

#[cfg(not(target_os = "windows"))]
#[allow(dead_code)]
pub fn cleanup_icons() {}
