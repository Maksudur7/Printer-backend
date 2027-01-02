#!/usr/bin/env bash
# SmartPrint on one Ubuntu server. The owner types only these:
#   sudo bash smartprint.sh setup    the first time; safe to run again
#   smartprint check                 is everything well?
#   smartprint backup                one file with the database and the uploads
#   smartprint restore FILE          put such a file back
#   smartprint update FILE           install a new smartprint-server.tar.gz
#   smartprint admin                 make an admin, or a new password for one
#   smartprint logs [backend|web|ai|db|caddy]
#   smartprint stop | start
set -euo pipefail

HOME_DIR=${SMARTPRINT_HOME:-/opt/smartprint}
APP=$HOME_DIR/app
DEPLOY=$APP/Printer-backend/deploy
TOKEN_FILE=$HOME_DIR/duckdns.token
SELF=$(readlink -f "$0")
PARTS=(Printer-backend printer-frontend image-edit-ai-)
WORK=''
trap '[ -z "$WORK" ] || rm -rf "$WORK"' EXIT

say() { printf '\n== %s\n' "$*"; }
# A folder for temporary files, removed at the end whatever happens.
work() { [ -n "$WORK" ] || WORK=$(mktemp -d); rm -rf "${WORK:?}/$1"; mkdir "$WORK/$1"; }
die() { printf '\nHOLO NA: %s\n' "$*" >&2; exit 1; }
dc() { docker compose --project-directory "$DEPLOY" -f "$DEPLOY/docker-compose.yml" "$@"; }
sql() { dc exec -T db psql -U smartprint -d smartprint -tAc "$1" | tr -d '[:space:]'; }
# SMARTPRINT_CURL: extra options, for a test machine without a real certificate.
# shellcheck disable=SC2086
web() { curl -fsS --max-time 15 ${SMARTPRINT_CURL:-} "https://$(setting DOMAIN)$1"; }
# A page of another part, asked from inside the server.
inside() {
  dc exec -T backend node -e \
    "fetch('$1').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >/dev/null 2>&1
}

# Everything below downloads something, and one dropped connection should not
# end a half-hour setup. What was finished is kept, so a new try is quick.
#   tries LOG COMMAND...
tries() {
  local log=$1 n
  shift
  for n in 1 2 3; do
    "$@" > "$log" 2>&1 && return 0
    { echo "--- $(date) try $n: $*"; tail -25 "$log"; } >> "$HOME_DIR/retry.log"
    [ "$n" = 3 ] || { echo "   abar cheshta korchi..."; sleep $((n * 10)); }
  done
  tail -25 "$log"
  return 1
}

setting() { sed -n "s/^$1=//p" "$DEPLOY/.env" 2>/dev/null | tail -1; }
put() {
  local file=$DEPLOY/.env
  { grep -v "^$1=" "$file" || true; printf '%s=%s\n' "$1" "$2"; } > "$file.new"
  chmod 600 "$file.new"
  mv "$file.new" "$file"
}

installed() { [ -f "$DEPLOY/.env" ] || die "SmartPrint ekhono bosano hoy ni. Age: sudo bash smartprint.sh setup"; }

check_machine() {
  [ "$(uname -m)" = x86_64 ] || die "Ei server-er processor onno dhoroner ($(uname -m)). x86/64 nin."
  # shellcheck disable=SC1091
  [ "$(. /etc/os-release && echo "$ID")" = ubuntu ] || die "Server ta Ubuntu hote hobe. Google-e 'Ubuntu 24.04 LTS' bachun."
  local memory disk
  memory=$(awk '/^MemTotal/ {print int($2 / 1024)}' /proc/meminfo)
  [ "$memory" -ge 7000 ] || die "Memory 8 GB lagbe, ekhane ache $memory MB."
  disk=$(df -Pm / | awk 'NR == 2 {print $4}')
  [ -d "$APP" ] || [ "$disk" -ge 15000 ] || die "Khali jayga 15 GB lagbe, ekhane ache $disk MB."
}

install_tools() {
  say "1/6 Dorkari software"
  export DEBIAN_FRONTEND=noninteractive
  if ! docker compose version >/dev/null 2>&1 || ! command -v cron >/dev/null; then
    echo 'Acquire::Retries "3";' > /etc/apt/apt.conf.d/80smartprint-retries
    apt-get update -q >/dev/null
    docker compose version >/dev/null 2>&1 ||
      apt-get install -yq docker.io docker-compose-v2 docker-buildx >/dev/null
    apt-get install -yq curl openssl cron >/dev/null
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker info >/dev/null 2>&1 || die "Docker chalu hocche na. Chobi: sudo systemctl status docker"
  # Building the website and the photo AI together needs more than 8 GB.
  if [ -z "$(swapon --show --noheadings)" ] && [ ! -e /swapfile ]; then
    fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  echo "ok"
}

