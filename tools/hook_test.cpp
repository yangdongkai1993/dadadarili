#include "../native/hook_util.h"
#include <windows.h>
#include <cstdio>
#include <cwchar>

typedef int(WINAPI* PFN_GetTimeFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int);
typedef int(WINAPI* PFN_GetDateFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int, LPCWSTR);

static PFN_GetTimeFormatEx g_origTime = nullptr;
static PFN_GetDateFormatEx g_origDate = nullptr;
static int g_timeHits = 0;
static int g_dateHits = 0;

static int WINAPI DetourGetTimeFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt, LPWSTR buf, int cch) {
    g_timeHits++;
    const wchar_t* text = L"12:34:56 星期三";
    int len = (int)wcslen(text);
    if (cch == 0 || buf == nullptr) return len + 1;
    if (cch < len + 1) return 0;
    wcscpy_s(buf, (size_t)cch, text);
    return len;
}

static int WINAPI DetourGetDateFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt, LPWSTR buf, int cch, LPCWSTR cal) {
    g_dateHits++;
    const wchar_t* text = L"2026-12-16 冬月初八";
    int len = (int)wcslen(text);
    if (cch == 0 || buf == nullptr) return len + 1;
    if (cch < len + 1) return 0;
    wcscpy_s(buf, (size_t)cch, text);
    return len;
}

int main() {
    HMODULE kb = GetModuleHandleW(L"kernelbase.dll");
    void* t = (void*)GetProcAddress(kb, "GetTimeFormatEx");
    void* d = (void*)GetProcAddress(kb, "GetDateFormatEx");
    printf("targets: %p %p\n", t, d);

    SYSTEMTIME st;
    GetLocalTime(&st);
    wchar_t buf[128] = {0};

    int r0 = GetTimeFormatEx(nullptr, 0, &st, L"H:mm:ss", buf, 128);
    wprintf(L"before time: r=%d [%s]\n", r0, buf);
    buf[0] = 0;
    int d0 = GetDateFormatEx(nullptr, 0, &st, L"yyyy/M/d", buf, 128, nullptr);
    wprintf(L"before date: r=%d [%s]\n", d0, buf);

    char err[128] = {0};
    void* orig1 = nullptr;
    void* orig2 = nullptr;
    bool ok1 = rili::InstallInlineHook(t, (void*)&DetourGetTimeFormatEx, &orig1, err, sizeof(err));
    printf("install time hook: %d err=[%s] orig=%p\n", ok1, err, orig1);
    err[0] = 0;
    bool ok2 = rili::InstallInlineHook(d, (void*)&DetourGetDateFormatEx, &orig2, err, sizeof(err));
    printf("install date hook: %d err=[%s] orig=%p\n", ok2, err, orig2);
    g_origTime = (PFN_GetTimeFormatEx)orig1;
    g_origDate = (PFN_GetDateFormatEx)orig2;

    if (ok1 && ok2) {
        buf[0] = 0;
        int r1 = GetTimeFormatEx(nullptr, 0, &st, L"H:mm:ss", buf, 128);
        wprintf(L"after time: r=%d [%s] hits=%d\n", r1, buf, g_timeHits);
        buf[0] = 0;
        int d1 = GetDateFormatEx(nullptr, 0, &st, L"yyyy/M/d", buf, 128, nullptr);
        wprintf(L"after date: r=%d [%s] hits=%d\n", d1, buf, g_dateHits);

        buf[0] = 0;
        int r2 = g_origTime(nullptr, 0, &st, L"H:mm:ss", buf, 128);
        wprintf(L"trampoline time: r=%d [%s]\n", r2, buf);
        buf[0] = 0;
        int d2 = g_origDate(nullptr, 0, &st, L"yyyy/M/d", buf, 128, nullptr);
        wprintf(L"trampoline date: r=%d [%s]\n", d2, buf);
    }

    printf("uninstall: %d %d\n", rili::UninstallInlineHook(t), rili::UninstallInlineHook(d));
    buf[0] = 0;
    int r3 = GetTimeFormatEx(nullptr, 0, &st, L"H:mm:ss", buf, 128);
    wprintf(L"restored time: r=%d [%s] hits=%d\n", r3, buf, g_timeHits);
    return 0;
}
