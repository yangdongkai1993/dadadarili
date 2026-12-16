# 哒哒哒日历（Windows 11 桌面日历）

哒哒哒日历是一款 Windows 11 桌面日历软件（Electron + React + TypeScript），无主窗口、无托盘图标，启动后直接显示桌面挂件与任务栏时钟。

## 功能特性

- **桌面挂件**：无边框透明卡片，可拖动、可置顶、可锁定（锁定后鼠标穿透）、三档尺寸（小/中/大）。
  - 挂件背景支持自定义颜色与透明度；日历网格支持开关、颜色、亮度（颜色项均带“恢复默认”按钮）。
  - 点击某一天会弹出位于挂件左侧的日期详情卡片（空间不足时显示在右侧），再次点击同一天收起卡片；详情卡片与挂件处于同一显示层级，不会被其他桌面窗口遮挡；切换月份/回到今天/点击桌面或其他应用会自动关闭详情卡片和挂件。
  - 底部按钮：置顶、锁定/解锁、设置；鼠标滚轮上下切换月份。
- **日期详情卡片**：显示公历/农历、星期、生肖、干支、节日/节气、休/班角标、宜忌、冲煞、值神、建除、星宿、纳音、彭祖百忌，底部居中显示版权信息。
- **黄历与农历**：完全离线由 `lunar-javascript` 算法及内置数据计算，不调用任何远程 API；农历、节气、宜忌等常规可靠范围为 1900–2100 年。
- **法定节假日与调休（休/班角标）**：
  - 内置 `lunar-javascript` 节假日数据（当前版本覆盖 2001–2027 年）；
  - 设置 →「节假日调休」可点击 **更新调休信息**，联网拉取当前年及后两年的最新节假日/调休数据（数据源：`chinese-days` 按年 JSON，jsDelivr / unpkg / fastly 多镜像自动回退）；
  - 更新成功提示“已更新XXXX年节假日调休信息”（按实际获取到的最新年份，例如当前提示“已更新2027年节假日调休信息”，明年发布 2028 年数据后会自动提示“已更新2028年节假日调休信息”）；
  - 更新后立即广播到挂件、详情卡片和设置窗口，自动清空缓存刷新“休/班”角标，无需重启；
  - 数据缓存于 `<用户数据目录>/holidays.json`，断网或失败时保留旧缓存并回退内置数据。
- **独立设置窗口**：无边框可拖动窗口，包含北京时间同步、节假日调休、任务栏时钟、桌面挂件、日历网格、常规设置，底部居中显示版权信息。
- **北京时间同步**（默认启动时同步一次，之后按设定间隔自动同步）：
  - **同步北京时间** 按钮：通过 UDP NTP 并行向多个服务器对时，只更新软件内显示时间（桌面挂件、详情卡片、任务栏时钟），不需要管理员权限、不会卡顿；
  - **同步系统时间** 按钮：将 Windows 系统时间修改为当前软件显示时间，需要管理员权限（UAC）。提权脚本在执行瞬间按“本机时间 + 偏差”换算目标时间，等待 UAC 授权期间不会造成系统时间变旧；
  - 同步结果显示“已同步 · 偏差 ±xxms · 延迟 xxms · 服务器”，并显示系统时间校准记录/失败原因。
- **任务栏时钟**（原生注入方案，类似优效日历）：
  - 注入 `rili_hook_x64.dll` 到 `explorer.exe`，hook `GetTimeFormatEx` / `GetDateFormatEx`，只替换 `Taskbar.View.dll` 的任务栏时钟调用返回值，文字由系统任务栏自行渲染，不修改系统时间格式；
  - 主进程通过命名管道 `\\.\pipe\riliClock` 每秒推送时间/日期文本，关闭任务栏时钟或断开时 DLL 自动失活并恢复系统原生时钟；
  - 透明点击层覆盖时钟位置：**左键**显示/隐藏桌面挂件；**Ctrl+左键**等价于点击系统原生时钟（打开系统日历/通知面板）；**右键**弹出菜单：设置、桌面挂件、挂件置顶、锁定挂件（鼠标穿透）、任务栏时钟、同步北京时间、同步系统时间、开机自启、退出；
  - 模板占位符：`{HH}` `{H}` `{mm}` `{m}` `{ss}` `{s}` `{week}` `{weekShort}` `{festival}` `{YYYY}` `{YY}` `{MM}` `{M}` `{DD}` `{D}` `{lunar}` `{lunarMonth}` `{lunarDay}` `{ganzhi}` `{shengxiao}`；换行表示任务栏第二行；`{festival}` 取当天主要节日或节气。
  - 默认样式：`{HH}:{mm}:{ss} {week} {festival}` 换行 `{YY}/{MM}/{DD} {lunar}`（可在设置中恢复默认）；时钟位置由 `scripts/clock-rect.ps1`（UI Automation）定位，仅用于对齐透明点击层。
