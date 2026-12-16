/* Run after every change:  node dev/check.mjs
   Writes the import lines of js/*.js (they are generated: never edit them by hand) and reports names that do not exist,
   imported variables that are changed from outside, exports nobody uses and data-act names without an action. */
import fs from 'fs';import path from 'path';import { createRequire } from 'module';import { fileURLToPath } from 'url';
const need=createRequire(process.env.NPM||import.meta.url),acorn=need('acorn'),scope=need('eslint-scope'),G=need('globals');
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'../js')+path.sep,LEAF=['extend.js','schema.js'],known=new Set([...Object.keys(G.browser),...Object.keys(G.es2024||G.es2021)]);
const START='/* imports (written by dev/check.mjs) */\n',files={},owner={},bad=[];
const opts={ecmaVersion:2024,sourceType:'module',ranges:true};
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js'))){
  let s=fs.readFileSync(dir+f,'utf8');s=s.replace(/\/\* imports \(written[^\n]*\n(import \{[^\n]*\n)*/,'');
  files[f]={s};const ast=acorn.parse(s,opts);files[f].ast=ast;
  for(const n of ast.body)if(n.type==='ExportNamedDeclaration')for(const d of n.declaration.declarations?n.declaration.declarations.map(d=>d.id.name):[n.declaration.id.name]){if(owner[d])bad.push(`${d}: exported by ${owner[d]} and ${f}`);owner[d]=f}
}
const used=new Set();
for(const f of fs.readdirSync(dir+'lib'))for(const m of fs.readFileSync(dir+'lib/'+f,'utf8').matchAll(/^import \{([^}]*)\} from '\.\.\//gm))m[1].split(',').forEach(n=>used.add(n.trim()));
for(const[f,x]of Object.entries(files)){
  const m=scope.analyze(x.ast,{ecmaVersion:2022,sourceType:'module'}),by={};
  for(const r of m.globalScope.through){const n=r.identifier.name;
    if(owner[n]&&owner[n]!==f){(by[owner[n]]=by[owner[n]]||new Set()).add(n);used.add(n);if(r.isWrite())bad.push(`${f}: changes ${n}, which belongs to ${owner[n]}`)}
    else if(!known.has(n))bad.push(`${f}: ${n} is not defined`)}
  const line=Object.entries(by).sort().map(([o,s])=>`import { ${[...s].sort().join(', ')} } from './${o}';\n`).join('');
  const head=/^(\/\*[\s\S]*?\*\/\n)?/.exec(x.s)[0];
  fs.writeFileSync(dir+f,head+(line?START+line:'')+x.s.slice(head.length));
  for(const sc of m.scopes)for(const v of sc.variables)if(v.defs.length&&!v.references.length&&!['Parameter','ImportBinding','CatchClause'].includes(v.defs[0].type)&&!owner[v.name])bad.push(`${f}: ${v.name} is never used`);
}
for(const n of Object.keys(owner))if(!used.has(n)){const own=files[owner[n]].s.split(new RegExp(`\\b${n.replace('$','\\$')}\\b`)).length-1;bad.push(`${owner[n]}: export ${n} is not used elsewhere${own<2?' nor here':''}`)}
const all=Object.values(files).map(x=>x.s).join('\n'),lib=fs.readFileSync(dir+'../index.html','utf8');
const acts=new Set([...(all+lib).matchAll(/data-act="([\w]+)"|act: '(\w+)'|run\('(\w+)'/g)].map(m=>m[1]||m[2]||m[3]));
for(const a of acts)if(!new RegExp(`(^|[\\s{,'])${a}('|\\b)\\s*(:|,|\\]| })`,'m').test(all.replace(/data-act="\w+"|act: '\w+'|run\('\w+'/g,'')))bad.push(`no action "${a}"`);
/* Files needed at the start are fetched at once instead of one after the other. */
const start=new Set(),walk=f=>{if(start.has(f))return;start.add(f);for(const m of fs.readFileSync(dir+f,'utf8').matchAll(/^import [^\n]*'\.\/([^']+)';/gm))walk(m[1])};walk('main.js');
fs.writeFileSync(dir+'../index.html',lib.replace(/(<!-- preload [^\n]*\n)[\s\S]*?(<!-- \/preload)/,(_,a,b)=>a+[...start].map(f=>`<link rel="modulepreload" href="js/${f}">\n`).join('')+b));
console.log(`${start.size} files at the start, ${Math.round([...start].reduce((n,f)=>n+fs.statSync(dir+f).size,0)/1024)} KB of code`);
console.log(bad.length?bad.join('\n'):'ok');process.exitCode=bad.length?1:0;
