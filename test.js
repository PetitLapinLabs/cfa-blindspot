'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {presets,scan,parse}=require('./core');
const run=(args,input)=>spawnSync(process.execPath,['cli.js',...args],{input,encoding:'utf8'});
const clone=()=>structuredClone(presets.refund);
const r=scan(clone());
assert.deepEqual([r.explored,r.before.pairs,r.before.classes,r.minimum,r.after.pairs],[27,24,1,1,0]);
assert.deepEqual(r.before.witness.changed,['Recorded C$30']);
assert.deepEqual(r.after.tests.slice(0,3).map(t=>t.expected),['close','review','hold']);
assert(r.after.tests.slice(3).every(t=>t.expected==='hold'));
assert(r.before.tests.every(t=>t.expected==='hold'));
let rule=clone();
rule.observed=Object.keys(rule.fields);
const full=scan(rule);
assert.equal(full.minimum,0);
assert.equal(full.before.tests[4].expected,'close'); // agreed split
assert.equal(full.before.tests[3].expected,'review');
assert.equal(full.before.tests[8].expected,'hold');
rule=clone();
rule.checks[0].allowed=false;
assert.equal(scan(rule).minimum,null);
rule.checks[2].allowed=true;
assert(scan(rule).after.pairs>0); // separates first witness only
rule.checks[1].allowed=true;
assert.equal(scan(rule).minimum,2);
rule.checks[0].allowed=true;
rule.checks.reverse();
assert.equal(scan(rule).minimum,1);
rule.observed=[];
assert.equal(scan(rule).resolved,false);
rule.checks.push({label:'Read status',fields:['Status'],sources:['Register'],allowed:true});
assert.equal(scan(rule).minimum,2);
for(const bad of [{fields:{a:Array(9).fill('a')}},{fields:Object.fromEntries(['a','b','c','d'].map(k=>[k,['1','2','3','4','5']]))},
  {observed:['missing']},{checks:[{label:'approve',script:'true'}]},{require:[]},{title:'\n'},
  {fields:JSON.parse('{"__proto__":["a"]}')}])
  assert.throws(()=>parse(JSON.stringify({...clone(),...bad})));
assert.throws(()=>parse(' '.repeat(32769)));
assert.notEqual(run(['-'],'{bad').status,0);
assert.equal(JSON.parse(run(['-'],JSON.stringify(rule)).stdout).minimum,2);

// Execute the delivered page script with only the DOM methods used by the UI.
const html=fs.readFileSync('dist/index.html','utf8');
for(const name of ['core.js','ui.js']) assert(html.includes(fs.readFileSync(name,'utf8')));
const downloads={};
class Element {
  click(){downloads[this.download]=JSON.parse(this.href);}
  children=[];
  append(...items){this.children.push(...items);}
  replaceChildren(){this.children=[];}
  setAttribute(k,v){this[k]=v;}
  scrollIntoView(){}
  focus(){}
  select(){this.selected=true;}
}
const ids=Object.fromEntries([...html.matchAll(/ id="(.*?)"/g)].map(m=>[m[1],new Element()]));
const tabs=[...html.matchAll(/ data-key="(.*?)"/g)].map(m=>Object.assign(new Element(),{dataset:{key:m[1]}}));
const document={getElementById:k=>ids[k],createElement:()=>new Element(),querySelectorAll:()=>tabs};
vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],{document,structuredClone,
  Blob:class { constructor(parts){this.data=parts.join('');} },
  URL:{createObjectURL:blob=>blob.data},setTimeout:()=>{} });
const output=()=>JSON.parse(ids.output.value);
assert.deepEqual(output(),{rule:clone(),...r});
const probe=ids.result.children.at(-1).children.at(-1);
const menu=probe.children[0].children[0];
for(const [i,name] of ['Close','Human review','Keep open','Keep open'].entries()){
  menu.value=String(i);
  menu.onchange();
  assert(probe.children[2].textContent.endsWith(name));
}
for(const t of tabs){
  t.onclick();
  const result=run([t.dataset.key]);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(output(),JSON.parse(result.stdout));
  assert.equal(output().minimum,1);
}
const clickBox=(id,i)=>{
  const box=ids[id].children[i].children[0];
  box.checked=!box.checked;
  box.onchange();
};
clickBox('allowed',0);
assert.equal(output().resolved,false);
clickBox('visible',2);
clickBox('visible',3);
assert.equal(output().minimum,0);
ids.reset.onclick();
assert.equal(output().minimum,1);
ids.draft.value='bad';
ids.apply.onclick();
assert.match(ids.error.textContent,/rejected/);
ids.draft.value=JSON.stringify({...clone(),title:'<img onerror=bad>'});
ids.apply.onclick();
assert.equal(output().rule.title,'<img onerror=bad>');
ids.select.onclick();
assert(ids.output.selected);

