(()=>{const D=window.__D=JSON.parse(localStorage.getItem('D')||'null')||__SEED__;const L=[];window.__calls=[];
const save=()=>localStorage.setItem('D',JSON.stringify(D));
const snap=(p)=>({id:p.split('/').pop(),exists:p in D,data:()=>D[p]?JSON.parse(JSON.stringify(D[p])):undefined});
const coll=c=>Object.keys(D).filter(k=>k.startsWith(c+'/')&&k.split('/').length===c.split('/').length+1);
const fire=p=>{save();const c=p.split('/').slice(0,-1).join('/');L.filter(l=>l.c===c).forEach(l=>setTimeout(()=>l.f({docs:coll(c).map(snap),metadata:{fromCache:false}}),5))};
const doc=p=>{if(p.split('/').length%2)throw TypeError(p);return{id:p,get:async()=>snap(p),
 set:async v=>{if(JSON.stringify(v).length>262144)throw{code:'invalid_argument'};if(window.__failSet&&p.startsWith(window.__failSet))throw{code:'unavailable'};D[p]=JSON.parse(JSON.stringify(v));fire(p)},
 update:async v=>{if(!D[p])throw{code:'invalid_argument'};Object.assign(D[p],v);fire(p)},delete:async()=>{delete D[p];fire(p)}}};
const db={doc,collection:c=>{if(c.split('/').length%2===0)throw TypeError(c);return{doc:i=>doc(c+'/'+i),onSnapshot:f=>{L.push({c,f});setTimeout(()=>f({docs:coll(c).map(snap),metadata:{fromCache:false}}),5);return()=>{}}}}};
const assets={list:async()=>({assets:(await (await fetch('/list')).json()).map(id=>({id})),usage:{}}),upload:async(b,o)=>{const r=await fetch('/up',{method:'POST',body:b});const id=await r.text();__calls.push(['up',id,o.type]);return{id}},delete:async id=>{__calls.push(['del',id]);await fetch('/del/'+id,{method:'POST'});return{deleted:true}}};
window.claude={use:async n=>({db,assets,downloads:window.__nodl?null:{save:async o=>{if(window.__decline)throw{code:'declined'};await fetch('/save/'+o.filename,{method:'POST',body:o.data});return{status:'saved'}}}})[n]||null};
})();
