# Git Bash helper, sourced from ~/.bashrc:  source /c/code/ForgeAi/scripts/forgeai-docker.sh
# 1. Any docker command starts Docker Desktop first when it is not running (instead of the
#    "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine" error).
# 2. `docker compose up -d` in the ForgeAi folder also starts the dashboard (it runs on the host, not in Docker),
#    through scripts/start_forgeai.ps1, which is safe to run again.
_FORGEAI_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

docker() {
  case "$1" in
    ""|desktop|context|version|help|login|logout|-h|--help|-v|--version) ;;
    *)
      if ! command docker info >/dev/null 2>&1; then
        echo "Docker Desktop is not running; starting it (this can take a minute)..."
        command docker desktop start --timeout 300 || { echo "Docker Desktop did not start."; return 1; }
      fi
      ;;
  esac

  local here root a up= detached=
  here="$(pwd -P | tr '[:upper:]' '[:lower:]')"
  root="$(printf '%s' "$_FORGEAI_ROOT" | tr '[:upper:]' '[:lower:]')"
  if [ "$1" != compose ] || [ "$here" != "$root" ]; then command docker "$@"; return $?; fi

  # In the ForgeAi folder, run compose from the exact folder name: a path typed in another letter case
  # (/c/code/forgeai) looks like a different mount to Docker and recreates the voice container.
  (cd "$_FORGEAI_ROOT" && command docker "$@") || return $?

  # Only for a detached `compose up`.
  for a in "$@"; do
    case "$a" in up) up=1 ;; -d|--detach) detached=1 ;; esac
  done
  [ -n "$up" ] && [ -n "$detached" ] || return 0
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$_FORGEAI_ROOT/scripts/start_forgeai.ps1")"
}
