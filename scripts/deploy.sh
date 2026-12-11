#!/usr/bin/env bash
# Deploy the built static site to Cloudflare Pages.
#
# Prerequisites (set in your shell before running):
#   export CLOUDFLARE_API_TOKEN="..."   # token with Pages:Edit + Account:Read
#   export CLOUDFLARE_ACCOUNT_ID="..."
#
# Usage:
#   npm run build
#   bash scripts/deploy.sh [project-name]   # default: ai-regulation-tracker
#
# Normal deploys run through GitHub Actions (.github/workflows/deploy.yml);
# this script is the manual fallback. The resulting URL is <project>.pages.dev.
set -euo pipefail

PROJECT="${1:-ai-regulation-tracker}"

if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  echo "ERROR: CLOUDFLARE_API_TOKEN is not set." >&2
  echo "Run: export CLOUDFLARE_API_TOKEN='<your-token>' CLOUDFLARE_ACCOUNT_ID='<your-account-id>'" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -f dist/index.html ]; then
  echo "ERROR: dist/ not built. Run 'npm run build' first." >&2
  exit 1
fi

echo "Deploying dist/ to Cloudflare Pages project '$PROJECT' ..."
npx wrangler pages deploy dist --project-name="$PROJECT" --branch main
echo "Done. Preview at https://$PROJECT.pages.dev"