- **版权**：设置窗口与日期详情卡片底部居中显示“哒哒哒日历 / 联系作者：81561868@qq.com”。

## 运行与打包

```powershell
# 安装依赖（已配置 npmmirror 镜像，见 .npmrc）
npm install

# 开发模式
npm run dev

# 类型检查
npm run typecheck

# 构建前端/主进程产物到 out/
npm run build

# 打包 Windows 安装包 + 便携版（产物在 release/）
npm run build:win

# 仅生成解包目录（release/win-unpacked/dadadaCalendar.exe）
npm run build:dir
```

打包产物：

- `release/dadadaCalendar-0.1.0-Setup.exe`（NSIS 安装包，可选安装目录、创建桌面/开始菜单快捷方式，快捷方式名“哒哒哒日历”）
- `release/dadadaCalendar-0.1.0-Portable.exe`（便携版）

如网络较慢，可在打包前设置镜像环境变量：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
npm run build:win
```

> 当前安装包未配置代码签名证书，Windows 可能提示“未知发布者 / SmartScreen”，选择“更多信息 → 仍要运行”即可。

## 使用说明

- **启动**：应用启动后默认显示桌面挂件（无主窗口），并在任务栏右下角接管时钟显示。
- **切换到设置**：点击挂件底部“设置”或右键任务栏时钟选择“设置…”；设置窗口内所有修改立即生效并自动保存。
- **退出**：右键任务栏时钟 →“退出”。
- **挂件锁定**：锁定后鼠标穿透挂件，可在设置或右键任务栏菜单中选择“锁定挂件（鼠标穿透）”解锁；焦点移出挂件/详情卡片/设置窗口时会自动隐藏挂件（锁定状态除外）。
- **详情卡片**：点击挂件任意日期弹出详情；再次点击同一天收起；点击其他日期切换内容。
- **同步**：
  - 设置 →「北京时间同步」→「同步北京时间」：仅刷新软件内时间，速度快、无 UAC；
  - 设置 →「北京时间同步」→「同步系统时间」：把系统时间改成当前软件显示时间，会弹出 UAC 授权，等待授权期间已做时间补偿；
  - 右键任务栏菜单同样提供“同步北京时间”和“同步系统时间”。
- **更新节假日调休**：设置 →「节假日调休」→「更新调休信息」，联网成功后挂件和详情卡片中的休/班角标自动刷新。

## 数据与文件位置

- 设置保存为 `<用户数据目录>/settings.json`（Windows 下通常是 `%APPDATA%\dadada-calendar\settings.json`）。
- 节假日调休缓存保存为 `<用户数据目录>/holidays.json`（Windows 下通常是 `%APPDATA%\dadada-calendar\holidays.json`）。
- 应用图标在 `build/`。
- 农历/黄历/节气数据由 `lunar-javascript` 离线算法生成；内置节假日数据覆盖 2001–2027 年，可通过设置页联网更新扩展。
- `scripts/set-time.ps1` 接收“标准时间 − 本机时间”的毫秒偏差，在提权脚本执行瞬间计算目标时间并调用 `Set-Date`。

## 项目结构

```
src/
├─ shared/           共享类型、IPC 通道、默认设置、日历/农历/黄历工具
├─ main/             主进程：窗口管理、右键菜单、设置存储、任务栏时钟（原生注入/点击层）、节假日同步、NTP 对时
├─ preload/          contextBridge 暴露安全的 window.api
└─ renderer/         React 界面（桌面挂件 / 详情卡片 / 设置窗口 / 任务栏点击层）
scripts/
├─ clock-rect.ps1    用 UI Automation 定位任务栏时钟（透明点击层对齐用）
├─ set-time.ps1      UAC 提权按偏差校准系统时间
├─ make-icons.ps1    生成 PNG 图标
└─ make-ico.mjs      打包多尺寸 icon.ico
native/
├─ rili_hook.cpp     注入 explorer 的任务栏时钟 hook DLL 源码
├─ hook_util.cpp/.h  精简 x64 inline hook 引擎
├─ rili_inject.cpp   注入宿主程序源码
└─ build.bat         用 Visual Studio Build Tools 编译（npm run build:native）
tools/
├─ winutil.cs        预编译系统小工具（鼠标点击、任务栏区域测量等）
├─ hook_test.cpp     hook 引擎自测
└─ dump_api.cpp      API 序言探测
```

> 原生 DLL 未签名，部分杀毒软件可能对注入 explorer 的行为告警，需要本机放行；任务栏时钟内部沿用 `rili_hook_x64.dll` / `\\.\pipe\riliClock` 命名。任务栏时钟依赖 Windows 11 的 `Taskbar.View.dll` 调用路径，系统大版本更新后若失效需要重新适配过滤条件。

## 开发自检

设置环境变量 `RILI_SELFTEST=1` 启动时，程序会在约 10 秒后自动截取挂件、任务栏时钟等截图并导出 `state.json`，然后退出（用于自动化验证，不影响正常使用）。
