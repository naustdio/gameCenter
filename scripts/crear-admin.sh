#!/usr/bin/env bash
# Crea (o confirma) un administrador en la instancia LOCAL. Uso: scripts/crear-admin.sh correo@dominio.com
# Útil tras `supabase db reset`, que borra los usuarios. No guarda ninguna clave en disco.
set -euo pipefail
EMAIL="${1:?Uso: $0 correo@dominio.com}"
cd "$(dirname "$0")/.."
URL="$(supabase status -o env | grep '^API_URL=' | cut -d'"' -f2)"
SK="$(supabase status -o env | grep '^SERVICE_ROLE_KEY=' | cut -d'"' -f2)"
curl -s -X POST "$URL/auth/v1/admin/users" -H "apikey: $SK" -H "Authorization: Bearer $SK" -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"email_confirm\":true,\"app_metadata\":{\"role\":\"admin\"}}" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("email") or d.get("msg"), d.get("app_metadata"))'
