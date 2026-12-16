// Probe DLL: inject into explorer.exe to log GetTimeFormatEx/GetDateFormatEx
// call patterns (format, locale, caller module+offset, result) for identifying
// which call comes from the taskbar clock. Output: %TEMP%\rili_probe.log
#include "hook_util.h"
#include <windows.h>
#include <cstdio>
#include <cwchar>
#include <cstring>

typedef int(WINAPI* PFN_GetTimeFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int);
typedef int(WINAPI* PFN_GetDateFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int, LPCWSTR);

static PFN_GetTimeFormatEx g_origTime = nullptr;
static PFN_GetDateFormatEx g_origDate = nullptr;

struct ProbeEntry {
    char api[8];
    wchar_t fmt[64];
    wchar_t locale[32];
    wchar_t caller[96];
    wchar_t result[128];
    DWORD flags;
    int count;
    int logged;
};

static ProbeEntry g_entries[200];
static int g_entryCount = 0;
static CRITICAL_SECTION g_cs;
static volatile LONG g_calls = 0;
static wchar_t g_logPath[MAX_PATH];

static void LogLine(const wchar_t* text) {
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

static void RecordCall(const char* api, LPCWSTR locale, DWORD flags, LPCWSTR fmt, const void* caller,
                       LPCWSTR result) {
    LONG n = InterlockedIncrement(&g_calls);
    if (n > 500000) return;
    wchar_t callerText[96];
    rili::DescribeAddress(caller, callerText, 96);
    EnterCriticalSection(&g_cs);
    ProbeEntry* found = nullptr;
    for (int i = 0; i < g_entryCount; ++i) {
        ProbeEntry& e = g_entries[i];
        if (strcmp(e.api, api) == 0 && e.flags == flags &&
            ((fmt && e.fmt[0] && wcscmp(fmt, e.fmt) == 0) || (!fmt && !e.fmt[0])) &&
            ((locale && e.locale[0] && _wcsicmp(locale, e.locale) == 0) || (!locale && !e.locale[0])) &&
            wcscmp(callerText, e.caller) == 0) {
            found = &e;
            break;
        }
    }
    if (found) {
        found->count++;
        if (result && result[0] && found->result[0] && wcscmp(result, found->result) != 0) {
            wcsncpy_s(found->result, result, _TRUNCATE);
        }
    } else if (g_entryCount < 200) {
        ProbeEntry& e = g_entries[g_entryCount++];
        memset(&e, 0, sizeof(e));
        strncpy_s(e.api, api, _TRUNCATE);
        e.flags = flags;
        if (fmt) wcsncpy_s(e.fmt, fmt, _TRUNCATE);
        if (locale) wcsncpy_s(e.locale, locale, _TRUNCATE);
        wcsncpy_s(e.caller, callerText, _TRUNCATE);
        if (result) wcsncpy_s(e.result, result, _TRUNCATE);
        e.count = 1;
    }
    LeaveCriticalSection(&g_cs);
}

static int WINAPI DetourGetTimeFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt,
                                        LPWSTR buf, int cch) {
    const void* caller = _ReturnAddress();
    int r = g_origTime(locale, flags, st, fmt, buf, cch);
    if (r > 0 && buf && cch > 0) RecordCall("time", locale, flags, fmt, caller, buf);
    else RecordCall("time", locale, flags, fmt, caller, nullptr);
    return r;
}

static int WINAPI DetourGetDateFormatEx(LPCWSTR locale, DWORD flags, const SYSTEMTIME* st, LPCWSTR fmt,
                                        LPWSTR buf, int cch, LPCWSTR cal) {
    const void* caller = _ReturnAddress();
    int r = g_origDate(locale, flags, st, fmt, buf, cch, cal);
    if (r > 0 && buf && cch > 0) RecordCall("date", locale, flags, fmt, caller, buf);
    else RecordCall("date", locale, flags, fmt, caller, nullptr);
    return r;
}

static DWORD WINAPI FlushThread(LPVOID) {
    for (;;) {
        Sleep(1200);
        EnterCriticalSection(&g_cs);
        for (int i = 0; i < g_entryCount; ++i) {
            ProbeEntry& e = g_entries[i];
            if (e.count == e.logged) continue;
            int delta = e.count - e.logged;
            e.logged = e.count;
            wchar_t line[640];
            _snwprintf_s(line, _TRUNCATE,
                         L"[%S x%d] fmt=[%s] locale=[%s] flags=0x%lX caller=[%s] result=[%s]\r\n",
                         e.api, delta, e.fmt, e.locale, e.flags, e.caller, e.result);
            LogLine(line);
        }
        LeaveCriticalSection(&g_cs);
    }
}

static DWORD WINAPI InitThread(LPVOID) {
    HMODULE kb = GetModuleHandleW(L"kernelbase.dll");
    void* targetTime = (void*)GetProcAddress(kb, "GetTimeFormatEx");
    void* targetDate = (void*)GetProcAddress(kb, "GetDateFormatEx");
    char err[160] = {0};
    void* origTime = nullptr;
    void* origDate = nullptr;

    wchar_t line[512];
    _snwprintf_s(line, _TRUNCATE, L"[init] pid=%lu timeTarget=%p dateTarget=%p\r\n", GetCurrentProcessId(),
                 targetTime, targetDate);
    LogLine(line);

    bool ok1 = targetTime && rili::InstallInlineHook(targetTime, (void*)&DetourGetTimeFormatEx, &origTime, err, sizeof(err));
    _snwprintf_s(line, _TRUNCATE, L"[install] time ok=%d err=[%S] orig=%p\r\n", ok1, err, origTime);
    LogLine(line);
    if (ok1) g_origTime = (PFN_GetTimeFormatEx)origTime;

    err[0] = 0;
    bool ok2 = targetDate && rili::InstallInlineHook(targetDate, (void*)&DetourGetDateFormatEx, &origDate, err, sizeof(err));
    _snwprintf_s(line, _TRUNCATE, L"[install] date ok=%d err=[%S] orig=%p\r\n", ok2, err, origDate);
    LogLine(line);
    if (ok2) g_origDate = (PFN_GetDateFormatEx)origDate;

    CreateThread(nullptr, 0, FlushThread, nullptr, 0, nullptr);
    return 0;
}

BOOL WINAPI DllMain(HINSTANCE, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        InitializeCriticalSection(&g_cs);
        wchar_t temp[MAX_PATH];
        if (GetTempPathW(MAX_PATH, temp)) {
            _snwprintf_s(g_logPath, _TRUNCATE, L"%srili_probe.log", temp);
        } else {
            wcsncpy_s(g_logPath, L"C:\\Windows\\Temp\\rili_probe.log", _TRUNCATE);
        }
        DisableThreadLibraryCalls(nullptr);
        HANDLE h = CreateThread(nullptr, 0, InitThread, nullptr, 0, nullptr);
        if (h) CloseHandle(h);
    }
    return TRUE;
}

