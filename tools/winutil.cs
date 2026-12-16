using System;
using System.Runtime.InteropServices;
using Microsoft.Win32;

internal static class WinUtil
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, string lParam, uint flags, uint timeout, out IntPtr result);

    [DllImport("user32.dll")]
    private static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string cls, string title);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr child, string cls, string title);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr h, out RECT rect);

    private struct RECT
    {
        public int L, T, R, B;
    }

    private const string IntlKey = @"Control Panel\International";

    private static void BroadcastIntl()
    {
        IntPtr result;
        // 优先定向通知任务栏（响应快），再通知桌面窗口；避免 HWND_BROADCAST 被卡住的窗口拖慢
        IntPtr tray = FindWindow("Shell_TrayWnd", null);
        if (tray != IntPtr.Zero)
        {
            SendMessageTimeout(tray, 0x1A, IntPtr.Zero, "intl", 0x2, 300, out result);
        }
        IntPtr secondary = FindWindow("Shell_SecondaryTrayWnd", null);
        if (secondary != IntPtr.Zero)
        {
            SendMessageTimeout(secondary, 0x1A, IntPtr.Zero, "intl", 0x2, 300, out result);
        }
        IntPtr progman = FindWindow("Progman", null);
        if (progman != IntPtr.Zero)
        {
            SendMessageTimeout(progman, 0x1A, IntPtr.Zero, "intl", 0x2, 300, out result);
        }
    }

    private static int Main(string[] args)
    {
        if (args.Length == 0)
        {
            return 2;
        }
        switch (args[0])
        {
            case "read-shortdate":
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(IntlKey))
                {
                    Console.WriteLine(key == null ? "" : (key.GetValue("sShortDate") as string ?? ""));
                }
                return 0;

            case "set-shortdate":
                if (args.Length < 2)
                {
                    return 2;
                }
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(IntlKey, true))
                {
                    if (key == null)
                    {
                        return 1;
                    }
                    key.SetValue("sShortDate", args[1], RegistryValueKind.String);
                }
                BroadcastIntl();
                return 0;

            case "broadcast-intl":
                BroadcastIntl();
                return 0;

            case "mouse-click":
                mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
                System.Threading.Thread.Sleep(70);
                mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
                return 0;

            case "tray-rect":
                {
                    IntPtr tray = FindWindow("Shell_TrayWnd", null);
                    if (tray == IntPtr.Zero)
                    {
                        return 1;
                    }
                    IntPtr notify = FindWindowEx(tray, IntPtr.Zero, "TrayNotifyWnd", null);
                    if (notify == IntPtr.Zero)
                    {
                        return 1;
                    }
                    RECT rect;
                    if (!GetWindowRect(notify, out rect))
                    {
                        return 1;
                    }
                    Console.WriteLine(rect.L + " " + rect.T + " " + (rect.R - rect.L) + " " + (rect.B - rect.T));
                    return 0;
                }

            default:
                return 2;
        }
    }
}
