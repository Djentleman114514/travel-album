#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:4181/"
ready() {
  curl --silent --fail --max-time 2 "$url" | grep -q '川大路二段 · 文稿'
}
if ready; then
  open "$url"
  exit 0
fi
node scripts/scu-writing/server.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..60}; do
  if ready; then
    open "$url"
    echo '填写期间请保持此窗口打开。关闭后可再次双击启动。'
    wait "$pid"
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || exit 1
  sleep 0.25
done
echo "启动失败，请检查 4181 端口。"
exit 1
