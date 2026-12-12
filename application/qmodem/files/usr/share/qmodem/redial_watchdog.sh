#!/bin/sh
WATCHDOG_DIR=/var/run/qmodem/redial-watchdog

running_modems() {
    ubus call service list '{"name":"qmodem_network"}' | jq -r '
        (.qmodem_network.instances // {}) | to_entries[]
        | select(.value.running == true and (.key | startswith("modem_")))
        | [.key[6:], .value.pid] | @tsv'
}

redial_offline_modem() (
    local section=$1 pid=$2 uptime now previous
    mkdir -p "$WATCHDOG_DIR" || return 0
    exec 9>"$WATCHDOG_DIR/$section.redial.lock"
    flock -n 9 || return 0
    read -r uptime _ </proc/uptime || return 0
    now=${uptime%%.*}
    previous=$(cat "$WATCHDOG_DIR/$section.last" 2>/dev/null)
    case "$previous" in ''|*[!0-9]*) previous=;; esac
    [ -z "$previous" ] || [ "$((now - previous))" -ge 300 ] || return 0
    running_modems | awk -v section="$section" -v pid="$pid" '$1 == section && $2 == pid { found = 1 } END { exit !found }' || return 0
    printf '%s\n' "$now" >"$WATCHDOG_DIR/$section.last" || return 0
    logger -t qmodem_redial_watchdog "$section has no usable IPv4 or IPv6 address; redialing"
    /etc/init.d/qmodem_network redial "$section" 9>&- ||
        logger -t qmodem_redial_watchdog "$section redial command failed"
)

check_modems() {
    local mode=$1 target=${2:-} modems interfaces section pid ipv4 ipv6 health
    [ "$(uci -q get qmodem.main.enable_dial)" != 0 ] || return 0
    modems=$(running_modems) || return 0
    [ -n "$modems" ] || return 0
    interfaces=$(ubus call network.interface dump) || return 0

    printf '%s\n' "$modems" | while read -r section pid; do
        [ -z "$target" ] || [ "$section" = "$target" ] || continue
        qmodem_valid_instance "$section" || continue
        [ "$(uci -q get "qmodem.$section.enable_dial")" != 0 ] || continue
        [ "$(uci -q get "qmodem.$section.state")" != disabled ] || continue
        [ "$(uci -q get "qmodem.$section.network_bridge")" != 1 ] || continue

        ipv4= ipv6=
        [ "$(uci -q get "network.$section.modem_config")" != "$section" ] || ipv4=$section
        [ "$(uci -q get "network.${section}v6.modem_config")" != "$section" ] || ipv6=${section}v6
        [ -n "$ipv4$ipv6" ] || continue
        health=$(printf '%s' "$interfaces" | jq -er --arg v4 "$ipv4" --arg v6 "$ipv6" '
            if (.interface | type) != "array" then empty else
                [.interface[] | select(.interface == $v4 or .interface == $v6)]
                | if any(.[]; .up == true and (
                    ((."ipv4-address" // []) | length) > 0 or
                    any(."ipv6-address"[]?; (.address // "") | ascii_downcase | startswith("fe80:") | not) or
                    ((."ipv6-prefix" // []) | length) > 0
                  )) then "healthy" else "offline" end
            end') || continue

        if [ "$mode" = check ]; then
            printf '%s %s\n' "$section" "$health"
        elif [ "$health" = offline ] && [ -n "$pid" ]; then
            redial_offline_modem "$section" "$pid"
        fi
    done
}

event() (
    . /usr/share/qmodem/instance.sh
    qmodem_valid_instance "$1" || return 0
    mkdir -p "$WATCHDOG_DIR" || return 0
    exec 8>"$WATCHDOG_DIR/$1.event.lock"
    flock -n 8 || return 0
    sleep 10
    ubus call service list '{"name":"qmodem_redial_watchdog"}' | jq -e '
        any(.qmodem_redial_watchdog.instances[]?; .running == true)' >/dev/null || return 0
    check_modems event "$1" 8>&-
)

check() {
    . /usr/share/qmodem/instance.sh
    check_modems check
}

watch() {
    . /usr/share/qmodem/instance.sh
    while sleep 300; do
        check_modems watch
    done
}

case "$1" in
    watch|check|event) action=$1; shift; "$action" "$@";;
    *) exit 2;;
esac
