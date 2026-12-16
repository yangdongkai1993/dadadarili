// rili_hook_x64.dll - injected into explorer.exe.
// Hooks GetTimeFormatEx / GetDateFormatEx and replaces the taskbar clock's
// text (caller inside Taskbar.View.dll) with lines received from the Electron
// app over the named pipe \\.\pipe\riliClock.
#include "hook_util.h"
#include <windows.h>
#include <cstdio>
#include <cwchar>
#include <cstring>
#include <string>

typedef int(WINAPI* PFN_GetTimeFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int);
typedef int(WINAPI* PFN_GetDateFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int, LPCWSTR);

static PFN_GetTimeFormatEx g_origTime = nullptr;
static PFN_GetDateFormatEx g_origDate = nullptr;
static CRITICAL_SECTION g_cs;
static wchar_t g_timeLine[160] = {0};
static wchar_t g_dateLine[320] = {0};
static volatile LONG g_haveTime = 0;
static volatile LONG g_haveDate = 0;
static uintptr_t g_tvBase = 0;
static size_t g_tvSize = 0;
static wchar_t g_logPath[MAX_PATH] = {0};

static void HookLog(const wchar_t* text) {
    if (!g_logPath[0]) return;
    HANDLE h = CreateFileW(g_logPath, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                           OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h == INVALID_HANDLE_VALUE) return;
    int bytes = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
    if (bytes > 1) {
        char* buf = (char*)HeapAlloc(GetProcessHeap(), 0, (SIZE_T)bytes);
        if (buf) {
            WideCharToMultiByte(CP_UTF8, 0, text, -1, buf, bytes, nullptr, nullptr);
            DWORD written = 0;
            WriteFile(h, buf, (DWORD)(bytes - 1), &written, nullptr);
            HeapFree(GetProcessHeap(), 0, buf);
        }
    }
    CloseHandle(h);
}

static void EnsureTaskbarViewRange() {
    if (g_tvBase) return;
    HMODULE mod = GetModuleHandleW(L"Taskbar.View.dll");
    if (!mod) return;
    IMAGE_DOS_HEADER* dos = reinterpret_cast<IMAGE_DOS_HEADER*>(mod);
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) return;
    IMAGE_NT_HEADERS64* nt = reinterpret_cast<IMAGE_NT_HEADERS64*>(reinterpret_cast<uint8_t*>(mod) + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) return;
    g_tvSize = nt->OptionalHeader.SizeOfImage;
    g_tvBase = reinterpret_cast<uintptr_t>(mod);
}

static bool IsTaskbarViewCaller(const void* caller) {
    EnsureTaskbarViewRange();
    if (!g_tvBase) return false;
    uintptr_t a = reinterpret_cast<uintptr_t>(caller);
    return a >= g_tvBase && a < g_tvBase + g_tvSize;
}

static int WriteCustom(wchar_t* buf, int cch, const wchar_t* text) {
    int len = (int)wcslen(text);
    if (cch == 0 || buf == nullptr) return len + 1;
    if (cch < len + 1) return 0;
    memcpy(buf, text, ((size_t)len + 1) * sizeof(wchar_t));
    return len;
}

static bool GetCachedLine(bool timeLine, wchar_t* out, size_t cap) {
    bool ok = false;
    EnterCriticalSection(&g_cs);
    if (timeLine) {
        if (InterlockedCompareExchange(&g_haveTime, 0, 0) && g_timeLine[0]) {
            wcsncpy_s(out, cap, g_timeLine, _TRUNCATE);
            ok = true;
        }
    } else {
        if (InterlockedCompareExchange(&g_haveDate, 0, 0) && g_dateLine[0]) {
            wcsncpy_s(out, cap, g_dateLine, _TRUNCATE);
            ok = true;
        }
    }
    LeaveCriticalSection(&g_cs);
    return ok;
}

static int WINAPI DetourGetTimeFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt,
                                        LPWSTR buf, int cch) {
    const void* caller = _ReturnAddress();
    if (flags == 0 && (fmt == nullptr || fmt[0] == 0) && IsTaskbarViewCaller(caller)) {
        wchar_t line[160];
        if (GetCachedLine(true, line, 160)) return WriteCustom(buf, cch, line);
    }
    return g_origTime(locale, flags, st, fmt, buf, cch);
}

static int WINAPI DetourGetDateFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt,
                                        LPWSTR buf, int cch, LPCWSTR cal) {
    const void* caller = _ReturnAddress();
    const bool shortDate = ((flags & 0x1) != 0) && ((flags & 0x2) == 0);
    if (shortDate && (fmt == nullptr || fmt[0] == 0) && IsTaskbarViewCaller(caller)) {
        wchar_t line[320];
        if (GetCachedLine(false, line, 320)) return WriteCustom(buf, cch, line);
    }
    return g_origDate(locale, flags, st, fmt, buf, cch, cal);
}

