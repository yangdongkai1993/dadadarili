#include "hook_util.h"
#include <tlhelp32.h>
#include <cstdio>
#include <cstring>
#include <vector>

namespace rili {

static int ModRmLength(const uint8_t* p, size_t avail, bool addr67, bool* ripRel) {
    if (avail < 1) return 0;
    uint8_t m = p[0];
    int len = 1;
    int mod = (m >> 6) & 3;
    int rm = m & 7;
    if (mod == 3) return len;
    if (rm == 4) {
        if (avail < 2) return 0;
        uint8_t sib = p[1];
        len++;
        int base = sib & 7;
        if (mod == 0 && base == 5) len += 4;
    } else if (mod == 0 && rm == 5) {
        len += 4;
        if (!addr67 && ripRel) *ripRel = true;
    }
    if (mod == 1) len += 1;
    else if (mod == 2) len += 4;
    return len;
}

int X64InsnLength(const uint8_t* code, size_t maxLen, bool* ripRelative) {
    if (ripRelative) *ripRelative = false;
    size_t i = 0;
    bool rexW = false;
    int opSize = 4;
    bool addr67 = false;
    bool rip = false;
    if (maxLen < 1) return 0;
    for (;;) {
        if (i >= maxLen) return 0;
        uint8_t b = code[i];
        if (b == 0x66) { opSize = 2; i++; continue; }
        if (b == 0x67) { addr67 = true; i++; continue; }
        if (b >= 0x40 && b <= 0x4F) { if (b & 8) rexW = true; i++; continue; }
        if (b == 0xF0 || b == 0xF2 || b == 0xF3 || b == 0x2E || b == 0x36 || b == 0x3E ||
            b == 0x26 || b == 0x64 || b == 0x65) { i++; continue; }
        break;
    }
    if (i >= maxLen) return 0;
    const uint8_t op = code[i++];
    auto imm = [&](size_t n) -> bool { if (i + n > maxLen) return false; i += n; return true; };
    auto modrm = [&]() -> int {
        int l = ModRmLength(code + i, maxLen - i, addr67, &rip);
        if (l <= 0) return 0;
        i += l;
        return l;
    };
    auto done = [&]() -> int { if (ripRelative) *ripRelative = rip; return (int)i; };

    if (op == 0x0F) {
        if (i >= maxLen) return 0;
        uint8_t op2 = code[i++];
        if (op2 >= 0x80 && op2 <= 0x8F) { if (!imm(4)) return 0; return done(); }
        if (op2 == 0x05 || op2 == 0x0B || op2 == 0x31 || op2 == 0x77 || op2 == 0xA2 || op2 == 0xAA) {
            return done();
        }
        if (op2 == 0x38 || op2 == 0x3A) {
            if (i >= maxLen) return 0;
            i++;
            if (modrm() <= 0) return 0;
            if (op2 == 0x3A) { if (!imm(1)) return 0; }
            return done();
        }
        if (modrm() <= 0) return 0;
        if (op2 == 0xBA || (op2 >= 0x70 && op2 <= 0x73) || op2 == 0xA4 || op2 == 0xAC || op2 == 0xC2 ||
            op2 == 0xC4 || op2 == 0xC5 || op2 == 0xC6) {
            if (!imm(1)) return 0;
        }
        return done();
    }
    if (op >= 0x50 && op <= 0x5F) return done();
    if (op >= 0x90 && op <= 0x9F) {
        if (op == 0x9A) return 0;
        return done();
    }
    if (op >= 0xB0 && op <= 0xB7) { if (!imm(1)) return 0; return done(); }
    if (op >= 0xB8 && op <= 0xBF) {
        size_t n = rexW ? 8 : (opSize == 2 ? 2 : 4);
        if (!imm(n)) return 0;
        return done();
    }
    if (op == 0xC3 || op == 0xCB || op == 0xC9 || op == 0xCC || op == 0xF4 || op == 0xF5 ||
        (op >= 0xF8 && op <= 0xFD) || (op >= 0xA4 && op <= 0xA7) || (op >= 0xAA && op <= 0xAF)) {
        return done();
    }
    if (op == 0x68) { if (!imm(opSize == 2 ? 2 : 4)) return 0; return done(); }
    if (op == 0x6A) { if (!imm(1)) return 0; return done(); }
    if (op == 0xC2 || op == 0xCA) { if (!imm(2)) return 0; return done(); }
    if (op == 0xCD || op == 0xD4 || op == 0xD5) { if (!imm(1)) return 0; return done(); }
    if (op == 0xE8 || op == 0xE9) { if (!imm(4)) return 0; return done(); }
    if ((op >= 0xE0 && op <= 0xE3) || op == 0xEB) { if (!imm(1)) return 0; return done(); }
    if (op >= 0xA0 && op <= 0xA3) { if (!imm(addr67 ? 4 : 8)) return 0; return done(); }
    if (op >= 0x04 && op <= 0x3F) {
        int low = op & 7;
        if (low <= 3) { if (modrm() <= 0) return 0; return done(); }
        if (low == 4) { if (!imm(1)) return 0; return done(); }
        if (low == 5) { if (!imm(opSize == 2 ? 2 : 4)) return 0; return done(); }
        return 0;
    }
    if (op == 0x63 || (op >= 0x84 && op <= 0x8F)) {
        if (modrm() <= 0) return 0;
        return done();
    }
    if (op == 0x80 || op == 0x82 || op == 0x83) { if (modrm() <= 0) return 0; if (!imm(1)) return 0; return done(); }
    if (op == 0x81 || op == 0x69) { if (modrm() <= 0) return 0; if (!imm(opSize == 2 ? 2 : 4)) return 0; return done(); }
    if (op == 0x6B) { if (modrm() <= 0) return 0; if (!imm(1)) return 0; return done(); }
    if (op >= 0xD0 && op <= 0xD3) { if (modrm() <= 0) return 0; return done(); }
    if (op >= 0xD8 && op <= 0xDF) { if (modrm() <= 0) return 0; return done(); }
    if (op == 0xF6 || op == 0xF7) {
        if (i >= maxLen) return 0;
        uint8_t reg = (code[i] >> 3) & 7;
        if (modrm() <= 0) return 0;
        if (reg == 0 || reg == 1) {
            if (!imm(op == 0xF6 ? 1 : (opSize == 2 ? 2 : 4))) return 0;
        }
        return done();
    }
    if (op == 0xC0 || op == 0xC1 || op == 0xC6) { if (modrm() <= 0) return 0; if (!imm(1)) return 0; return done(); }
    if (op == 0xC7) { if (modrm() <= 0) return 0; if (!imm(opSize == 2 ? 2 : 4)) return 0; return done(); }
    if (op == 0xFE || op == 0xFF || op == 0x8F) { if (modrm() <= 0) return 0; return done(); }
    return 0;
}

struct PatchedEntry {
    void* target;
    uint8_t saved[32];
    size_t savedLen;
};

static std::vector<PatchedEntry> g_patched;

static void SuspendOtherThreads(std::vector<HANDLE>& handles) {
    DWORD pid = GetCurrentProcessId();
    DWORD tid = GetCurrentThreadId();
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
    if (snap == INVALID_HANDLE_VALUE) return;
    THREADENTRY32 te;
    te.dwSize = sizeof(te);
    if (Thread32First(snap, &te)) {
        do {
            if (te.th32OwnerProcessID == pid && te.th32ThreadID != tid) {
                HANDLE h = OpenThread(THREAD_SUSPEND_RESUME, FALSE, te.th32ThreadID);
                if (h) {
                    if (SuspendThread(h) != (DWORD)-1) handles.push_back(h);
                    else CloseHandle(h);
                }
            }
        } while (Thread32Next(snap, &te));
    }
    CloseHandle(snap);
}

static void ResumeThreads(std::vector<HANDLE>& handles) {
    for (HANDLE h : handles) {
        ResumeThread(h);
        CloseHandle(h);
    }
    handles.clear();
}

bool InstallInlineHook(void* target, void* detour, void** outOriginal, char* err, size_t errLen) {
    if (!target || !detour || !outOriginal) {
        if (err) strncpy_s(err, errLen, "invalid args", _TRUNCATE);
        return false;
    }
    uint8_t* t = reinterpret_cast<uint8_t*>(target);
    const size_t need = 14;
    size_t copied = 0;
    while (copied < need) {
        bool rip = false;
        int len = X64InsnLength(t + copied, 32 - copied, &rip);
        if (len <= 0) {
            if (err) _snprintf_s(err, errLen, _TRUNCATE, "decode failed at +%zu", copied);
            return false;
        }
        if (rip) {
            if (err) _snprintf_s(err, errLen, _TRUNCATE, "rip-relative insn at +%zu unsupported", copied);
            return false;
        }
        copied += (size_t)len;
        if (copied > 24) {
            if (err) _snprintf_s(err, errLen, _TRUNCATE, "too many prologue bytes");
            return false;
        }
    }

    uint8_t* tramp = reinterpret_cast<uint8_t*>(
        VirtualAlloc(nullptr, copied + 32, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
    if (!tramp) {
        if (err) _snprintf_s(err, errLen, _TRUNCATE, "VirtualAlloc failed %lu", GetLastError());
        return false;
    }
    memcpy(tramp, t, copied);
    uint8_t* jmpBack = tramp + copied;
    jmpBack[0] = 0xFF;
    jmpBack[1] = 0x25;
    jmpBack[2] = jmpBack[3] = jmpBack[4] = jmpBack[5] = 0x00;
    uint64_t backAddr = reinterpret_cast<uint64_t>(t + copied);
    memcpy(jmpBack + 6, &backAddr, 8);
    FlushInstructionCache(GetCurrentProcess(), tramp, copied + 14);

    uint8_t patch[32];
    memset(patch, 0x90, sizeof(patch));
    patch[0] = 0xFF;
    patch[1] = 0x25;
    patch[2] = patch[3] = patch[4] = patch[5] = 0x00;
    uint64_t detourAddr = reinterpret_cast<uint64_t>(detour);
    memcpy(patch + 6, &detourAddr, 8);

    std::vector<HANDLE> suspended;
    SuspendOtherThreads(suspended);
    DWORD oldProt = 0;
    if (!VirtualProtect(t, copied, PAGE_EXECUTE_READWRITE, &oldProt)) {
        ResumeThreads(suspended);
        VirtualFree(tramp, 0, MEM_RELEASE);
        if (err) _snprintf_s(err, errLen, _TRUNCATE, "VirtualProtect failed %lu", GetLastError());
        return false;
    }
    memcpy(t, patch, copied);
    VirtualProtect(t, copied, oldProt, &oldProt);
    FlushInstructionCache(GetCurrentProcess(), t, copied);
    ResumeThreads(suspended);

    PatchedEntry entry;
    entry.target = target;
    entry.savedLen = copied;
    memset(entry.saved, 0, sizeof(entry.saved));
    memcpy(entry.saved, tramp, copied);
    g_patched.push_back(entry);

    *outOriginal = tramp;
    return true;
}

bool UninstallInlineHook(void* target) {
    for (size_t idx = 0; idx < g_patched.size(); ++idx) {
        if (g_patched[idx].target != target) continue;
        PatchedEntry entry = g_patched[idx];
        DWORD oldProt = 0;
        if (!VirtualProtect(target, entry.savedLen, PAGE_EXECUTE_READWRITE, &oldProt)) return false;
        memcpy(target, entry.saved, entry.savedLen);
        VirtualProtect(target, entry.savedLen, oldProt, &oldProt);
        FlushInstructionCache(GetCurrentProcess(), target, entry.savedLen);
        g_patched.erase(g_patched.begin() + idx);
        return true;
    }
    return false;
}

void DescribeAddress(const void* addr, wchar_t* out, size_t outChars) {
    if (!out || outChars == 0) return;
    out[0] = 0;
    HMODULE mod = nullptr;
    if (GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                           reinterpret_cast<LPCWSTR>(addr), &mod) && mod) {
        wchar_t path[MAX_PATH];
        if (GetModuleFileNameW(mod, path, MAX_PATH)) {
            const wchar_t* name = wcsrchr(path, L'\\');
            name = name ? name + 1 : path;
            uintptr_t off = reinterpret_cast<uintptr_t>(addr) - reinterpret_cast<uintptr_t>(mod);
            _snwprintf_s(out, outChars, _TRUNCATE, L"%s+0x%llX", name, (unsigned long long)off);
            return;
        }
    }
    _snwprintf_s(out, outChars, _TRUNCATE, L"%p", addr);
}

} // namespace rili

