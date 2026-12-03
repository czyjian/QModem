"use strict";
"require rpc";
var rcAction = rpc.declare({object:'rc',method:'init',params:['name','action'],reject:true});
var oldAction = rpc.declare({object:'luci',method:'setInitAction',params:['name','action'],reject:true});
var rcList = rpc.declare({object:'rc',method:'list',params:['name'],reject:true});
var oldList = rpc.declare({object:'luci',method:'getInitList',params:['name'],reject:true});
var services = rpc.declare({object:'service',method:'list',params:['name'],reject:true});
var capabilities;
function methods() {
 if(!capabilities) capabilities=rpc.list('rc','luci','service').catch(function(error){capabilities=null;throw error;});
 return capabilities;
}
function available(all,object,method) {return !!(all[object] && Object.prototype.hasOwnProperty.call(all[object],method));}
function flag(value) {return value===true || value==='true' || value===1 || value==='1';}
function status() {
 return methods().then(function(all){
  var modern=available(all,'rc','list');
  if(!modern && !available(all,'luci','getInitList')) throw new Error('Service status interface is unavailable');
  return (modern?rcList:oldList)('qmodem_network').then(function(data){
   var item=data && data.qmodem_network;
   if(!item || typeof item!=='object') throw new Error('Invalid service status response');
   var result={enabled:flag(item.enabled),running:item.running==null?null:flag(item.running)};
   if(result.running!=null || !available(all,'service','list')) return result;
   return services('qmodem_network').then(function(data){
    var instances=((data || {}).qmodem_network || {}).instances || {};
    result.running=Object.keys(instances).some(function(key){return flag(instances[key].running);});
    return result;
   });
  });
 });
}
function action(action) {
 if(['start','stop','restart','enable','disable'].indexOf(action)<0) return Promise.reject(new Error('Unsupported service action'));
 return methods().then(function(all){
  var modern=available(all,'rc','init');
  if(!modern && !available(all,'luci','setInitAction')) throw new Error('Service control interface is unavailable');
  return (modern?rcAction:oldAction)('qmodem_network',action).then(function(result){
   var success=modern?result===0:result===true || !!(result && result.result===true);
   if(!success) throw new Error('Service action failed');
   return true;
  });
 });
}
return L.Class.extend({status:status,action:action});
