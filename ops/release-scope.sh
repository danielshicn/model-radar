#!/bin/sh
set -eu
base=${1:-}
if [ -z "$base" ]; then printf '%s\n' 'web=true' 'worker=true'; exit 0; fi
head=${2:-HEAD}
git merge-base --is-ancestor "$base" "$head"
changed=$(git diff --name-only "$base" "$head")
web=false worker=false
while IFS= read -r path; do
  case "$path" in
    apps/web/package.json|Dockerfile|.dockerignore|package.json|pnpm-lock.yaml|pnpm-workspace.yaml|tsconfig.json|migrations/*) web=true; worker=true ;;
    apps/web/*) web=true ;;
    src/apply-observation.ts|src/backup.ts|src/cli.ts|src/collect.ts|src/ingest.ts|src/login.ts|src/quote-identity.ts|src/standard-models.ts|src/transform.ts|ops/radar-lock.sh) worker=true ;;
    ''|*.md|test/*|.github/workflows/*|ops/*|compose.yaml|.gitignore) ;;
    *) web=true; worker=true ;;
  esac
done <<EOF_PATHS
$changed
EOF_PATHS
printf 'web=%s\nworker=%s\n' "$web" "$worker"
