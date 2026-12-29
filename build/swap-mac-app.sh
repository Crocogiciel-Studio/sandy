#!/bin/sh
# Puts the new Sandy.app in place once sandy has quit, and the previous one back if the new one does not start.
# Usage: swap-mac-app.sh <sandy pid> <app> <work dir> <signal file> [seconds to quit] [seconds to start]
# The work dir sits next to the app, so every move is a rename. It holds new.app, then previous.app.
# The signal file is written before this runs; the new version removes it once its window has loaded.

log() {
  printf '%s swap: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1"
}

# Retries a test every second, for at most $1 seconds.
wait_until() {
  left=$1
  shift
  until "$@"; do
    [ "$left" -gt 0 ] || return 1
    left=$((left - 1))
    sleep 1
  done
}

has_quit() { ! kill -0 "$pid" 2>/dev/null; }
has_started() { [ ! -e "$signal" ]; }

# By its full path, as a literal: another copy of Sandy must survive.
stop_new() {
  pattern=$(printf '%s' "$app/Contents/" | sed 's/[][\.*^$+?(){}|]/\\&/g')
  pkill -KILL -f "^$pattern"
  sleep 1
}

# Nothing is deleted until the previous app is back in place.
restore() {
  # `mv` onto an existing folder would move inside it: the place must be free first.
  if [ -e "$app" ]; then mv "$app" "$work/failed.app"; fi
  if [ ! -e "$app" ] && mv "$previous" "$app"; then
    log 'the previous version is back'
    rm -rf "$work"
  else
    log "the previous version could not be put back, it is in $previous"
  fi
  open -n "$app"
}

main() {
  pid=$1 app=$2 work=$3 signal=$4
  new=$work/new.app previous=$work/previous.app
  # A logout must not stop this between the two moves.
  trap '' HUP INT TERM

  if ! wait_until "${5:-30}" has_quit; then
    log 'sandy did not quit, nothing was changed'
    return 1
  fi
  if [ ! -d "$new" ] || [ ! -e "$signal" ] || [ -e "$previous" ] || ! mv "$app" "$previous"; then
    log 'the app could not be replaced, nothing was changed'
    open -n "$app"
    return 1
  fi
  if ! mv "$new" "$app"; then
    log 'the new version could not be put in place'
    restore
    return 1
  fi
  if open -n "$app" && wait_until "${6:-120}" has_started; then
    log 'the new version has started'
    rm -rf "$work"
    return 0
  fi
  log 'the new version did not start'
  stop_new
  restore
  return 1
}

# Read whole before running: this file is in the folder it deletes.
main "$@"; exit
