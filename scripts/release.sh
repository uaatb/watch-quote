#!/usr/bin/env bash
# 一条命令发布新版本：版本号+1 → 打包 → 上传 GitHub Release → 提交并推送
# 用法：bash scripts/release.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${GH_TOKEN:-}" ]; then
  # 依次尝试：gh 登录态 → 应用更新令牌文件
  if gh auth status >/dev/null 2>&1; then
    export GH_TOKEN="$(gh auth token)"
  elif [ -f "$APPDATA/手表维修报价/update-token.txt" ]; then
    export GH_TOKEN="$(cat "$APPDATA/手表维修报价/update-token.txt")"
  else
    echo "错误：找不到 GitHub 令牌（环境变量 GH_TOKEN 或 %APPDATA%\\手表维修报价\\update-token.txt）" >&2
    exit 1
  fi
fi

# 1. 版本号 +1（只改 package.json，提交放在发布后）
npm version patch --no-git-tag-version
VERSION=$(node -p "require('./package.json').version")
echo "==> 打包并上传 v$VERSION ..."

# 2. 打包并上传（electron-builder 上传 exe / blockmap / latest.yml 到 GitHub Releases 草稿）
npm run dist -- --publish always

# 3. 草稿转正式（正式后客户端才能检测到）
gh release edit "v$VERSION" --draft=false --repo uaatb/watch-quote

# 4. 提交版本号变更并打标签推送
git add -A
git diff --cached --quiet || git commit -m "release: v$VERSION"
git tag "v$VERSION" 2>/dev/null || true
git push origin main --tags

echo "==> v$VERSION 发布完成，客户端下次启动时将自动检测到更新"
