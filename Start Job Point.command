#!/bin/zsh
# Double-click this on a Mac. It prepares Job Point when that is needed, starts
# it and opens the page. Close the window to stop Job Point.
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
page="http://localhost:4317"
running() { curl -fsS --max-time 2 "http://127.0.0.1:4317/api/health" >/dev/null 2>&1; }
if running; then
  echo "Job Point is already running at $page"
  open "$page"
  exit 0
fi
if ! command -v node >/dev/null || [ "$(node -p 'parseInt(process.versions.node)')" -lt 24 ]; then
  echo "Job Point needs Node.js 24 or newer. Get it at https://nodejs.org/ and open this again."
  exit 1
fi
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then npm ci; fi
if [ ! -f dist/index.html ] || [ -n "$(find src shared public index.html package.json -newer dist/index.html -print -quit)" ]; then npm run build; fi
( for attempt in {1..60}; do if running; then open "$page"; break; fi; sleep 0.5; done ) &
echo "Keep this window open while you use Job Point."
exec npm start
