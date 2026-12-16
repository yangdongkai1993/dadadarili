@echo off
rem Builds rili_hook_x64.dll (injected into explorer.exe) and rili_inject.exe
setlocal
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "VSPATH="
for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSPATH=%%i"
if not defined VSPATH set "VSPATH=%ProgramFiles(x86)%\Microsoft Visual Studio\18\BuildTools"
call "%VSPATH%\VC\Auxiliary\Build\vcvars64.bat" >nul 2>&1
if errorlevel 1 (
  echo vcvars64.bat not found under "%VSPATH%"
  exit /b 1
)
if not exist "%~dp0bin" mkdir "%~dp0bin"
cl /nologo /utf-8 /O2 /MT /LD /Fe:"%~dp0bin\rili_hook_x64.dll" /Fo:"%~dp0bin\\" "%~dp0rili_hook.cpp" "%~dp0hook_util.cpp" /link /IMPLIB:"%~dp0bin\rili_hook_x64.lib"
if errorlevel 1 exit /b 1
cl /nologo /utf-8 /O2 /MT /Fe:"%~dp0bin\rili_inject.exe" /Fo:"%~dp0bin\\" "%~dp0rili_inject.cpp" user32.lib psapi.lib
if errorlevel 1 exit /b 1
echo native build ok