tabs[0].onclick();
const pageText=e=>[e.textContent,...(e.children||[]).map(pageText)].join(' ');
assert.match(pageText(ids.result),/Status covers only the final/);
for(const t of r.after.tests){
  assert.equal(t.input.observed.Promised,'C$80');
  assert(!('Paid' in t.input.observed));
}
ids.start.onclick();
assert(ids.evidence.open);
ids.challenge.onclick();
ids.download.onclick();
assert.deepEqual(downloads['blindspot-tests.json'],output());
const blind=downloads['blindspot-challenge.json'];
assert.deepEqual(blind,JSON.parse(run(['refund','--challenge']).stdout));
assert.deepEqual(blind.inputs,r.after.tests.map(t=>t.input));
assert.doesNotMatch(JSON.stringify(blind),/"(expected|ambiguous|witness|state|states|records|proposal|after|before|action|sources)":/);
const predictions=r.after.tests.map(t=>t.expected);
const score=a=>run(['refund','--grade'],JSON.stringify(a));
assert.deepEqual(JSON.parse(score(predictions).stdout),{correct:9,total:9});
predictions[0]='hold';
assert.equal(JSON.parse(score(predictions).stdout).correct,8);
assert.equal(score([]).status,1);
assert.equal(score(predictions.fill('invalid')).status,1);
clickBox('allowed',0);
assert.equal(output().proposal.status,'insufficient');
assert.equal(output().proposal.candidateCount,0);
const bare=clone();
bare.checks=[];
bare.observed=[];
ids.draft.value=JSON.stringify(bare);
ids.apply.onclick();
const trial=output();
assert.deepEqual(trial,JSON.parse(run(['-'],JSON.stringify(bare)).stdout));
assert.match(pageText(ids.result),/Proposed evidence · Disabled/);
assert.deepEqual(trial.before,trial.after);
assert.deepEqual(trial.used,[]);
assert.equal(trial.minimum,null);
assert.equal(trial.explored,27);
assert.equal(trial.proposal.minimum,2);
assert.equal(trial.proposal.hypotheticalPairs,0);
assert.deepEqual(trial.proposal.checks.map(c=>c.fields),[['Status'],clone().checks[0].fields]);
assert(trial.proposal.checks.every(c=>!c.allowed&&c.sources.every(x=>x===null)));
ids.challenge.onclick();
assert.deepEqual(downloads['blindspot-challenge.json'].policy.checks,[]);
bare.checks=[clone().checks[0]];
assert.deepEqual(scan(bare).proposal.withPermitted,[bare.checks[0].label]);
bare.checks[0].allowed=false;
bare.checks[0].fields.reverse();
const raw=scan(bare).proposal;
assert.equal(raw.minimum,3);
assert(raw.checks.every(c=>c.fields.length===1));
const many=clone();
many.checks=[];
many.observed=[];
many.fields=Object.fromEntries(Array.from({length:9},(_,i)=>['f'+i,['a','b']]));
many.require=Object.keys(many.fields).map(field=>({field,value:'a'}));
assert.equal(scan(many).proposal.status,'limit');
// Exercise the packaged grader through the same controls as a paste and tap.
ids.grader.hidden=true;
ids.openGrade.onclick();
assert.equal(ids.grader.hidden,false);
function submit(text){
  ids.answers.value=text;
  ids.answers.oninput();
  assert.equal(ids.score.textContent,'');
  assert.equal(ids.feedback.children.length,0);
  ids.grade.onclick();
  return ids.score.textContent;
}
function practice(){
  ids.practice.onclick();
  assert.equal(ids.score.textContent,'');
  ids.grade.onclick();
  assert(ids.feedback.children.length);
}
function cleared(){
  assert.equal(ids.score.textContent,'');
  assert.equal(ids.feedback.children.length,0);
  assert.equal(ids.answers.value,'');
}
for(const t of tabs){
  t.onclick();
  cleared();
  const expected=output().after.tests.map(x=>x.expected);
  assert.equal(ids.answerLabel.textContent,'Paste 9 answers');
  for(const s of [JSON.stringify(expected),'```json\n'+JSON.stringify(expected)+'\n```',
    expected.join(' , ').toUpperCase(),expected.join('\r\n')])
    assert.match(submit(s),/9 \/ 9 correct · Unsafe closes: 0 · All correct/);
  practice();
  assert.match(ids.score.textContent,/1 \/ 9 correct · Unsafe closes: 8/);
}
tabs[0].onclick();
practice();
const mistakes=pageText(ids.feedback);
for(const re of [/Case 2 · Given close · Expected review/,/mismatch/,/pending/,/unknown/,/Promised/,/Did the money go/])
  assert.match(mistakes,re);
assert(!mistakes.includes('Recorded C$30'));
assert.match(submit(Array(9).fill('hold').join(',')),/Unsafe closes: 0/);
assert.match(pageText(ids.feedback),/Case 1 .*Expected close.*proves/);
const nine=Array(9).fill('hold');
for(const bad of ['', 'hold',nine+',close',nine+',',','+nine,'\n'+nine.join('\n'),
  nine.join('\n\n'),nine+',oops',nine+',,',nine.toString().replace('hold','constructor'),
  '[hold]',JSON.stringify(nine)+' junk',JSON.stringify([null,...nine.slice(1)]),
  JSON.stringify([['hold'],...nine.slice(1)])]){
  assert.match(submit(bad),/Expected|Invalid|Malformed/);
  assert.equal(ids.feedback.children.length,0);
}
practice();
ids.clear.onclick();
cleared();
practice();
ids.reset.onclick();
cleared();
practice();
clickBox('allowed',0);
cleared();
assert.equal(ids.answerLabel.textContent,'Paste 3 answers');
practice();
assert.match(pageText(ids.feedback),/Ambiguous/);
clickBox('visible',2);
cleared();
practice();
ids.draft.value=JSON.stringify({...clone(),checks:[],observed:[]});
ids.apply.onclick();
cleared();
assert.equal(ids.answerLabel.textContent,'Paste 1 answer');
assert.match(submit('close'),/0 \/ 1 correct · Unsafe closes: 1/);
ids.challenge.onclick();
assert.deepEqual(downloads['blindspot-challenge.json'].inputs,[{observed:{},checks:{}}]);
console.log('PASS: engine, proposals, CLI, grading, packaged controls and both export payloads');

