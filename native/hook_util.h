#pragma once
#include <windows.h>
#include <cstdint>
#include <cstddef>

namespace rili {

// Installs an absolute (14-byte) inline jump at target -> detour.
// outOriginal receives the trampoline address that runs the copied prologue
// then jumps back to target + copied_bytes.
bool InstallInlineHook(void* target, void* detour, void** outOriginal, char* err, size_t errLen);

// Restores original bytes previously replaced by InstallInlineHook.
bool UninstallInlineHook(void* target);

// Returns instruction length in bytes for a single x64 instruction, or 0 on failure.
// Sets *ripRelative when the instruction contains a RIP-relative memory operand.
int X64InsnLength(const uint8_t* code, size_t maxLen, bool* ripRelative);

// Resolves module base/size and prints "module+0xoffset" into out.
void DescribeAddress(const void* addr, wchar_t* out, size_t outChars);

} // namespace rili
