use std::{sync::Mutex, time::Duration};
use tauri::{Manager, Emitter, menu::{Menu,MenuItem}, tray::TrayIconBuilder};
use windows_sys::Win32::{
    Foundation::{HWND,RECT,POINT,CloseHandle},
    System::Threading::{OpenProcess,QueryFullProcessImageNameW,PROCESS_QUERY_LIMITED_INFORMATION},
    Graphics::Gdi::{ClientToScreen,MonitorFromWindow,GetMonitorInfoW,MONITORINFO,MONITOR_DEFAULTTONEAREST},
    UI::WindowsAndMessaging::*,
};

#[derive(Default,Clone,Copy)]
pub struct Policy {
    only:bool, pin:bool, position:u8, hidden:bool, ready:bool, settings:bool,
}
#[tauri::command]
pub fn window_policy(state:tauri::State<Mutex<Policy>>,only:bool,pin:bool,position:u8,hidden:bool,settings:bool) {
    *state.lock().unwrap()=Policy{only,pin,position,hidden,settings,ready:true};
}

fn game_window(hwnd:HWND)->bool {
    unsafe {
        let mut pid=0;
        GetWindowThreadProcessId(hwnd,&mut pid);
        if pid==0{return false}
        let process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if process.is_null(){return false}
        let mut buf=[0u16;1024];
        let mut len=buf.len() as u32;
        let ok=QueryFullProcessImageNameW(process,0,buf.as_mut_ptr(),&mut len);
        CloseHandle(process);
        if ok==0{return false}
        let path=String::from_utf16_lossy(&buf[..len as usize]);
        matches!(path.rsplit('\\').next().unwrap_or("").to_ascii_lowercase().as_str(),"osu!.exe"|"osu.exe"|"osu!lazer.exe")
    }
}

fn placement(left:i32,top:i32,w:i32,h:i32,ww:i32,wh:i32,pos:u8)->(i32,i32,i32,i32){
    let ww=ww.min(w);
    let wh=wh.min(h);
    let x=match pos {1=>0,2=>w-ww,_=>(w-ww)/2};
    (left+x,top+(h-wh)/2,ww,wh)
}

pub struct TrayLabels(MenuItem<tauri::Wry>, MenuItem<tauri::Wry>);

#[tauri::command]
pub fn set_tray_language(labels: tauri::State<'_, TrayLabels>, english: bool) -> Result<(), String> {
    labels.0.set_text(if english { "Open settings" } else { "Открыть настройки" }).map_err(|e| e.to_string())?;
    labels.1.set_text(if english { "Quit osu!analyzer" } else { "Закрыть osu!analyzer" }).map_err(|e| e.to_string())
}

pub fn install(app:&mut tauri::App)->tauri::Result<()>{
    let win=app.get_webview_window("main").unwrap();
    let settings=MenuItem::with_id(app,"preferences","Открыть настройки",true,None::<&str>)?;
    let quit=MenuItem::with_id(app,"exit","Закрыть osu!analyzer",true,None::<&str>)?;
    let menu=Menu::with_items(app,&[&settings,&quit])?;
    app.manage(TrayLabels(settings, quit));
    TrayIconBuilder::new().icon(app.default_window_icon().unwrap().clone())
        .tooltip("osu!analyzer").menu(&menu).on_menu_event(|app,event|{
            match event.id().as_ref(){
                "exit"=>app.exit(0),
                "preferences"=>{let _=app.emit("preferences",());},
                _=>{}
            }
        }).build(app)?;
    let handle=app.handle().clone();
    std::thread::spawn(move || {
        let Ok(raw)=win.hwnd() else{return};
        let hwnd=raw.0 as HWND;
        let mut game=std::ptr::null_mut();
        let mut previous=std::ptr::null_mut();
        let mut last=None;
        let mut last_top=false;
        loop {
            std::thread::sleep(Duration::from_millis(120));
            let policy=*handle.state::<Mutex<Policy>>().lock().unwrap();
            if !policy.ready{continue}
            unsafe {
                if IsWindow(hwnd)==0{break}
                let fg=GetForegroundWindow();
                if fg!=previous {
                    previous=fg;
                    if !fg.is_null() && fg!=hwnd && game_window(fg){game=fg}
                }
                let active=!game.is_null() && IsWindow(game)!=0 && IsIconic(game)==0
                    && IsWindowVisible(game)!=0 && (fg==game || fg==hwnd || GetAncestor(fg,GA_ROOTOWNER)==hwnd);
                let attached=policy.only && !policy.settings;
                let visible=!policy.hidden && (!attached || active);
                let top=visible && attached;
                if top!=last_top{
                    SetWindowPos(hwnd,if top {HWND_TOPMOST}else{HWND_NOTOPMOST},0,0,0,0,SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE);
                    last_top=top;
                }
                if !visible{
                    if IsWindowVisible(hwnd)!=0 {ShowWindowAsync(hwnd,SW_HIDE);}
                    last=None;
                    continue
                }
                let mut area=RECT::default();
                if attached {
                    let mut point=POINT::default();
                    if GetClientRect(game,&mut area)==0 || ClientToScreen(game,&mut point)==0 {continue}
                    area.left=point.x;area.top=point.y;area.right+=point.x;area.bottom+=point.y;
                }else{
                    let mut info=MONITORINFO::default();
                    info.cbSize=std::mem::size_of::<MONITORINFO>() as u32;
                    if GetMonitorInfoW(MonitorFromWindow(hwnd,MONITOR_DEFAULTTONEAREST),&mut info)==0 {continue}
                    area=info.rcWork;
                }
                let mut current=RECT::default();
                GetWindowRect(hwnd,&mut current);
                let (w,h)=(area.right-area.left,area.bottom-area.top);
                let bounds=(area.left,area.top,w,h,policy.position,attached);
                if w>0 && h>0 && (last!=Some(bounds)||policy.pin){
                    let rect=placement(area.left,area.top,w,h,current.right-current.left,current.bottom-current.top,policy.position);
                    if (current.left,current.top,current.right-current.left,current.bottom-current.top)!=rect{
                        SetWindowPos(hwnd,std::ptr::null_mut(),rect.0,rect.1,rect.2,rect.3,SWP_NOACTIVATE|SWP_NOZORDER);
                    }
                    last=Some(bounds);
                }
                if IsWindowVisible(hwnd)==0 {
                    let _=win.as_ref().show();
                    ShowWindowAsync(hwnd,SW_SHOWNOACTIVATE);
                }
            }
        }
    });
    Ok(())
}

#[test]
fn aligns_to_game_client(){
    assert_eq!(placement(-1800,25,1600,900,1200,700,0),(-1600,125,1200,700));
    assert_eq!(placement(40,25,1600,900,1200,700,1),(40,125,1200,700));
    assert_eq!(placement(40,25,1600,900,1200,700,2),(440,125,1200,700));
    assert_eq!(placement(30,40,900,600,1200,700,2),(30,40,900,600));
}