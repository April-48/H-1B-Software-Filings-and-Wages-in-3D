#!/bin/zsh
set -eu
cd "${0:A:h}"

if [[ ! -x .venv/bin/python ]]; then
  print -u2 "Missing .venv/bin/python. Follow the setup instructions in README.md."
  exit 1
fi

url=http://127.0.0.1:8051
explorer_ready() {
  curl --noproxy '*' -fsS --max-time 2 "$url/healthz" 2>/dev/null |
    grep -q '"datasets"' &&
  curl --noproxy '*' -fsS --max-time 2 "$url/" 2>/dev/null |
    grep -q 'H-1B Software Filings'
}

if explorer_ready; then
  print "H-1B Explorer is already running at $url"
  exec open "$url/"
fi

print "Starting H-1B Explorer at $url/  •  Press Control-C to stop."
server_pid=$$
(
  for attempt in {1..60}; do
    kill -0 "$server_pid" 2>/dev/null || exit 0
    if explorer_ready; then
      open "$url/"
      exit 0
    fi
    sleep 0.5
  done
  print -u2 "Still waiting for the dashboard. Check $url/healthz for details."
) &
exec .venv/bin/python -m h1b_explorer serve --host 127.0.0.1 --port 8051
