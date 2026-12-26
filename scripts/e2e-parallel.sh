#!/bin/bash
# Every browser test, one build and six groups side by side. Same tests as `npm run e2e`.
# Each group has its own port and its own throwaway database, gsa_test_1 to gsa_test_6.
# Phone and tablet run in two halves, split by file.
cd "$(dirname "$0")/.." || exit 2
mkdir -p .tmp
NEXT_DIST_DIR=.next-e2e npx next build >.tmp/e2e-build.log 2>&1 || { tail -40 .tmp/e2e-build.log; exit 1; }

slot=0
declare -A jobs
groups="phone-1 phone-2 tablet-1 tablet-2 wide auth"
for group in $groups; do
  slot=$((slot + 1))
  docker exec gsa-db psql -qtA -U gsa -d gsa -c "SELECT 1 FROM pg_database WHERE datname = 'gsa_test_$slot'" | grep -q 1 ||
    docker exec gsa-db createdb -U gsa "gsa_test_$slot" || exit 2
  shard=""
  case $group in *-[12]) shard="--shard=${group#*-}/2" ;; esac
  # shellcheck disable=SC2086 # empty means no argument
  E2E_SLOT=$slot E2E_BUILT=1 npx playwright test --project="${group%-*}" $shard --no-deps "$@" >".tmp/e2e-$group.log" 2>&1 &
  jobs[$group]=$!
done

failed=0
for group in $groups; do
  if wait "${jobs[$group]}"; then
    echo "$group: $(grep -E '^ +[0-9]+ (passed|skipped)' ".tmp/e2e-$group.log" | xargs)"
  elif grep -q "No tests found" ".tmp/e2e-$group.log"; then
    echo "$group: no matching tests"
  else
    failed=1
    echo "$group: FAILED"
    grep -vE '✓|WebServer' ".tmp/e2e-$group.log" | tail -60
  fi
done
exit $failed
