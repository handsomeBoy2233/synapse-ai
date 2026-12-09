@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================
echo 当前目录: %cd%
echo ========================================
echo.

echo 正在从远程仓库拉取最新更新...
git pull
if %errorlevel% neq 0 (
    echo.
    echo [错误] 拉取失败！
    echo 常见原因：
    echo   1. 网络连接异常（检查网络或代理）
    echo   2. 本地有未提交的修改与远程文件冲突
    echo.
    pause
    exit /b
)

echo.
echo ========================================
echo 拉取成功！本地文件已是最新版本。
echo ========================================
echo.
pause