#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# HR Portal — server install (services only, no domain / nginx)
#
# Usage (as root or with sudo):
#   curl -fsSL https://raw.githubusercontent.com/wahabalimalik/hr-portal/main/deploy-server.sh | bash
#   # or after cloning:
#   sudo bash deploy-server.sh
#
# Optional env overrides:
#   INSTALL_DIR=/opt/hr-portal
#   REPO_URL=https://github.com/wahabalimalik/hr-portal.git
#   BRANCH=main
#   BACKEND_PORT=8001
#   FRONTEND_PORT=3001
#   DB_NAME=hr_portal
#   DB_USER=hr_portal
#   DB_PASSWORD=...          # auto-generated if unset
#   SERVER_IP=1.2.3.4       # auto-detected if unset
#   SEED=true               # seed demo admin user
#   SKIP_SYSTEM_DEPS=false  # set true if python/node/postgres already installed
# ---------------------------------------------------------------------------
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/wahabalimalik/hr-portal.git}"
BRANCH="${BRANCH:-main}"
INSTALL_DIR="${INSTALL_DIR:-/opt/hr-portal}"
BACKEND_PORT="${BACKEND_PORT:-8001}"
FRONTEND_PORT="${FRONTEND_PORT:-3001}"
DB_NAME="${DB_NAME:-hr_portal}"
DB_USER="${DB_USER:-hr_portal}"
SEED="${SEED:-true}"
SKIP_SYSTEM_DEPS="${SKIP_SYSTEM_DEPS:-false}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { echo -e "${GREEN}[+]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
die()  { echo -e "${RED}[x]${NC} $*" >&2; exit 1; }

need_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    die "Run as root: sudo bash $0"
  fi
}

detect_server_ip() {
  if [[ -n "${SERVER_IP:-}" ]]; then
    echo "${SERVER_IP}"
    return
  fi
  # Prefer the IP used for outbound traffic (works on most VPS hosts)
  local ip
  ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}' || true)"
  if [[ -z "${ip}" ]]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  [[ -n "${ip}" ]] || die "Could not detect SERVER_IP — set SERVER_IP=... and re-run"
  echo "${ip}"
}

install_system_deps() {
  if [[ "${SKIP_SYSTEM_DEPS}" == "true" ]]; then
    warn "Skipping system dependency install"
    return
  fi

  log "Installing system packages (python3, node, postgresql, git)..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq \
    git curl ca-certificates build-essential \
    python3 python3-venv python3-pip \
    postgresql postgresql-contrib \
    > /dev/null

  if ! command -v node >/dev/null 2>&1 || [[ "$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
    log "Installing Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y -qq nodejs > /dev/null
  fi

  systemctl enable --now postgresql
}

clone_or_update() {
  if [[ -d "${INSTALL_DIR}/.git" ]]; then
    log "Updating existing clone at ${INSTALL_DIR}..."
    git -C "${INSTALL_DIR}" fetch --all --prune
    git -C "${INSTALL_DIR}" checkout "${BRANCH}"
    git -C "${INSTALL_DIR}" pull --ff-only origin "${BRANCH}"
  else
    log "Cloning ${REPO_URL} → ${INSTALL_DIR}..."
    mkdir -p "$(dirname "${INSTALL_DIR}")"
    git clone --branch "${BRANCH}" "${REPO_URL}" "${INSTALL_DIR}"
  fi
}

setup_postgres() {
  if [[ -z "${DB_PASSWORD:-}" ]]; then
    DB_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)"
  fi

  log "Ensuring PostgreSQL role + database..."
  # Role
  if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'" | grep -q 1; then
    sudo -u postgres psql -c "ALTER USER ${DB_USER} WITH PASSWORD '${DB_PASSWORD}';" >/dev/null
  else
    sudo -u postgres psql -c "CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASSWORD}';" >/dev/null
  fi

  # Database
  if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
    warn "Database ${DB_NAME} already exists"
  else
    sudo -u postgres psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};" >/dev/null
  fi

  sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};" >/dev/null
  # Postgres 15+ needs schema grants
  sudo -u postgres psql -d "${DB_NAME}" -c "GRANT ALL ON SCHEMA public TO ${DB_USER};" >/dev/null || true
}

