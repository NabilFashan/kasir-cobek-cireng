#!/bin/bash
# Cloudflare quick tunnel for kasir-cobek API; publishes the current URL to GitHub Pages api.json
REPO=/home/ubuntu/kasir-cobek/repo
CUR=/home/ubuntu/kasir-cobek/current-url
export GIT_SSH_COMMAND='ssh -i /home/ubuntu/.ssh/kasir_deploy -o StrictHostKeyChecking=accept-new'
cd "$REPO" || exit 1
/usr/local/bin/cloudflared tunnel --url http://127.0.0.1:8095 --no-autoupdate 2>&1 | while IFS= read -r line; do
  printf '%s\n' "$line"
  url=$(printf '%s' "$line" | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1)
  [ -z "$url" ] && continue
  [ "$url" = "$(cat "$CUR" 2>/dev/null)" ] && continue
  printf '%s\n' "$url" > "$CUR"
  printf '{"api":"%s"}\n' "$url" > "$REPO/api.json"
  cd "$REPO" || continue
  git add api.json
  git -c user.email=kasir@vps.local -c user.name=kasir commit -qm "api url $url" || true
  for i in 1 2 3; do git push -q origin main && break || sleep 5; done
done
