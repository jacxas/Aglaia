@echo off
:: AGLAIA OS — Build helper para compilar Rust con entorno MSVC
:: Esto configura el entorno de Visual Studio antes de compilar.

echo [AGLAIA] Configurando entorno MSVC...
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvarsall.bat" x64 >nul 2>&1

echo [AGLAIA] Compilando backend Rust...
cd /d "%~dp0src-tauri"
cargo check %*

echo [AGLAIA] Done. Exit code: %ERRORLEVEL%
