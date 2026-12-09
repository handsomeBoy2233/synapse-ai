@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ========================================
echo 当前目录: %cd%
echo ========================================
echo.

echo [1/3] 正在添加全部修改的文件...
git add -A

git diff --cached --quiet
if %errorlevel%==0 (
    echo.
    echo 没有检测到任何文件变动，无需上传。
    echo.
    pause
    exit /b
)

echo.
echo [2/3] 正在提交更改...
git commit -m "auto update %date% %time%"
if %errorlevel% neq 0 (
    echo.
    echo [错误] 提交失败，请检查上方报错信息。
    pause
    exit /b
)

echo.
echo [3/3] 正在推送到远程仓库...
git push
if %errorlevel% neq 0 (
    echo.
    echo [错误] 推送失败！可能是网络问题，或者远程有新提交。
    pause
    exit /b
)

echo.
echo ========================================
echo 上传成功！Cloudflare 通常会在 1~2 分钟内自动部署生效。
echo ========================================
echo.
pause