# Puts new code in place. The settings stay; the code before it is app.old.
place_code() {
  local from=$1 part
  for part in "${PARTS[@]}"; do
    [ -f "$from/$part/Dockerfile" ] || die "Package-e $part nei. File ta abar upload korun."
  done
  mkdir -p "$HOME_DIR"
  rm -rf "$HOME_DIR/app.new"
  mkdir "$HOME_DIR/app.new"
  for part in "${PARTS[@]}"; do cp -a "$from/$part" "$HOME_DIR/app.new/"; done
  if [ -f "$DEPLOY/.env" ]; then cp -p "$DEPLOY/.env" "$HOME_DIR/app.new/Printer-backend/deploy/.env"; fi
  if [ -d "$APP" ]; then rm -rf "$HOME_DIR/app.old"; mv "$APP" "$HOME_DIR/app.old"; fi
  mv "$HOME_DIR/app.new" "$APP"
  chmod +x "$DEPLOY/smartprint.sh"
  ln -sf "$DEPLOY/smartprint.sh" /usr/local/bin/smartprint
}

# Tells DuckDNS this server's address. Run again every five minutes, because
# the address changes when the server is stopped and started.
duckdns() {
  [ -s "$TOKEN_FILE" ] || return 0
  local domain name answer
  domain=$(setting DOMAIN)
  name=${domain%.duckdns.org}
  answer=$(printf 'url = "https://www.duckdns.org/update?domains=%s&token=%s&ip="\n' \
    "${name##*.}" "$(cat "$TOKEN_FILE")" | curl -fsS --max-time 20 -K - || true)
  [ "$answer" = OK ]
}