static DWORD WINAPI PipeThread(LPVOID) {
    const wchar_t* pipeName = L"\\\\.\\pipe\\riliClock";
    for (;;) {
        HANDLE pipe = CreateFileW(pipeName, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                                  OPEN_EXISTING, 0, nullptr);
        if (pipe == INVALID_HANDLE_VALUE) {
            Sleep(350);
            continue;
        }
        HookLog(L"[pipe] connected\r\n");
        InterlockedExchange(&g_haveTime, 0);
        InterlockedExchange(&g_haveDate, 0);
        std::string acc;
        for (;;) {
            char buf[1024];
            DWORD n = 0;
            if (!ReadFile(pipe, buf, sizeof(buf), &n, nullptr) || n == 0) break;
            acc.append(buf, n);
            size_t pos = 0;
            while ((pos = acc.find('\n')) != std::string::npos) {
                std::string line = acc.substr(0, pos);
                acc.erase(0, pos + 1);
                if (!line.empty() && line.back() == '\r') line.pop_back();
                if (line.empty()) continue;
                const char kind = line[0];
                const std::string payload = line.size() > 1 ? line.substr(1) : std::string();
                wchar_t wide[320];
                wide[0] = 0;
                if (!payload.empty()) {
                    int wlen = MultiByteToWideChar(CP_UTF8, 0, payload.c_str(), (int)payload.size(), wide, 319);
                    if (wlen < 0) wlen = 0;
                    wide[wlen] = 0;
                }
                EnterCriticalSection(&g_cs);
                if (kind == 'T') {
                    wcsncpy_s(g_timeLine, wide, _TRUNCATE);
                    InterlockedExchange(&g_haveTime, wide[0] ? 1 : 0);
                } else if (kind == 'D') {
                    wcsncpy_s(g_dateLine, wide, _TRUNCATE);
                    InterlockedExchange(&g_haveDate, wide[0] ? 1 : 0);
                }
                LeaveCriticalSection(&g_cs);
            }
            if (acc.size() > 4096) acc.clear();
        }
        CloseHandle(pipe);
        InterlockedExchange(&g_haveTime, 0);
        InterlockedExchange(&g_haveDate, 0);
        HookLog(L"[pipe] disconnected\r\n");
    }
    return 0;
}

static DWORD WINAPI InitThread(LPVOID) {
    HMODULE kb = GetModuleHandleW(L"kernelbase.dll");
    void* targetTime = (void*)GetProcAddress(kb, "GetTimeFormatEx");
    void* targetDate = (void*)GetProcAddress(kb, "GetDateFormatEx");
    char err[160] = {0};
    void* origTime = nullptr;
    void* origDate = nullptr;
    wchar_t line[512];

    _snwprintf_s(line, _TRUNCATE, L"[init] pid=%lu time=%p date=%p\r\n", GetCurrentProcessId(), targetTime, targetDate);
    HookLog(line);

    bool ok1 = targetTime && rili::InstallInlineHook(targetTime, (void*)&DetourGetTimeFormatEx, &origTime, err, sizeof(err));
    _snwprintf_s(line, _TRUNCATE, L"[install] time ok=%d err=[%S]\r\n", ok1, err);
    HookLog(line);
    if (ok1) g_origTime = (PFN_GetTimeFormatEx)origTime;

    err[0] = 0;
    bool ok2 = targetDate && rili::InstallInlineHook(targetDate, (void*)&DetourGetDateFormatEx, &origDate, err, sizeof(err));
    _snwprintf_s(line, _TRUNCATE, L"[install] date ok=%d err=[%S]\r\n", ok2, err);
    HookLog(line);
    if (ok2) g_origDate = (PFN_GetDateFormatEx)origDate;

    CreateThread(nullptr, 0, PipeThread, nullptr, 0, nullptr);
    return 0;
}

BOOL WINAPI DllMain(HINSTANCE, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        InitializeCriticalSection(&g_cs);
        wchar_t temp[MAX_PATH];
        if (GetTempPathW(MAX_PATH, temp)) {
            _snwprintf_s(g_logPath, _TRUNCATE, L"%srili_hook.log", temp);
        }
        DisableThreadLibraryCalls(nullptr);
        HANDLE h = CreateThread(nullptr, 0, InitThread, nullptr, 0, nullptr);
        if (h) CloseHandle(h);
    }
    return TRUE;
}

