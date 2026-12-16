
(()=>{const use=window.claude.use;window.__S={mode:'ok',calls:[],delay:120};
const J=(n,tag,sum)=>JSON.stringify({flashcards:Array.from({length:n},(_,k)=>({question:`Distinct ${tag} ${'abcdefghijklmnopqrstuvwxyz'[k].repeat(5)} question?`,answer:'A `x = y`',topic:'T',source:'page '+(window.__S.src||2),quote:'Reynolds number compares inertia and viscous forces (item '+(window.__S.src||2)+'.3)'})),...(sum?{summary:{title:'Sum',sections:[{heading:'H '+tag,content:'C',source:'page 2',quote:'Reynolds number compares inertia and viscous forces (item 2.1)'}]}}:{})});
const sample=async(p,o={})=>{const S=window.__S,c={p,n:(o.images||[]).length,types:(o.images||[]).map(b=>b.type+b.size),cache:o.cache};S.calls.push(c);const idx=S.calls.length;
 const wait=ms=>new Promise((ok,no)=>{const t=setTimeout(ok,ms);o.signal&&o.signal.addEventListener('abort',()=>{clearTimeout(t);no({code:'cancelled'})})});
 if(o.signal&&o.signal.aborted)throw{code:'cancelled'};
 await wait(S.delay);const mode=typeof S.mode==='function'?S.mode(idx):S.mode;
 if(mode.startsWith('err:'))throw{code:mode.slice(4),message:'x'};
 if(mode==='garbage')return{text:'Sorry, no.',truncated:false};
 const n=+(/Exactly (\d+) flashcard/.exec(p)||[0,0])[1],sum=/summary section|One summary/.test(p),t=J(n,'t'+idx,sum);
 if(mode==='cut'&&n&&sum)return{text:t.slice(0,50),truncated:true};
 o.onText&&o.onText({text:t.slice(0,t.length/2),delta:''});await wait(S.delay);o.onText&&o.onText({text:t,delta:''});return{text:'```json\n'+t+'\n```',truncated:false}};
sample.limits=async()=>({maxPromptBytes:262144,images:{maxCount:window.__max||10,maxInputBytes:2e7,mediaTypes:['image/jpeg']}});
window.claude={use:async n=>n==='sample'?(localStorage.getItem('nosample')?null:sample):use(n)};})();
