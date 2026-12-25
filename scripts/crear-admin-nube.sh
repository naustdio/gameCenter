#!/usr/bin/env bash
# Convierte en administrador a un usuario YA creado en el proyecto de la nube (Supabase → Authentication → Users → Add user → Create new user,
# con "Auto Confirm User" marcado). Requiere haber hecho `supabase login` y `supabase link --project-ref <ref>`.
# Uso: scripts/crear-admin-nube.sh correo@dominio.com        No guarda ninguna clave en disco.
set -euo pipefail
EMAIL="${1:?Uso: $0 correo@dominio.com}"
case "$EMAIL" in *[\'\"\;\\]*) echo "Correo no válido"; exit 1;; esac
cd "$(dirname "$0")/.."
supabase db query --linked "update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{\"role\":\"admin\"}'::jsonb where email = '$EMAIL' returning email, raw_app_meta_data;"
