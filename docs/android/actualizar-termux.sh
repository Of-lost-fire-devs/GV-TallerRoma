#!/usr/bin/env bash
# Actualiza la demo Android reparada (PostgreSQL nativo). No reinstala ni publica código.
set -euo pipefail
umask 077
if [[ "${PREFIX:-}" != */com.termux/files/usr ]]; then echo 'Ejecutá este archivo desde Termux.' >&2; exit 1; fi
commit="${1:-}"
if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then echo 'Indicá el commit completo que se entregó con la actualización.' >&2; exit 1; fi
container=roma-local-b6bbf10
app=/home/romalocal/taller-roma
native="$HOME/.taller-roma-pg-nativo-b6bbf10"
dir="$native/postgres"
if [[ ! -s "$dir/PG_VERSION" || ! -s "$native/app/demo.env" || ! -f "$native/base-ok" ]]; then
    echo 'No encontré la instalación reparada de Taller Roma. No cambié nada.' >&2; exit 1
fi

exec 9>"$native/proceso.lock"
if ! flock -n 9; then
    echo 'Primero frená Taller Roma con Ctrl+C en la sesión donde está corriendo.' >&2; exit 1
fi

paquete="$(mktemp -d)"
pg_propio=0
limpiar() {
    if [[ "$pg_propio" == 1 ]]; then pg_ctl -D "$dir" -m fast -w stop 9>&- >/dev/null || true; fi
    rm -rf -- "$paquete"
}
trap limpiar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location --max-time 120 \
    "https://codeload.github.com/Of-lost-fire-devs/GV-TallerRoma/tar.gz/$commit" -o "$paquete/app.tgz"
mkdir "$paquete/src"
tar -xzf "$paquete/app.tgz" -C "$paquete/src" --strip-components=1 --no-same-owner
[[ -f "$paquete/src/backend/server.js" && -f "$paquete/src/package-lock.json" ]]
migraciones=(003_cobros_y_ventas.sql 004_panel_y_retiros.sql 005_presupuestos_vistos.sql 006_anular_gastos.sql 007_cuenta_recuperacion.sql)
for m in "${migraciones[@]}"; do
    [[ -s "$paquete/src/database/migrations/$m" ]] || { echo "Falta la migración $m. No se actualizó." >&2; exit 1; }
done
guest() {
    proot-distro login --no-sysvipc --bind "$paquete/src:/mnt/roma-actualizacion" --user romalocal "$container" -- \
        /bin/bash -ceu "$1" roma "$app" "$commit" 9>&-
}

echo 'Preparando la versión nueva sin borrar la anterior…'
guest '
    app=$1; commit=$2; nuevo="$app.nuevo-$commit"; src=/mnt/roma-actualizacion
    if [[ -f "$app/.revision-github" ]] && [[ $(cat "$app/.revision-github") == "$commit" ]]; then exit 0; fi
    if [[ -e "$nuevo" ]]; then nuevo=$(mktemp -d "$nuevo.XXXXXX"); else mkdir "$nuevo"; fi
    cp -a "$src/." "$nuevo/"
    for f in .env demo.cjs iniciar-local.sh .source-b6bbf10; do
        if [[ -f "$app/$f" ]]; then cp -p "$app/$f" "$nuevo/$f"; fi
    done
    if cmp -s "$app/package-lock.json" "$nuevo/package-lock.json" && [[ -d "$app/node_modules" ]]; then
        cp -a "$app/node_modules" "$nuevo/"
    else
        export PATH=/usr/local/lib/roma-node-v24.24.0/bin:$PATH
        cd "$nuevo"
        npm ci --omit=dev --ignore-scripts --no-audit --no-fund
    fi
    export PATH=/usr/local/lib/roma-node-v24.24.0/bin:$PATH
    cd "$nuevo"
    node -e "require(\"bcrypt\"); require(\"sharp\"); require(\"nodemailer\")"
    node --check backend/server.js
    printf "%s\n" "$commit" > .revision-github
    printf "%s\n" "$nuevo" > "$src/.directorio-preparado"
'

if [[ ! -s "$paquete/src/.directorio-preparado" ]]; then echo 'Ya tenés esa versión.'; exit 0; fi

if ! pg_ctl -D "$dir" status >/dev/null 2>&1; then
    pg_propio=1
    pg_ctl -D "$dir" -l "$native/postgres.log" -o "-h 127.0.0.1 -p 55433 -c unix_socket_directories= -c dynamic_shared_memory_type=mmap" -w start 9>&-
fi
export PGPASSWORD
PGPASSWORD="$(cat "$native/pg-app")"
conexion=(-h 127.0.0.1 -p 55433 -U taller_roma_app -d taller_roma)
mkdir -p "$native/respaldos"
respaldo=$(mktemp -d "$native/respaldos/$(date +%Y%m%d-%H%M%S).XXXXXX")
pg_dump "${conexion[@]}" -Fc -f "$respaldo/taller_roma.dump"
pg_restore -l "$respaldo/taller_roma.dump" >/dev/null
if [[ -d "$native/app/archivos" ]]; then
    tar -czf "$respaldo/archivos.tgz" -C "$native/app" archivos
    tar -tzf "$respaldo/archivos.tgz" >/dev/null
fi
echo "Respaldo guardado: $respaldo"
for m in "${migraciones[@]}"; do
    psql -X "${conexion[@]}" -v ON_ERROR_STOP=1 -f "$paquete/src/database/migrations/$m"
done
unset PGPASSWORD

guest '
    app=$1; commit=$2
    IFS= read -r nuevo < /mnt/roma-actualizacion/.directorio-preparado
    case "$nuevo" in "$app.nuevo-$commit"|"$app.nuevo-$commit."*) ;; *) exit 1 ;; esac
    anterior=$(mktemp -d "$app.anterior.XXXXXX")
    rmdir "$anterior"
    mv "$app" "$anterior"
    if ! mv "$nuevo" "$app"; then mv "$anterior" "$app"; exit 1; fi
'
echo 'Versión instalada. Arrancá con: bash ~/taller-roma.sh'
