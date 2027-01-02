#!/usr/bin/env bash
# Checks a running copy without changing its story.
#   scripts/smoke.sh --target http://localhost:4242
#   scripts/smoke.sh --verify-fails     proves the checks go red against a broken server
set -u

checks() {
  local target=${1%/} failed=0 out
  out=$(mktemp)
  expect() { # name, wanted status, wanted text, curl arguments
    local name=$1 status=$2 words=$3 got; shift 3
    got=$(curl -s -m 30 -o "$out" -w '%{http_code}' "$@")
    if [[ $got == "$status" ]] && grep -qF -- "$words" "$out"; then echo "ok    $name"; else echo "FAIL  $name (got $got)"; failed=$((failed + 1)); fi
  }
  expect 'home screen loads' 200 'id="view-campaigns"' "$target/"
  expect 'home script loads' 200 '/api/home' "$target/home.js"
  expect 'campaigns and characters load' 200 '{"campaigns":[' "$target/api/home"
  expect 'game page loads' 200 'id="campaign-title"' "$target/play"
  expect 'script loads' 200 '/api/state' "$target/app.js"
  expect 'chat script loads' 200 '/api/say' "$target/chat.js"
  expect 'speaker script loads' 200 '/api/speak' "$target/speak.js"
  expect 'styles load' 200 '.sheet' "$target/style.css"
  expect 'story state loads' 200 '{"campaign":' "$target/api/state"
  expect 'chat loads' 200 '"dm":{"status":' "$target/api/chat"
  expect 'the narrator has a voice' 200 'RIFF' -X POST -H 'Content-Type: application/json' -d '{"speaker":"Narrator","text":"Hello!"}' "$target/api/speak"
  # The narrator says something, and it is turned back into words. 24000 samples a second become 16000.
  local said; said=$(mktemp)
  curl -s -m 30 -X POST -H 'Content-Type: application/json' -d '{"speaker":"Narrator","text":"We follow the path to the river."}' "$target/api/speak" |
    node -e 'const c=[];process.stdin.on("data",(d)=>c.push(d)).on("end",()=>{const b=Buffer.concat(c).subarray(44),n=Math.floor(b.length/3),o=Buffer.alloc(n*2);for(let i=0;i<n;i++){const at=Math.floor(i*1.5);o.writeInt16LE(b.readInt16LE(at*2),i*2)}process.stdout.write(o)})' > "$said"
  expect 'speech is turned into words' 200 'river' -X POST -H 'Content-Type: application/octet-stream' --data-binary "@$said" "$target/api/listen"
  rm -f "$said"
  expect 'microphone script loads' 200 '/api/listen' "$target/talk.js"
  expect 'table screen loads' 200 'id="board"' "$target/table"
  expect 'table script loads' 200 '/api/move' "$target/table.js"
  expect 'table state loads' 200 '"map":' "$target/api/table"
  expect 'campaign files are not served' 404 'Not found' "$target/campaigns/active.json"
  expect 'characters are not served as files' 404 'Not found' "$target/characters/red-paw.json"
  expect 'story secrets are not served' 404 'Not found' "$target/stories/great-food-quest/dm/secrets.md"
  expect 'parent folders are not served' 404 'Not found' --path-as-is "$target/../campaigns/active.json"
  expect 'a message that is not JSON is refused' 400 'Send JSON' -X POST -H 'Content-Type: text/plain' -d 'x' "$target/api/say"
  rm -f "$out"
  echo "$failed failed"
  return $((failed > 0))
}

case ${1:-} in
  --target) checks "${2:?give a url}" ;;
  --verify-fails)
    log=$(mktemp)
    node -e 'const s=require("http").createServer((q,r)=>r.end("hello"));s.listen(0,()=>console.log(s.address().port))' > "$log" &
    stub=$!
    until [[ -s $log ]]; do sleep 0.1; done
    result=$(checks "http://localhost:$(cat "$log")"); code=$?
    kill "$stub"; rm -f "$log"
    echo "$result"
    if [[ $code -ne 0 ]] && ! grep -q '^ok' <<< "$result"; then echo 'Good: every check goes red against a broken server'; else echo 'BAD: a check passed against a broken server'; exit 1; fi ;;
  *) echo 'usage: smoke.sh --target <url> | --verify-fails'; exit 2 ;;
esac
