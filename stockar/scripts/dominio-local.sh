#!/bin/sh
# Deja http://stockar/ como dirección única de StockAR en macOS (ver docs/acceso-stockar.md):
#   1. /etc/hosts: stockar -> 127.0.0.1
#   2. pf (firewall de macOS): redirige 127.0.0.1:80 al puerto de Vite.
#   3. Un servicio de launchd vuelve a cargar esa redirección en cada arranque de la Mac.
# Se corre una sola vez (necesita sudo). "desactivar" deshace todo.
#
# Uso: sh scripts/dominio-local.sh activar | desactivar | estado
set -eu

PORT="${STOCKAR_PORT:-5173}"
ANCHOR="com.apple/stockar" # macOS evalúa las reglas rdr de los anchors com.apple/*
HOSTS_LINE="127.0.0.1 stockar"
LABEL="com.stockar.pf"
PLIST="/Library/LaunchDaemons/$LABEL.plist"
RULE="rdr pass on lo0 inet proto tcp from any to 127.0.0.1 port 80 -> 127.0.0.1 port $PORT"

hosts_ok() {
  grep -qE '^[[:space:]]*127\.0\.0\.1[[:space:]]+stockar([[:space:]]|$)' /etc/hosts
}

flush_dns() {
  sudo dscacheutil -flushcache
  sudo killall -HUP mDNSResponder
}

# Servicio de arranque: espera a que macOS cargue su propio /etc/pf.conf y después
# carga la regla de StockAR en su anchor y habilita pf.
plist() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>-c</string>
    <string>sleep 10; echo '$RULE' | /sbin/pfctl -a $ANCHOR -f - ; /sbin/pfctl -E</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardErrorPath</key>
  <string>/var/log/stockar-pf.log</string>
</dict>
</plist>
EOF
}

case "${1:-}" in
  activar)
    if hosts_ok; then
      echo "hosts: ya tiene '$HOSTS_LINE'"
    else
      echo "$HOSTS_LINE" | sudo tee -a /etc/hosts >/dev/null
      echo "hosts: agregado '$HOSTS_LINE'"
    fi
    flush_dns

    # Redirección inmediata (sin esperar a reiniciar).
    echo "$RULE" | sudo pfctl -a "$ANCHOR" -f - 2>/dev/null
    sudo pfctl -E 2>/dev/null >/dev/null || true
    echo "pf: 127.0.0.1:80 -> 127.0.0.1:$PORT"

    # Redirección permanente: se vuelve a cargar en cada arranque.
    plist | sudo tee "$PLIST" >/dev/null
    sudo chown root:wheel "$PLIST"
    sudo chmod 644 "$PLIST"
    sudo launchctl bootout system "$PLIST" 2>/dev/null || true
    sudo launchctl bootstrap system "$PLIST"
    echo "launchd: $LABEL instalado (se carga en cada arranque)"
    echo "Listo: StockAR queda en http://stockar/ (con npm run dev corriendo en frontend/)."
    ;;
  desactivar)
    sudo launchctl bootout system "$PLIST" 2>/dev/null || true
    sudo rm -f "$PLIST"
    echo "launchd: $LABEL quitado"
    sudo pfctl -a "$ANCHOR" -F all 2>/dev/null || true
    echo "pf: redirección quitada"
    if hosts_ok; then
      sudo sed -i '' -E '/^[[:space:]]*127\.0\.0\.1[[:space:]]+stockar[[:space:]]*$/d' /etc/hosts
      flush_dns
      echo "hosts: quitada la entrada de stockar"
    fi
    ;;
  estado)
    if hosts_ok; then echo "hosts: ok (stockar -> 127.0.0.1)"; else echo "hosts: falta la entrada de stockar"; fi
    if [ -f "$PLIST" ]; then echo "launchd: $LABEL instalado"; else echo "launchd: $LABEL no instalado"; fi
    echo "pf (requiere sudo):"
    sudo pfctl -a "$ANCHOR" -s nat 2>/dev/null || echo "  sin reglas"
    ;;
  plist)
    # Muestra el servicio de arranque que instala "activar", sin instalar nada.
    plist
    ;;
  *)
    echo "Uso: sh scripts/dominio-local.sh activar | desactivar | estado | plist" >&2
    exit 1
    ;;
esac