write_backend_env() {
  local ip="$1"
  local secret
  secret="$(openssl rand -hex 32)"
  local env_file="${INSTALL_DIR}/backend/.env"

  log "Writing backend .env..."
  cat > "${env_file}" <<EOF
APP_NAME=HR Portal API
APP_VERSION=1.0.0
APP_DEBUG=false
APP_SECRET_KEY=${secret}

SERVER_HOST=0.0.0.0
SERVER_PORT=${BACKEND_PORT}
SERVER_WORKERS=2

DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@127.0.0.1:5432/${DB_NAME}
DATABASE_POOL_SIZE=5
DATABASE_MAX_OVERFLOW=10

CORS_ORIGINS=http://${ip}:${FRONTEND_PORT}
CORS_ALLOW_CREDENTIALS=true

EMAIL_ENABLED=false
EMAIL_PROVIDER=brevo
EMAIL_API_KEY=
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USE_SSL=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM_EMAIL=hr@example.com
SMTP_FROM_NAME=HR Portal
FRONTEND_URL=http://${ip}:${FRONTEND_PORT}

LOG_LEVEL=INFO
EOF
  chmod 600 "${env_file}"
}

setup_backend() {
  local ip="$1"
  log "Setting up backend..."
  cd "${INSTALL_DIR}/backend"
  python3 -m venv venv
  # shellcheck disable=SC1091
  source venv/bin/activate
  pip install --upgrade pip -q
  pip install -r requirements.txt -q

  write_backend_env "${ip}"

  if [[ "${SEED}" == "true" ]]; then
    log "Initializing DB + seeding demo admin..."
    python init_db.py --seed || python init_db.py
  else
    log "Initializing DB (no seed)..."
    python init_db.py
  fi
  deactivate
}

setup_frontend() {
  local ip="$1"
  log "Setting up frontend..."
  cd "${INSTALL_DIR}/frontend"

  cat > .env.local <<EOF
NEXT_PUBLIC_API_URL=http://${ip}:${BACKEND_PORT}
EOF

  npm install --silent
  log "Building Next.js (production)..."
  npm run build
}

install_systemd_units() {
  log "Installing systemd services..."

  cat > /etc/systemd/system/hr-portal-api.service <<EOF
[Unit]
Description=HR Portal API (FastAPI)
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}/backend
Environment=PATH=${INSTALL_DIR}/backend/venv/bin:/usr/bin
ExecStart=${INSTALL_DIR}/backend/venv/bin/uvicorn main:app --host 0.0.0.0 --port ${BACKEND_PORT} --workers 2
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/hr-portal-web.service <<EOF
[Unit]
Description=HR Portal Frontend (Next.js)
After=network.target hr-portal-api.service
Wants=hr-portal-api.service

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}/frontend
Environment=NODE_ENV=production
Environment=PORT=${FRONTEND_PORT}
Environment=NEXT_PUBLIC_API_URL=http://${SERVER_IP}:${BACKEND_PORT}
ExecStart=$(command -v npm) run start -- -p ${FRONTEND_PORT} -H 0.0.0.0
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable --now hr-portal-api.service
  systemctl enable --now hr-portal-web.service
}

open_firewall_if_present() {
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi active; then
    log "Opening UFW ports ${BACKEND_PORT} and ${FRONTEND_PORT}..."
    ufw allow "${BACKEND_PORT}/tcp" >/dev/null || true
    ufw allow "${FRONTEND_PORT}/tcp" >/dev/null || true
  fi
}

print_summary() {
  local ip="$1"
  echo
  echo "============================================================"
  echo -e "${GREEN}HR Portal is running (IP only — no domain)${NC}"
  echo "============================================================"
  echo "  Frontend : http://${ip}:${FRONTEND_PORT}"
  echo "  API      : http://${ip}:${BACKEND_PORT}"
  echo "  API docs : http://${ip}:${BACKEND_PORT}/docs"
  echo "  Health   : http://${ip}:${BACKEND_PORT}/api/health"
  echo
  echo "  Install  : ${INSTALL_DIR}"
  echo "  DB       : ${DB_NAME} / user ${DB_USER}"
  echo "  DB pass  : ${DB_PASSWORD}"
  echo
  if [[ "${SEED}" == "true" ]]; then
    echo "  Demo login (change immediately):"
    echo "    Email    : admin@hrportal.local"
    echo "    Password : Admin@12345"
    echo
  fi
  echo "  Services:"
  echo "    systemctl status hr-portal-api"
  echo "    systemctl status hr-portal-web"
  echo "    journalctl -u hr-portal-api -f"
  echo "    journalctl -u hr-portal-web -f"
  echo "============================================================"
}

main() {
  need_root
  SERVER_IP="$(detect_server_ip)"
  log "Server IP: ${SERVER_IP}"

  install_system_deps
  clone_or_update
  setup_postgres
  setup_backend "${SERVER_IP}"
  setup_frontend "${SERVER_IP}"
  install_systemd_units
  open_firewall_if_present

  # Quick health check
  sleep 2
  if curl -fsS "http://127.0.0.1:${BACKEND_PORT}/api/health" >/dev/null 2>&1; then
    log "API health check OK"
  else
    warn "API not responding yet — check: journalctl -u hr-portal-api -n 50"
  fi

  print_summary "${SERVER_IP}"
}

main "$@"
