'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const source=fs.readFileSync(path.join(__dirname,'../../../application/qmodem/files/usr/share/qmodem/sync_network_autostart.sh'),'utf8');
const shell=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'/bin/sh';
function check(setting,enabled){const script=`uci() { [ "$SETTING" != absent ] || return 1; printf '%s' "$SETTING"; }
service_action() { if [ "$1" = enabled ]; then [ "$INIT_ENABLED" = 1 ]; else echo "$1"; fi; }
`+source.replaceAll('/etc/init.d/qmodem_network','service_action');
const r=spawnSync(shell,['-c',script],{encoding:'utf8',env:{...process.env,SETTING:setting,INIT_ENABLED:enabled}});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
assert.equal(check('absent','1'),'');assert.equal(check('absent','0'),'');
assert.equal(check('1','0'),'enable');assert.equal(check('1','1'),'');
assert.equal(check('0','1'),'disable');assert.equal(check('0','0'),'');
assert.equal(check('invalid','1'),'');
assert(!/\b(stop|restart)\b/.test(source));
console.log('PASS: applied autostart synchronizes boot only, preserves existing settings and performs no service start/stop');
