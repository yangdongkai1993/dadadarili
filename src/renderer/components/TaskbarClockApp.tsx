/**
 * 任务栏时钟的透明点击层（不显示任何文字/提示）：
 * 文字由原生 hook 让系统任务栏自己渲染，这里只负责接收点击事件：
 * 左键 = 显示/隐藏桌面挂件，Ctrl+左键 = 模拟点击系统原生时钟（打开系统日历/通知）。
 */
export default function TaskbarClockApp(): JSX.Element {
  return (
    <div
      className="taskbar-click-layer"
      onClick={(event) => {
        if (event.ctrlKey) window.api.taskbarSystemClick()
        else window.api.toggleWidget()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        window.api.showTaskbarMenu()
      }}
    />
  )
}
