#!/bin/sh
# Called after qmodem configuration is committed by Save & Apply.
# An absent option preserves the pre-existing init-script setting.
value=$(uci -q get qmodem.main.network_autostart) || exit 0
case "$value" in
    1) /etc/init.d/qmodem_network enabled || /etc/init.d/qmodem_network enable ;;
    0) if /etc/init.d/qmodem_network enabled; then /etc/init.d/qmodem_network disable; fi ;;
    *) exit 0 ;;
esac
