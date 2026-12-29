/** Runs before the app's JavaScript loads, so data and code download at the same time. */
export const BOOT_SCRIPT = `(function(){
try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}
window.__boot=fetch("/api/bootstrap").then(function(r){if(!r.ok)throw 0;return r.json()});window.__boot.catch(function(){});
var m=/^\\/chats\\/([0-9a-f]{24})$/.exec(location.pathname);
if(m){window.__chat={id:m[1],data:fetch("/api/chats/"+m[1]).then(function(r){return r.ok?r.json():null})};window.__chat.data.catch(function(){})}
})()`;
