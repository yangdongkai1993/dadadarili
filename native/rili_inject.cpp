// rili_inject.exe <dllPath> [--force] | --check <dllName>
// Injects the DLL into the shell explorer.exe of the current session.
#include <windows.h>
#include <tlhelp32.h>
#include <psapi.h>
#include <cstdio>
#include <cwchar>

#pragma comment(lib, "psapi.lib")

static DWORD FindExplorerPid() {
    DWORD shellPid = 0;
    HWND shell = GetShellWindow();
    if (shell) {
        DWORD pid = 0;
        GetWindowThreadProcessId(shell, &pid);
        if (pid) shellPid = pid;
    }
    if (shellPid) return shellPid;

    DWORD mySession = 0;
    ProcessIdToSessionId(GetCurrentProcessId(), &mySession);
    DWORD fallback = 0;
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap != INVALID_HANDLE_VALUE) {
        PROCESSENTRY32W pe;
        pe.dwSize = sizeof(pe);
        if (Process32FirstW(snap, &pe)) {
            do {
                if (_wcsicmp(pe.szExeFile, L"explorer.exe") == 0) {
                    DWORD sid = 0;
                    if (ProcessIdToSessionId(pe.th32ProcessID, &sid) && sid == mySession) {
                        fallback = pe.th32ProcessID;
                        break;
                    }
                    if (!fallback) fallback = pe.th32ProcessID;
                }
            } while (Process32NextW(snap, &pe));
        }
        CloseHandle(snap);
    }
    return fallback;
}

static DWORD FindRemoteThreadPid(DWORD pid) { return pid; }

static bool IsModuleLoaded(DWORD pid, const wchar_t* dllName) {
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
    if (snap == INVALID_HANDLE_VALUE) return false;
    bool loaded = false;
    MODULEENTRY32W me;
    me.dwSize = sizeof(me);
    if (Module32FirstW(snap, &me)) {
        do {
            const wchar_t* base = wcsrchr(me.szModule, L'\\');
            base = base ? base + 1 : me.szModule;
            if (_wcsicmp(base, dllName) == 0) {
                loaded = true;
                break;
            }
        } while (Module32NextW(snap, &me));
    }
    CloseHandle(snap);
    return loaded;
}

int wmain(int argc, wchar_t** argv) {
    if (argc < 2) {
        wprintf(L"usage: rili_inject.exe <dllPath> [--force] | --check <dllName>\n");
        return 2;
    }
    if (wcscmp(argv[1], L"--check") == 0) {
        if (argc < 3) return 2;
        DWORD pid = FindExplorerPid();
        if (!pid) { wprintf(L"NO_EXPLORER\n"); return 1; }
        bool loaded = IsModuleLoaded(pid, argv[2]);
        wprintf(L"%s pid=%lu\n", loaded ? L"LOADED" : L"NOT_LOADED", pid);
        return loaded ? 0 : 1;
    }

    const wchar_t* dllPath = argv[1];
    bool force = argc >= 3 && wcscmp(argv[2], L"--force") == 0;
    DWORD pid = FindExplorerPid();
    if (!pid) {
        fwprintf(stderr, L"explorer.exe not found\n");
        return 1;
    }
    const wchar_t* base = wcsrchr(dllPath, L'\\');
    base = base ? base + 1 : dllPath;
    if (!force && IsModuleLoaded(pid, base)) {
        wprintf(L"ALREADY pid=%lu module=%ls\n", pid, base);
        return 0;
    }

    HANDLE proc = OpenProcess(PROCESS_CREATE_THREAD | PROCESS_QUERY_INFORMATION | PROCESS_VM_OPERATION |
                                  PROCESS_VM_WRITE | PROCESS_VM_READ,
                              FALSE, pid);
    if (!proc) {
        fwprintf(stderr, L"OpenProcess(pid=%lu) failed err=%lu\n", pid, GetLastError());
        return 1;
    }

    size_t pathBytes = (wcslen(dllPath) + 1) * sizeof(wchar_t);
    void* remote = VirtualAllocEx(proc, nullptr, pathBytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!remote) {
        fwprintf(stderr, L"VirtualAllocEx failed err=%lu\n", GetLastError());
        CloseHandle(proc);
        return 1;
    }
    if (!WriteProcessMemory(proc, remote, dllPath, pathBytes, nullptr)) {
        fwprintf(stderr, L"WriteProcessMemory failed err=%lu\n", GetLastError());
        VirtualFreeEx(proc, remote, 0, MEM_RELEASE);
        CloseHandle(proc);
        return 1;
    }

    HMODULE k32 = GetModuleHandleW(L"kernel32.dll");
    FARPROC loadLib = GetProcAddress(k32, "LoadLibraryW");
    if (!loadLib) {
        fwprintf(stderr, L"GetProcAddress(LoadLibraryW) failed\n");
        VirtualFreeEx(proc, remote, 0, MEM_RELEASE);
        CloseHandle(proc);
        return 1;
    }

    HANDLE rt = CreateRemoteThread(proc, nullptr, 0, reinterpret_cast<LPTHREAD_START_ROUTINE>(loadLib), remote, 0, nullptr);
    if (!rt) {
        fwprintf(stderr, L"CreateRemoteThread failed err=%lu\n", GetLastError());
        VirtualFreeEx(proc, remote, 0, MEM_RELEASE);
        CloseHandle(proc);
        return 1;
    }
    DWORD wait = WaitForSingleObject(rt, 8000);
    DWORD exitCode = 0;
    GetExitCodeThread(rt, &exitCode);
    CloseHandle(rt);
    VirtualFreeEx(proc, remote, 0, MEM_RELEASE);
    CloseHandle(proc);

    if (wait != WAIT_OBJECT_0) {
        fwprintf(stderr, L"remote thread timeout\n");
        return 1;
    }
    if (!exitCode) {
        fwprintf(stderr, L"LoadLibraryW failed in target process\n");
        return 1;
    }
    wprintf(L"OK pid=%lu moduleBase=0x%lX\n", pid, exitCode);
    return 0;
}
