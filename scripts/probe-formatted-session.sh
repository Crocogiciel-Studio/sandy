#!/usr/bin/env bash
# Checks that sandy's formatted session view can drive Claude Code in a sandbox on this machine:
# `sbx exec -i` keeps stdin open, Claude answers in stream-json, and permission requests reach the host.
#
# Usage: scripts/probe-formatted-session.sh <project-dir>
#   Needs sbx (signed in) and node. Creates a throwaway sandbox on <project-dir>, asks Claude to run
#   `echo sandy-probe` with Bash, allows every permission request, and stops after the turn (or ~3 min).
#   Raw stdout/stderr are saved to a file printed at the end; the sandbox is removed if you agree.
set -euo pipefail

[[ $# -eq 1 && -d "$1" ]] || { echo "usage: $0 <project-dir>" >&2; exit 2; }
dir=$(cd "$1" && pwd)
name="sandy-probe-$RANDOM$RANDOM"
out=$(mktemp "${TMPDIR:-/tmp}/sandy-probe.XXXXXX")

echo "Creating sandbox $name on $dir (can take a few minutes)…"
sbx run -d claude "$dir" --name "$name"

echo "Talking to Claude Code; raw output goes to $out"
# Same argv as sandy's Claude codec (src/adapters/agent-protocol/claude/claude-stream.ts).
# Node drives the conversation: it writes the message, answers each can_use_tool with allow,
# and closes stdin after the turn's result so Claude exits.
status=0
node - "$name" "$dir" "$out" <<'EOF' || status=$?
const { spawn } = require('node:child_process');
const { appendFileSync } = require('node:fs');
const [name, dir, out] = process.argv.slice(2);
const log = (stream, line) => appendFileSync(out, JSON.stringify({ stream, line }) + '\n');
const agent = spawn('sbx', ['exec', '-i', '-w', dir, name, 'claude', '-p', '--input-format', 'stream-json',
  '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio'], { stdio: ['pipe', 'pipe', 'pipe'] });
const send = (message) => { const line = JSON.stringify(message); log('in', line); agent.stdin.write(line + '\n'); };
const seen = { init: false, request: false, result: false };
const lines = (stream, onLine) => { let rest = ''; stream.on('data', (chunk) => {
  rest += chunk; const parts = rest.split('\n'); rest = parts.pop(); parts.forEach(onLine); }); };
lines(agent.stderr, (line) => log('err', line));
lines(agent.stdout, (line) => {
  log('out', line);
  let message; try { message = JSON.parse(line); } catch { return; }
  if (message.type === 'system' && message.subtype === 'init') seen.init = true;
  if (message.type === 'control_request' && message.request?.subtype === 'can_use_tool') {
    seen.request = true;
    console.log(`  permission requested for ${message.request.tool_name}: allowing`);
    send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id,
      response: { behavior: 'allow', updatedInput: message.request.input } } });
  }
  if (message.type === 'result') { seen.result = true; agent.stdin.end(); }
});
const timer = setTimeout(() => { console.log('  timed out after 3 minutes'); agent.kill(); }, 180_000);
agent.on('exit', (code) => {
  clearTimeout(timer);
  console.log(`  sbx exec exited with ${code}; init: ${seen.init}, permission request: ${seen.request}, result: ${seen.result}`);
  // Claude Code allows read-only commands like echo on its own, and a sandbox may skip permissions altogether.
  if (!seen.request) console.log('  no permission request: echo was allowed without asking');
  process.exit(seen.init && seen.result ? 0 : 1);
});
send({ type: 'user', message: { role: 'user', content: 'Run `echo sandy-probe` with Bash, then say done.' }, parent_tool_use_id: null });
EOF

echo
[[ $status -eq 0 ]] && echo "OK: Claude Code answered over sbx exec -i." || echo "FAILED: see $out"
echo "Raw output: $out"
read -r -p "Remove sandbox $name? [Y/n] " answer
[[ $answer =~ ^[Nn] ]] || sbx rm -f "$name"
exit "$status"
