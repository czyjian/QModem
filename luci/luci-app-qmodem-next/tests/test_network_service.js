'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../htdocs/luci-static/resources/qmodem/network_service.js'),'utf8');
const viewSource=fs.readFileSync(path.join(__dirname,'../htdocs/luci-static/resources/view/qmodem/network_config.js'),'utf8');
function adapter(methods,replies){const calls=[];const rpc={list:async()=>methods,declare:spec=>(...args)=>{calls.push([spec.object,spec.method,...args]);const value=replies[spec.object+'.'+spec.method];return value instanceof Error?Promise.reject(value):Promise.resolve(value);}};return {api:new Function('rpc','L',source)(rpc,{Class:{extend:x=>x}}),calls};}
function E(tag,attrs={},children){return {tag,attrs,children:Array.isArray(children)?children:[children]};}
function makeView(service,notices=[]){return new Function('view','document','E','L','_','networkService','ui',viewSource)({extend:x=>x},{head:{appendChild(){}},getElementById:()=>({})},E,{resource:x=>x,env:{},hasViewPermission:()=>true,bind:(fn,obj)=>fn.bind(obj)},x=>x,service,{createHandlerFn:(self,fn)=>fn.bind(self),addNotification:(_node,node,type)=>notices.push({node,type})});}
(async()=>{
 let a=adapter({rc:{init:{},list:{}},luci:{setInitAction:{}}},{'rc.init':0,'rc.list':{qmodem_network:{enabled:true,running:false}}});
 await a.api.action('disable');assert.equal((await a.api.status()).running,false);assert.deepEqual(a.calls[0],['rc','init','qmodem_network','disable']);assert(!a.calls.some(x=>x[0]==='luci'));
 a=adapter({luci:{setInitAction:{},getInitList:{}},service:{list:{}}},{'luci.setInitAction':{result:true},'luci.getInitList':{qmodem_network:{enabled:'1'}},'service.list':{qmodem_network:{instances:{modem_1:{running:true}}}}});
 await a.api.action('stop');assert.deepEqual(await a.api.status(),{enabled:true,running:true});assert(a.calls.some(x=>x[0]==='service'));
 a=adapter({luci:{setInitAction:{}}},{'luci.setInitAction':{result:false}});await assert.rejects(a.api.action('disable'),/failed/);
 a=adapter({rc:{init:{}},luci:{setInitAction:{}}},{'rc.init':1,'luci.setInitAction':{result:true}});await assert.rejects(a.api.action('stop'),/failed/);assert.equal(a.calls.length,1);
 a=adapter({rc:{init:{}}},{'rc.init':new Error('Permission denied')});await assert.rejects(a.api.action('stop'),/Permission denied/);assert.equal(a.calls.length,1);
 await assert.rejects(a.api.action('invalid'),/Unsupported/);
 const view=makeView({});
 const running=view.renderRcControls({running:true,enabled:false},false).children[1].children;
 assert.deepEqual(running.map(x=>x.attrs.id),['rc-stop-button','rc-restart-button']);
 assert(running.every(x=>x.attrs.disabled===null), 'LuCI must omit the disabled attribute on enabled buttons');
 view.rcActionPending=true;assert.equal(view.renderRcControls({running:true,enabled:true},false).children[1].children[0].attrs.disabled,true);view.rcActionPending=false;
 const boot=view.renderRcControls({running:true,enabled:false},true);assert.equal(boot.tag,'input');assert.equal(boot.attrs.type,'checkbox');assert.equal(boot.attrs.checked,null);assert.equal(boot.attrs.disabled,null);
 let checkboxAction;view.performRcAction=action=>{checkboxAction=action;};boot.attrs.change({currentTarget:{checked:true}});assert.equal(checkboxAction,'enable');boot.attrs.change({currentTarget:{checked:false}});assert.equal(checkboxAction,'disable');
 const notices=[];let actionCalls=0,resolve;
 const pending=new Promise(r=>resolve=r);
 const ui=makeView({action:()=>{actionCalls++;return pending;}},notices);ui.renderRcStatus=()=>{};ui.updateRcStatus=async()=>({enabled:false,running:true});
 const first=ui.performRcAction('disable');await ui.performRcAction('disable');assert.equal(actionCalls,1);resolve(true);await first;assert.equal(notices[0].type,undefined);assert.equal(ui.rcActionPending,false);
 const failedNotices=[];const failed=makeView({action:async()=>{throw new Error('Rejected');}},failedNotices);failed.renderRcStatus=()=>{};failed.updateRcStatus=async()=>({enabled:true,running:true});await failed.performRcAction('stop');assert.equal(failedNotices.length,1);assert.equal(failedNotices[0].type,'error');
 const unchanged=[];const noChange=makeView({action:async()=>true},unchanged);noChange.renderRcStatus=()=>{};noChange.updateRcStatus=async()=>({enabled:true,running:true});await noChange.performRcAction('disable');assert.equal(unchanged[0].type,'error');
 console.log('PASS: modern/legacy service APIs, return values, permissions, independent controls, duplicate actions and truthful feedback');
})().catch(error=>{console.error(error);process.exit(1);});