ask_settings() {
  say "2/6 Setting"
  local file=$DEPLOY/.env key domain answer
  if [ ! -f "$file" ]; then cp "$DEPLOY/.env.example" "$file"; fi
  chmod 600 "$file"
  for key in DB_PASSWORD JWT_SECRET OTP_SECRET FILE_SIGNING_SECRET KIOSK_REGISTRATION_SECRET AI_VISION_API_KEY; do
    [ -n "$(setting $key)" ] || put $key "$(openssl rand -hex 32)"
  done

  domain=$(setting DOMAIN)
  if [ -z "$domain" ]; then
    read -rp "Website-er address (jemon smartprint.duckdns.org): " domain
    domain=$(printf '%s' "$domain" | tr '[:upper:]' '[:lower:]' | sed -E 's#^https?://##; s#[/[:space:]].*$##')
    [[ $domain =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "Address ta thik na: '$domain'. Abar chalan."
    read -rp "Customer-der jonno phone number (na dile Enter): " answer
    put SUPPORT_PHONE "$answer"
    read -rp "Customer-der jonno email (na dile Enter): " answer
    put SUPPORT_EMAIL "$answer"
    put DOMAIN "$domain"
  fi

  if [[ $domain == *.duckdns.org ]]; then
    if [ ! -s "$TOKEN_FILE" ]; then
      read -rsp "DuckDNS-er token (lekha dekha jabe na): " answer
      echo
      (umask 077; printf '%s' "${answer//[[:space:]]/}" > "$TOKEN_FILE")
    fi
    if ! duckdns; then
      rm -f "$TOKEN_FILE"
      put DOMAIN ''
      die "DuckDNS bolche token ba naam ta thik na. duckdns.org-e '$domain' apnar list-e ache kina dekhun, tarpor abar chalan: naam ar token abar chaibe."
    fi
    echo '*/5 * * * * root /usr/local/bin/smartprint duckdns >/dev/null 2>&1' > /etc/cron.d/smartprint
  fi
  echo "ok: https://$domain"
}

# The HTTPS certificate is refused, and after a few tries blocked for an hour,
# unless the name already leads here.
check_address() {
  say "3/6 Address ei server-e ashe kina"
  local domain here there='' try
  domain=$(setting DOMAIN)
  if [ "$domain" = localhost ]; then echo "test"; return; fi
  here=$(curl -4fsS --max-time 10 https://checkip.amazonaws.com || true)
  [ -n "$here" ] || { echo "Jachai kora gelo na, egiye jacchi"; return; }
  for try in $(seq 1 18); do
    there=$(getent ahostsv4 "$domain" | awk 'NR == 1 {print $1}' || true)
    if [ "$there" = "$here" ]; then echo "ok: $here"; return; fi
    [ "$try" = 1 ] && echo "Opekkha korchi (3 minute porjonto)..."
    sleep 10
  done
  die "$domain jacche '${there:-kothao na}'-te, kintu ei server holo $here. Address ta thik kore abar chalan."
}

build() {
  say "4/6 Toiri kora (prothombar 15-25 minute, janala bondho korben na)"
  local part log=$HOME_DIR/build.log
  for part in migrate backend ai web; do
    echo "   $part..."
    tries "$log" dc build "$part" || die "$part toiri hoy ni. Uporer lekhar chobi din. Puro ta: $log"
  done
}

start() {
  say "5/6 Chalu kora"
  tries "$HOME_DIR/start.log" dc up -d --remove-orphans || die "Chalu hoy ni. Uporer lekhar chobi din."
  local end=$((SECONDS + 420))
  until web /health >/dev/null 2>&1 && web / >/dev/null 2>&1; do
    if [ $SECONDS -ge $end ]; then
      dc ps || true
      inside http://localhost:5000/health ||
        { dc logs --tail 25 backend || true; die "Server nije chalu hoy ni. Uporer lekhar chobi din."; }
      die "Server chalu ache, kintu baire theke asha jay na. Google-er VM-e 'Allow HTTP traffic' ar 'Allow HTTPS traffic' duitai tick ache kina dekhun, tarpor: smartprint start"
    fi
    sleep 5
  done
  echo "ok: https://$(setting DOMAIN)"
  docker image prune -f >/dev/null 2>&1 || true
}

first_data() {
  say "6/6 Design ar admin"
  if [ "$(sql 'SELECT count(*) FROM "Template"')" = 0 ]; then
    tries "$HOME_DIR/templates.log" dc run --rm -T --no-deps migrate \
      sh -c 'npm run templates:generate && npm run templates:seed' ||
      die "Design gulo bose ni. Abar chalan: sudo smartprint setup"
  fi
  echo "Design: $(sql 'SELECT count(*) FROM "Template"')"
  if [ "$(sql "SELECT count(*) FROM \"User\" WHERE role = 'SUPER_ADMIN'")" = 0 ]; then
    if [ -t 0 ]; then make_admin; else echo "Admin nei. Banate: smartprint admin"; fi
  fi
}

make_admin() {
  local email
  read -rp "Apnar (admin-er) email: " email
  echo "Ekhon 'yes' likhun, tarpor notun password duibar (12+ okkhor, lekhar somoy dekha jabe na)."
  dc run --rm --no-deps backend node scripts/create-super-admin.mjs "$email"
}

# Photo AI downloads its models (about 500 MB) at the first start.
wait_ai() {
  local end=$((SECONDS + ${1:-300}))
  until inside http://ai:8000/health; do
    [ $SECONDS -lt $end ] || return 1
    sleep 5
  done
}

cmd_setup() {
  check_machine
  install_tools
  local from
  from=$(readlink -f "$(dirname "$SELF")/../..")
  [ "$from" = "$(readlink -f "$APP" || true)" ] || place_code "$from"
  ask_settings
  check_address
  build
  start
  first_data
  echo
  wait_ai || echo "Photo AI ekhono chalu hocche. Koyek minute por dekhun: smartprint check"
  cat <<END

SHOB READY
  Customer:          https://$(setting DOMAIN)
  Admin:             https://$(setting DOMAIN)/admin/login
  Shop software-e server ar website duita ghorei:  https://$(setting DOMAIN)

Pore lagbe:  smartprint check    smartprint backup    smartprint admin
END
}

cmd_check() {
  installed
  local bad=0 last
  row() { printf '  %-16s %s\n' "$1" "$2"; }
  test_row() { local name=$1; shift; if "$@" >/dev/null 2>&1; then row "$name" ok; else row "$name" "KAJ KORCHE NA"; bad=1; fi; }
  echo "https://$(setting DOMAIN)"
  test_row Website web /
  test_row Server web /health
  test_row "Photo AI" inside http://ai:8000/health
  test_row Database sql 'SELECT 1'
  row Dokan "$(sql 'SELECT count(*) FROM "Kiosk" WHERE "deletedAt" IS NULL' || echo '?')"
  row Order "$(sql 'SELECT count(*) FROM "Order"' || echo '?')"
  last=$(dc exec -T backend sh -c 'ls -t backups | grep "^db_backup" | head -1' 2>/dev/null || true)
  row "Rater backup" "${last:-ekhono hoy ni (rat 2 tay hoy)}"
  row Memory "$(free -m | awk '/^Mem/ {print $7 " MB khali, mot " $2 " MB"}')"
  row Disk "$(df -Ph / | awk 'NR == 2 {print $4 " khali, " $5 " bhora"}')"
  [ "$bad" = 0 ] && echo "Shob thik ache." || { echo "Thik korte: smartprint start    Karon dekhte: smartprint logs"; return 1; }
}

cmd_backup() {
  installed
  local user=${SUDO_USER:-root} file code=0
  file=$(getent passwd "$user" | cut -d: -f6)/smartprint-backup-$(TZ=Asia/Dhaka date +%F-%H%M%S).tar
  work out
  local to=$WORK/out
  dc exec -T db pg_dump -U smartprint -Fc smartprint > "$to/database.dump" || die "Database-er backup hoy ni."
  # 1 = a customer's file changed meanwhile; the rest is fine.
  dc exec -T backend tar -C /app/uploads -cf - . > "$to/uploads.tar" || code=$?
  [ "$code" -le 1 ] || die "File-gulor backup hoy ni."
  (umask 077; tar -C "$to" -cf "$file" database.dump uploads.tar)
  chown "$user" "$file"
  echo "Backup: $file ($(du -h "$file" | cut -f1))"
  echo "Ete customer-er tothyo ache: PC-te namiye nirapod jaygay rakhun, kauke diben na."
}

cmd_restore() {
  installed
  local file=${1:-} answer
  [ -f "$file" ] || die "File ta pacchi na: '$file'"
  work in
  local from=$WORK/in
  tar -C "$from" -xf "$file" database.dump uploads.tar 2>/dev/null || die "Eta SmartPrint-er backup file na."
  # Read it before touching anything.
  dc exec -T db pg_restore -l < "$from/database.dump" >/dev/null || die "Backup file ta noshto. Kichui bodlay ni."
  if [ "${SMARTPRINT_YES:-}" != 1 ]; then
    echo "Ekhonkar shob order ar file-er jaygay ei backup-er gulo ashbe."
    read -rp "Nishchit hole YES likhun: " answer
    [ "$answer" = YES ] || die "Kichui bodlay ni."
  fi
  echo "Age ekhonkar obosthar backup nicchi..."
  cmd_backup
  dc stop web backend >/dev/null 2>&1
  dc exec -T db dropdb -U smartprint --force smartprint
  dc exec -T db createdb -U smartprint smartprint
  dc exec -T db pg_restore -U smartprint -d smartprint --no-owner --exit-on-error < "$from/database.dump" ||
    die "Ferot ana jay ni. Uporer backup ta diye abar chalan: smartprint restore FILE"
  dc run --rm -T --no-deps backend sh -c \
    'find /app/uploads -mindepth 1 -delete && tar -C /app/uploads -xf -' < "$from/uploads.tar"
  dc run --rm -T --no-deps migrate >/dev/null # the backup may be older than the code
  start
  echo "Ferot ana hoyeche."
}

cmd_update() {
  installed
  local file=${1:-} from
  [ -f "$file" ] || die "File ta pacchi na: '$file'"
  work in
  from=$WORK/in
  tar -C "$from" -xzf "$file" || die "File ta thik moto upload hoy ni. Abar upload korun."
  say "Age backup"
  cmd_backup
  place_code "$from/smartprint"
  build
  start
  wait_ai || true
  cmd_check
}

main() {
  local command=${1:-help}
  shift || true
  case $command in
    setup | check | backup | restore | update | admin | logs | stop | start | duckdns) ;;
    *) sed -n '2,11s/^# \{0,1\}//p' "$SELF"; return ;;
  esac
  [ "$(id -u)" = 0 ] || exec sudo -E bash "$SELF" "$command" "$@"
  case $command in
    setup) cmd_setup ;;
    check) cmd_check ;;
    backup) cmd_backup ;;
    restore) cmd_restore "$@" ;;
    update) cmd_update "$@" ;;
    admin) installed; make_admin ;;
    logs) installed; dc logs --tail 150 "$@" ;;
    stop) installed; dc stop ;;
    start) installed; start ;;
    duckdns) duckdns ;;
  esac
}

# On one line, so an update may replace this file while it runs.
main "$@"; exit
