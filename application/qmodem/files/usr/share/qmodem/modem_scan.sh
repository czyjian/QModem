#!/bin/sh

action="$1"
config="$2"
slot_type="$3"
delay="$4"

case "$slot_type" in
    --delay)
        delay="$4"
        slot_type=""
        ;;
esac

scanc()
{
    /usr/bin/modem_scanc "$@"
    rc=$?
    if [ "$rc" -eq 2 ] && [ -x /etc/init.d/qmodem_init ]; then
        /etc/init.d/qmodem_init start >/dev/null 2>&1
        sleep 1
        /usr/bin/modem_scanc "$@"
        rc=$?
    fi
    return "$rc"
}

pcie_modem_may_be_present()
{
    [ -e "$1" ] || return 1
    # A slot address can be reused by a USB host controller after a swap.
    case "$(cat "$1/class" 2>/dev/null)" in
        0x0c03??) return 1 ;;
    esac
    return 0
}

case "$action" in
    pcie-remove)
        slot="$config"
        case "$slot" in
            [0-9a-f][0-9a-f][0-9a-f][0-9a-f]:[0-9a-f][0-9a-f]:[0-9a-f][0-9a-f].[0-7]) ;;
            *) exit 1 ;;
        esac
        sysroot="${QMODEM_SYSFS_ROOT:-/sys}"
        [ -d "$sysroot/bus/pci/devices" ] || exit 0
        pci_path="$sysroot/bus/pci/devices/$slot"
        section=$(printf '%s' "$slot" | tr ':.' '__')
        [ "$(uci -q get "qmodem.$section.data_interface")" = pcie ] || exit 0
        [ "$(uci -q get "qmodem.$section.state")" != disabled ] || exit 0
        pcie_modem_may_be_present "$pci_path" && exit 0
        scanc disable "$slot" 0
        exit $?
        ;;
    add)
        [ -n "$config" ] && [ -n "$slot_type" ] || exit 1
        scanc add "$config" "$slot_type" "${delay:-0}"
        exit $?
        ;;
    remove)
        [ -n "$config" ] || exit 1
        scanc remove "$config" "${delay:-0}"
        exit $?
        ;;
    disable)
        [ -n "$config" ] || exit 1
        scanc disable "$config" "${delay:-0}"
        exit $?
        ;;
    scan)
        # Old format: modem_scan.sh scan [delay] [usb|pcie]
        # Also accept: modem_scan.sh scan [usb|pcie|all]
        case "$config" in
            usb|pcie|all)
                scanc scan "$config" "${delay:-0}"
                exit $?
                ;;
        esac
        if [ -n "$config" ] && [ "$config" -gt 0 ] 2>/dev/null; then
            delay="$config"
        fi
        case "$slot_type" in
            usb|pcie)
                scanc scan "$slot_type" "${delay:-0}"
                exit $?
                ;;
            *)
                scanc scan all "${delay:-0}"
                exit $?
                ;;
        esac
        ;;
    *)
        echo "Usage: $0 add <slot> <usb|pcie> [delay] | remove <section> [delay] | disable <slot> [delay] | scan [delay] [usb|pcie]" >&2
        exit 1
        ;;
esac
