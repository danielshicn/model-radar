#!/usr/bin/env bash
set -euo pipefail

for reference in "$@"; do
  package=${reference#ghcr.io/}
  [[ "$reference" == ghcr.io/* && "$package" =~ ^[a-z0-9-]+/[a-z0-9-]+$ ]]
  response=$(curl -sS --max-time 20 --get 'https://ghcr.io/token' \
    --data-urlencode 'service=ghcr.io' --data-urlencode "scope=repository:$package:pull" \
    --write-out $'\n%{http_code}')
  case "${response##*$'\n'}" in
    401|403|404) continue ;;
    200) ;;
    *) printf 'GHCR 匿名鉴权检查失败：%s\n' "$package" >&2; exit 1 ;;
  esac
  token=$(jq -er '.token | select(type == "string" and length > 0)' <<< "${response%$'\n'*}")
  status=$(curl -sS --max-time 20 --output /dev/null --write-out '%{http_code}' \
    --header "Authorization: Bearer $token" "https://ghcr.io/v2/$package/tags/list?n=1")
  case "$status" in
    401|403|404) ;;
    200) printf 'GHCR 包允许匿名读取：%s\n' "$package" >&2; exit 1 ;;
    *) printf 'GHCR 匿名访问检查失败（HTTP %s）：%s\n' "$status" "$package" >&2; exit 1 ;;
  esac
done
