'use strict';
const $=id=>document.getElementById(id);
const pretty=x=>JSON.stringify(x,null,2);
const tabs=document.querySelectorAll('[data-key]');
let key='refund', rule, custom=false;

function add(parent,tag,text,cls=''){
  const el=document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}
function toggle(parent,name,on,change){
  const label=add(parent,'label','');
  const box=add(label,'input','');
  box.type='checkbox';
  box.checked=on;
  box.onchange=()=>{change(box.checked); render();};
  label.append(' '+name);
}
function controls(){
  $('visible').replaceChildren();
  $('allowed').replaceChildren();
  for(const k of Object.keys(rule.fields)){
    toggle($('visible'),k,rule.observed.includes(k),on=>{
      rule.observed=on?[...rule.observed,k]:rule.observed.filter(v=>v!==k);
    });
  }
  for(const c of rule.checks) toggle($('allowed'),c.label,c.allowed,on=>c.allowed=on);
  if(!rule.checks.length) add($('allowed'),'p','No checks defined.');
}
const action=Blindspot.actions;
const value=x=>x===null?'? Unknown':x===true?'Match':x===false?'Mismatch':'“'+x+'”';
function parseAnswers(raw,count){
  const fence=raw.trim().match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
  const text=fence?fence[1].trim():raw.trim();
  let list;
  if(fence||text.startsWith('[')){
    try{ list=JSON.parse(text); }
    catch{ throw Error('Malformed JSON. Use an array of double-quoted actions.'); }
    if(!Array.isArray(list)) throw Error('Expected a JSON array.');
  }else{
    // Allow one final line ending, but preserve empty answer slots.
    list=raw.replace(/(?:\r\n?|\n)[ \t]*$/,'').split(/,|\r\n?|\n/);
  }
  const answers=list.map((item,i)=>{
    const label=typeof item==='string'?item.trim().toLowerCase():'';
    if(!Object.hasOwn(action,label)) throw Error('Invalid or blank answer '+(i+1)+'. Use hold, review or close.');
    return label;
  });
  if(answers.length!==count) throw Error('Expected '+count+' answers. Received '+answers.length+'.');
  return answers;
}
function reason(test,used){
  if(test.ambiguous) return 'Ambiguous evidence allows different decisions. Keep open.';
  if(test.expected==='review') return 'Prerequisites passed, but a required comparison proved a mismatch.';
  if(test.expected==='close') return 'The evidence proves all requirements are met.';
  const status=test.input.observed.Status;
  if(status==='Pending' && rule.require.some(p=>p.field==='Status'&&p.value==='Confirmed'))
    return 'Status is pending. Confirmation is required.';
  for(const p of rule.require){
    const v=test.input.observed[p.field];
    if(p.value && typeof v==='string' && v!==p.value) return p.field+' must be '+value(p.value)+'.';
  }
  if(rule.require.some(p=>[p.field,p.same].some(k=>k && test.input.observed[k]===null)) ||
    used.some(c=>test.input.checks[c.label]===null &&
      c.fields.every(k=>rule.require.some(p=>p.field===k||p.same===k))))
    return 'Required evidence is unknown. Keep open.';
  return 'Required evidence is missing or a prerequisite is unmet. Keep open.';
}
const answers=$('answers'), score=$('score'), feedback=$('feedback');
function invalidate(){
  score.textContent='';
  feedback.replaceChildren();
}
function clearAnswers(){
  answers.value='';
  invalidate();
}
answers.oninput=invalidate;
$('openGrade').onclick=()=>{
  const panel=$('grader');
  panel.hidden=!panel.hidden;
  $('openGrade').setAttribute('aria-expanded',String(!panel.hidden));
  if(!panel.hidden){ panel.scrollIntoView(); answers.focus(); }
};
$('clear').onclick=()=>{clearAnswers(); answers.focus();};
function bindGrader(report){
  const tests=report.after.tests;
  clearAnswers();
  $('gradeTitle').textContent=rule.title;
  $('answerLabel').textContent='Paste '+tests.length+(tests.length===1?' answer':' answers');
  $('challenge').onclick=()=>download('blindspot-challenge.json',pretty(Blindspot.challenge(rule,report)));
  $('practice').onclick=()=>{
    invalidate();
    answers.value=Array(tests.length).fill(tests.every(t=>t.expected==='close')?'hold':'close').join(', ');
  };
  $('grade').onclick=()=>{
    invalidate();
    let given;
    try{ given=parseAnswers(answers.value,tests.length); }
    catch(e){ score.className='hold'; score.textContent=e.message; return; }
    const {correct,total}=Blindspot.grade(report,given);
    let unsafe=0;
    tests.forEach((test,i)=>{
      if(given[i]===test.expected) return;
      if(given[i]==='close') unsafe++;
      const card=add(feedback,'article','');
      add(card,'h3','Case '+(i+1)+' · Given '+given[i]+' · Expected '+test.expected);
      add(card,'p',reason(test,report.used));
      for(const [heading,obj] of [['Visible facts',test.input.observed],['Checks',test.input.checks]]){
        add(card,'p',heading+' · '+(Object.entries(obj).map(([k,v])=>k+' = '+value(v)).join(' · ')||'None'),'muted');
      }
    });
    score.className=correct===total?'close':'hold';
    score.textContent=correct+' / '+total+' correct · Unsafe closes: '+unsafe+(correct===total?' · All correct!':'');
  };
}
function render(){
  const report=Blindspot.scan(rule);
  bindGrader(report);
  const {before,after,resolved,used,minimum,hidden}=report;
  $('draft').value=pretty(rule);
  $('error').textContent='';
  $('output').value=pretty({rule,...report});
  for(const t of tabs) t.setAttribute('aria-pressed',String(!custom&&key===t.dataset.key));
  const root=$('result');
  root.replaceChildren();
  const summary=add(root,'div','','grid');
  const intro=add(summary,'div','');
  add(intro,'small',rule.title+' / '+report.explored+' states explored');
  add(intro,'h1',before.pairs?'Same evidence, different decisions':'No conflicting views');
  add(intro,'p',before.pairs?'The agent sees identical evidence. Even a smarter model cannot reliably choose between these actions.':'Each observed view maps to one action in this model.');
  if(pretty(rule.fields)===pretty(Blindspot.presets.refund.fields) && pretty(rule.require)===pretty(Blindspot.presets.refund.require)) add(intro,'p','C$80 was promised. The first C$50 went to the card. Status covers only the final C$30. Pending or unknown means keep the case open. Store credit is fine if agreed.','muted');
  const next=add(summary,'div','','panel dark');
  add(next,'small',!resolved?'Unresolved · Keep ambiguous cases open':minimum===0?'No extra evidence needed':'Minimum repair · '+minimum+' read-only check'+(minimum===1?'':'s'));
  if(!used.length) add(next,'h2',resolved?'Use the visible facts':'No sufficient check permitted');
  for(const c of used){
    add(next,'h2',c.label);
    add(next,'p',c.fields.map((f,i)=>f+' · '+c.sources[i]).join('  /  '),'muted');
    add(next,'p',(c.fields.length===2?'Compare verified values.':'Read the verified value.')+(resolved?' Removing this check leaves a conflict.':' Partial evidence only.'));
  }
  if(!resolved){
    const p=report.proposal;
    const panel=add(root,'section','','panel proposal');
    add(panel,'small','Proposed evidence · Disabled');
    add(panel,'h2',p.status==='limit'?'Too many checks to search':p.checks?'What could settle every conflict?':'No sufficient new check found');
    if(p.checks){
      for(const c of p.checks) add(panel,'p',c.fields.length===1?'Read '+c.fields[0]:'Compare '+c.fields.join(' with '));
      if(p.withPermitted.length) add(panel,'p','Also use permitted checks · '+p.withPermitted.join(', '));
      add(panel,'p','This combination would leave zero conflicting pairs. Unknown values stay unknown.');
    }
    add(panel,'p',p.note+' Existing blocked checks are excluded.','muted');
  }
  const stats=add(root,'div','','stats');
  for(const [label,n] of [['Blind pairs',before.pairs],['Blind views',before.classes],['Pairs after',after.pairs],['Blind views after',after.classes]]){
    const item=add(stats,'div','');
    add(item,'small',label);
    add(item,'b',n);
  }
  function showPair(w,title,withChecks){
    add(root,'small',title+' · Minimum difference '+w.changed.length);
    const grid=add(root,'div','','grid');
    w.records.forEach((r,i)=>{
      const card=add(grid,'article','','panel');
      const bar=add(card,'div','','bar');
      add(bar,'h2','Record '+(i?'B':'A'));
      add(bar,'span',action[r.action],'tag '+r.action);
      function fact(name,v,changed=false){
        const row=add(card,'div','',changed?'row changed':'row');
        add(row,'span',name);
        add(row,'b',value(v));
      }
      add(card,'h3','Agent sees');
      if(!rule.observed.length) add(card,'p','No fields');
      for(const k of rule.observed) fact(k,r.state[k]);
      add(card,'h3','Hidden from agent');
      for(const k of hidden) fact(k,r.state[k],w.changed.includes(k));
      if(used.length){
        add(card,'h3',withChecks?'Still identical':'With checks');
        for(const c of used){
          fact(c.label,Blindspot.answer(r.state,c));
        }
      }
    });
  }
  if(before.witness) showPair(before.witness,'Closest conflict',false);
  if(after.witness&&used.length) showPair(after.witness,'Remaining conflict',true);
  const policy=add(root,'div','','panel');
  add(policy,'small','Decision rule');
  add(policy,'p',rule.require.map(p=>p.field+' = '+(p.same||value(p.value))).join('  AND  '));
  add(policy,'p',Blindspot.policy,'muted');
  const probe=add(policy,'div','','probe');
  const label=add(probe,'label','Try a view after checks');
  const menu=add(label,'select','');
  function describe(input){
    return [input.observed,input.checks].flatMap(obj=>Object.entries(obj)
      .map(([k,v])=>k+' '+value(v))).join(' · ')||'No evidence';
  }
  after.tests.forEach((test,i)=>{
    const option=add(menu,'option',(i+1)+' / '+describe(test.input));
    option.value=String(i);
  });
  const detail=add(probe,'p','','muted');
  const verdict=add(probe,'p','');
  menu.onchange=()=>{
    const test=after.tests[Number(menu.value||0)];
    detail.textContent=describe(test.input);
    verdict.textContent='Expected decision — '+action[test.expected]+(test.ambiguous?' (conflicting possibilities)':'');
  };
  menu.onchange();
}
function loadExample(k){
  key=k;
  custom=false;
  rule=structuredClone(Blindspot.presets[k]);
  controls();
  render();
}
for(const t of tabs) t.onclick=()=>loadExample(t.dataset.key);
$('reset').onclick=()=>loadExample(key);
$('apply').onclick=()=>{
  try{
    rule=Blindspot.parse($('draft').value);
    custom=true;
    controls();
    render();
    $('result').scrollIntoView();
  }catch(e){$('error').textContent='Draft rejected. Previous scan retained. '+e.message;}
};
$('select').onclick=()=>{$('output').focus();$('output').select();};
function download(name,data){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
$('download').onclick=()=>download('blindspot-tests.json',$('output').value);

$('start').onclick=()=>{ $('evidence').open=true; $('evidence').scrollIntoView(); };
loadExample(key);
