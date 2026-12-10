#!/usr/bin/env bash
# 上线后自检：抓线上页面，把内联脚本抽出来做语法检查（模板字符串里的转义很容易吃掉 \ 导致前端整段挂掉）
set -euo pipefail
HOST=${1:-snapdoc.cove778.com}
TMP=$(mktemp -d)
curl -s "https://$HOST/" -o "$TMP/page.html"
python3 - "$TMP" <<'PY'
import re, sys, pathlib
tmp = pathlib.Path(sys.argv[1])
h = tmp.joinpath('page.html').read_text(encoding='utf-8')
m = re.search(r'<script>\s*(var drop.*?)</script>', h, re.S)
if not m:
    print('!! 页面里找不到内联脚本'); sys.exit(1)
tmp.joinpath('inline.js').write_text(m.group(1), encoding='utf-8')
print('inline js bytes:', len(m.group(1)))
PY
node --check "$TMP/inline.js" && echo "✅ inline js ok"
rm -rf "$TMP"
