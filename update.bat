@echo off
title ALIENBOT - Actualizador
color 0B

set REPO_URL=https://github.com/Sunnyglassess/Alien-Bot.git

echo Buscando actualizaciones de ALIENBOT...
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo Error: Git no esta instalado en el sistema.
    pause
    exit /b 1
)

if exist ".git" (
    git fetch origin main
    git reset --hard origin/main
) else (
    if exist "temp-update" rmdir /s /q "temp-update"
    git clone --depth 1 "%REPO_URL%" temp-update
    if errorlevel 1 (
        echo Error al descargar la actualizacion desde GitHub.
        pause
        exit /b 1
    )
    rmdir /s /q "temp-update\.git"
    robocopy "temp-update" "." /E /NFL /NDL /NJH /NJS /nc /ns /np >nul
    rmdir /s /q "temp-update"
)

echo.
echo ¡ALIENBOT actualizado a la ultima version!
echo.
pause
