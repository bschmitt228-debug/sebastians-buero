'use strict';
const fs = require('node:fs');
const path = require('node:path');
function regression(html){
 const results=[];const test=(name,fn)=>{fn();results.push(name)};
 const assert=(c,msg='assertion failed')=>{if(!c)throw Error(msg)};
 const throws=(fn,pattern)=>{let err;try{fn()}catch(e){err=e}assert(err&&(!pattern||pattern.test(err.message)),`Expected error ${pattern}, got ${err?.message}`)};
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 test('Full JavaScript parses',()=>{new Function(script)});
 const core=script.match(/\/\* STORAGE_CORE_BEGIN \*\/([\s\S]*?)\/\* STORAGE_CORE_END \*\//)[1];
 const create=new Function(core+';return createStorageCore;')();
 const P='projektzentrale.v1',B='buero',J='sebastians-buero.transaction.v1',A='sebastians-buero.recovery.v1';
 class Memory{
  constructor(initial={}){this.data=new Map(Object.entries(initial));this.fail=()=>false}
  getItem(k){return this.data.get(k)??null}
  setItem(k,v){if(this.fail('set',k,v))throw Error('simulated storage error');this.data.set(k,String(v))}
  removeItem(k){if(this.fail('remove',k))throw Error('simulated storage error');this.data.delete(k)}
 }
 const original={ [P]:'{"version":1,"projects":[],"tasks":[],"events":[],"budgets":[],"docs":[]}',[B]:'[]' };
 const sample={ [P]:'{"version":1,"projects":[],"tasks":[],"events":[],"budgets":[],"docs":[]}',[B]:'[{"area":"Aufgaben","text":"TEST ONLY","due":"","done":false}]' };
 test('Empty store uses original keys without seed data',()=>{const m=new Memory(),s=create(m);assert(s.snapshot()[P]===null&&s.snapshot()[B]===null);assert(m.data.size===0)});
 test('Existing raw data remains byte-for-byte unchanged on read',()=>{const m=new Memory(sample),s=create(m);assert(s.snapshot()[P]===sample[P]&&s.snapshot()[B]===sample[B]);assert(m.data.size===2)});
 test('Successful single write leaves the other store unchanged',()=>{const m=new Memory(original),s=create(m);s.commit(s.snapshot(),{[B]:sample[B]});assert(m.getItem(B)===sample[B]&&m.getItem(P)===original[P]&&m.getItem(J)===null)});
 test('Two stale clients cannot overwrite newer data',()=>{const m=new Memory(original),s=create(m),other=create(m),a=s.snapshot(),b=other.snapshot();s.commit(a,{[B]:sample[B]});throws(()=>other.commit(b,{[P]:'new'}),/anderen Tab/);assert(m.getItem(B)===sample[B]&&m.getItem(P)===original[P])});
 test('Successful combined restore preserves both keys and removes journal',()=>{const m=new Memory(original),s=create(m);s.commit(s.snapshot(),{[P]:'new-p',[B]:'new-b'});assert(m.getItem(P)==='new-p'&&m.getItem(B)==='new-b'&&m.getItem(J)===null)});
 test('Failure of second write rolls back both stores',()=>{const m=new Memory(original),s=create(m);m.fail=(op,k,v)=>op==='set'&&k===B&&v==='new-b';throws(()=>s.commit(s.snapshot(),{[P]:'new-p',[B]:'new-b'}),/wiederhergestellt/);assert(m.getItem(P)===original[P]&&m.getItem(B)===original[B]&&m.getItem(J)===null)});
 test('Journal creation failure leaves data unchanged',()=>{const m=new Memory(original),s=create(m);m.fail=(op,k)=>op==='set'&&k===J;throws(()=>s.commit(s.snapshot(),{[P]:'new-p',[B]:'new-b'}));assert(m.getItem(P)===original[P]&&m.getItem(B)===original[B])});
 test('Interrupted transaction is recovered on next startup',()=>{const m=new Memory({...original,[P]:'new-p',[J]:JSON.stringify({version:1,before:original})}),s=create(m);assert(s.recover());assert(m.getItem(P)===original[P]&&m.getItem(B)===original[B]&&m.getItem(J)===null)});
 test('Rollback failure retains journal and blocks ordinary writes',()=>{const m=new Memory(original),s=create(m);m.fail=(op,k,v)=>op==='set'&&((k===B&&v==='new-b')||(k===P&&v===original[P]));throws(()=>s.commit(s.snapshot(),{[P]:'new-p',[B]:'new-b'}),/Journal erhalten/);assert(m.getItem(J)!==null);throws(()=>s.commit(s.snapshot(),{[B]:'another'}),/Offene Speichertransaktion/);m.fail=()=>false;assert(s.recover());assert(m.getItem(P)===original[P]&&m.getItem(B)===original[B]&&m.getItem(J)===null)});
 test('Malformed journal retained without touching originals',()=>{const m=new Memory({...original,[J]:'broken'}),s=create(m);throws(()=>s.recover());assert(m.getItem(J)==='broken'&&m.getItem(P)===original[P]);assert(s.emergency().journal==='broken')});
 test('Corrupted originals exported and archived exactly',()=>{const m=new Memory({[P]:'broken{',[B]:'[broken'}),s=create(m);const before=s.snapshot();assert(s.emergency().original[P]==='broken{');s.preserve(before,'test');s.commit(before,{[P]:original[P],[B]:original[B]});const a=JSON.parse(m.getItem(A));assert(a[0].original[P]==='broken{'&&a[0].original[B]==='[broken')});
 test('Archive write failure prevents replacement',()=>{const m=new Memory({[P]:'broken'}),s=create(m);m.fail=(op,k)=>op==='set'&&k===A;throws(()=>s.preserve(s.snapshot(),'test'));assert(m.getItem(P)==='broken')});
 test('Recovery preserves originally missing keys',()=>{const before={[P]:null,[B]:null};const m=new Memory({[P]:'partial',[J]:JSON.stringify({version:1,before})}),s=create(m);assert(s.recover());assert(m.getItem(P)===null&&m.getItem(B)===null)});
 test('Legacy entry format and all 16 areas preserved',()=>{const source=script.match(/function validateLegacy\(rows\)\{[^\n]+/)[0];const validate=new Function(source+';return validateLegacy;')();const a=JSON.parse(sample[B]);assert(validate(a)===a);throws(()=>validate([{area:'Aufgaben'}]));const areas=new Function(script.match(/const areas=\[[^\n]+/)[0]+';return areas;')();assert(areas.length===16&&new Set(areas).size===16&&areas.includes('Schnellerfassung')&&areas.includes('Grobfertigungsplan'))});
 test('Every mutation routed through lock guard; raw export available',()=>{assert(script.includes("navigator.locks.request(LOCK,{ifAvailable:true}"));assert(script.includes("['office-toggle','office-delete','done','delete','reset'].includes(act)"));assert(script.includes("if(act==='raw-export')downloadRaw()"));assert(script.includes("store.preserve(baseline,'Import"));assert(script.includes("baseline=store.commit(baseline,changes)"));assert(script.includes("withWrite(()=>{if(!editing)return"))});
 return results;
}
const results = regression(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
for (const name of results) console.log('PASS '+name);
console.log(results.length+' regression checks passed');
