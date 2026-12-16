#include <windows.h>
#include <cstdio>

typedef int(WINAPI* PFN_GetTimeFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int);
typedef int(WINAPI* PFN_GetDateFormatEx)(LPCWSTR, DWORD, const SYSTEMTIME*, LPCWSTR, LPWSTR, int, LPCWSTR);

static void dump(const char* name, void* addr) {
    printf("%s @ %p\n", name, addr);
    const unsigned char* p = reinterpret_cast<const unsigned char*>(addr);
    for (int i = 0; i < 32; ++i) {
        printf("%02X ", p[i]);
        if ((i + 1) % 16 == 0) printf("\n");
    }
    printf("\n");
}

int main() {
    HMODULE kb = GetModuleHandleW(L"kernelbase.dll");
    printf("kernelbase=%p\n", kb);
    void* a1 = reinterpret_cast<void*>(GetProcAddress(kb, "GetTimeFormatEx"));
    void* a2 = reinterpret_cast<void*>(GetProcAddress(kb, "GetDateFormatEx"));
    dump("GetTimeFormatEx(kernelbase)", a1);
    dump("GetDateFormatEx(kernelbase)", a2);
    HMODULE k32 = GetModuleHandleW(L"kernel32.dll");
    void* b1 = reinterpret_cast<void*>(GetProcAddress(k32, "GetTimeFormatEx"));
    void* b2 = reinterpret_cast<void*>(GetProcAddress(k32, "GetDateFormatEx"));
    dump("GetTimeFormatEx(kernel32)", b1);
    dump("GetDateFormatEx(kernel32)", b2);
    return 0;
}
