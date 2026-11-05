#!/bin/sh
# Nightly database backup. Runs inside the `backup` container.
# Files: /backups/pos-YYYYMMDD-HHMMSS.dump (pg_dump custom format; restore with pg_restore).
# Point BACKUP_HOST_DIR at a USB drive or network share so copies live off the machine.
set -eu

umask 077
mkdir -p /backups

backup() {
  name="pos-$(date +%Y%m%d-%H%M%S).dump"
  # write to a temporary name first, so a half-written file is never mistaken for a backup
  if pg_dump --format=custom --compress=6 --file="/backups/.$name.part"; then
    mv "/backups/.$name.part" "/backups/$name"
    echo "$(date -Iseconds) backup ok: $name ($(wc -c < "/backups/$name") bytes)"
  else
    rm -f "/backups/.$name.part"
    echo "$(date -Iseconds) backup FAILED" >&2
  fi
  find /backups -maxdepth 1 -name 'pos-*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
}

seconds_until() {
  now=$(date +%s)
  target=$(date -d "$(date +%Y-%m-%d) $1" +%s 2>/dev/null || date -D '%Y-%m-%d %H:%M' -d "$(date +%Y-%m-%d) $1" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  echo $((target - now))
}

# first start: back up straight away if there is no backup from today
ls /backups/pos-"$(date +%Y%m%d)"-*.dump >/dev/null 2>&1 || backup

while true; do
  sleep "$(seconds_until "$BACKUP_AT")"
  backup
done
