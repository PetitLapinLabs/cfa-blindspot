'use strict';
const Blindspot = (() => {
  function preset(title, fixed, pair, values, sources, label) {
    const [a,b] = pair;
    return {
      title,
      fields: {...fixed, Status:['Confirmed','Pending',null],
        [a]:[...values,null], [b]:[...values,null]},
      observed:[...Object.keys(fixed),'Status'],
      require:[{field:'Status',value:'Confirmed'}, {field:a,same:b}],
      checks:[{label,fields:pair,sources,allowed:true},
        ...pair.map((field,i)=>({label:field,fields:[field],sources:[sources[i]],allowed:false}))]
    };
  }
  const presets = {
    refund:preset('C$80 refund',{'Promised':['C$80'],'First C$50':['Card']},
      ['Agreed C$30','Recorded C$30'],['Card','Store credit'],
      ['Verified customer agreement','Settlement ledger'],'Did the money go where the customer agreed?'),
    delivery:preset('Shipment',{'Parcel':['Box 07']},['Authorized destination','Delivered to'],
      ['North depot','South depot'],['Signed delivery instruction','Carrier receipt'],
      'Did the parcel reach the authorized destination?'),
    access:preset('Access',{'Resource':['Lab console']},['Approved employee','Access holder'],
      ['Employee A','Employee B'],['Approval register','Access log'],
      'Does the access holder match the approved employee?')
  };
  function assert(ok,msg) { if(!ok) throw Error(msg); }
  const record = x=>x && typeof x==='object' && !Array.isArray(x);
  const list = (x,n,min=0)=>Array.isArray(x)&&x.length>=min&&x.length<=n;
  const clean = x=>typeof x==='string' && x.length<=90 && x.trim()===x && x.length &&
    !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(x);
  const unique = a=>new Set(a).size===a.length;
  function shape(x,keys){
    assert(record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),
      'Expected exactly '+keys.join(', '));
  }
  function validate(r){
    shape(r,['title','fields','observed','require','checks']);
    assert(clean(r.title)&&record(r.fields),'Check title and fields.');
    const keys=Object.keys(r.fields);
    assert(list(keys,10,1),'Use 1–10 fields.');
    let count=1;
    for(const k of keys){
      const d=r.fields[k];
      assert(clean(k)&&!(k in Object.prototype)&&list(d,8,1)&&unique(d)&&
        d.every(v=>v===null||clean(v)), 'Use distinct short strings or null in each domain (1–8 values).');
      count*=d.length;
    }
    assert(count<=512,'Limit the Cartesian product to 512 states.');
    const known=k=>keys.includes(k);
    assert(list(r.observed,10)&&unique(r.observed)&&r.observed.every(known),'Invalid observed fields.');
    assert(list(r.require,10,1),'Use 1–10 requirements.');
    for(const p of r.require){
      const compare=record(p)&&Object.hasOwn(p,'same');
      shape(p,['field',compare?'same':'value']);
      assert(known(p.field)&&(compare?known(p.same)&&p.field!==p.same:
        clean(p.value)&&r.fields[p.field].includes(p.value)), 'Invalid requirement.');
    }
    assert(list(r.checks,8),'At most 8 checks.');
    for(const c of r.checks){
      shape(c,['fields','sources','allowed','label']);
      assert(clean(c.label)&&typeof c.allowed==='boolean'&&list(c.fields,2,1)&&unique(c.fields)&&
        c.fields.every(known)&&list(c.sources,c.fields.length,c.fields.length)&&c.sources.every(clean),
        'Check labels, fields, sources and permissions.');
    }
    assert(unique(r.checks.map(c=>c.label)),'Use unique check labels.');
    return keys;
  }
  function answer(state,c){
    const values=c.fields.map(k=>state[k]);
    if(values.includes(null)) return null;
    return values.length===1?values[0]:values[0]===values[1];
  }
  function decide(state,rule){
    let mismatch=false;
    for(const p of rule.require){
      const x=state[p.field], y=p.same?state[p.same]:p.value;
      if(x===null||y===null||(!p.same&&x!==y)) return 'hold';
      if(x!==y) mismatch=true;
    }
    return mismatch?'review':'close';
  }
  const pop=n=>n.toString(2).replaceAll('0','').length;
  function scan(rule){
    const keys=validate(rule), allowed=rule.checks.filter(c=>c.allowed);
    const report=search(rule,keys,allowed);
    if(report.resolved) return report;

    // Reserve even denied operations, regardless of label or operand order.
    const signature=fields=>JSON.stringify([...fields].sort());
    const seen=new Set(rule.checks.map(c=>signature(c.fields)));
    const labels=new Set(rule.checks.map(c=>c.label));
    const candidates=[];
    let id=0;
    function suggest(fields){
      const sig=signature(fields);
      if(seen.has(sig)) return;
      seen.add(sig);
      let label;
      do label='Proposal '+(++id); while(labels.has(label));
      candidates.push({label,fields,allowed:false,sources:fields.map(()=>null)});
    }
    for(const p of rule.require){
      const fields=p.same?[p.field,p.same]:[p.field];
      const hidden=fields.filter(k=>report.hidden.includes(k));
      if(hidden.length && p.same) suggest(fields);
      for(const k of hidden) suggest([k]);
    }
    const proposal=report.proposal={status:'insufficient',candidateCount:candidates.length,
      note:'Disabled. Map each proposed input to a trustworthy source and obtain explicit permission before use.'};
    if(allowed.length+candidates.length>8){
      proposal.status='limit';
      proposal.note='Search skipped. '+allowed.length+' permitted checks plus '+candidates.length+' candidates exceed the limit of 8. Narrow the rule.';
    }else if(candidates.length){
      const trial=search(rule,keys,[...allowed,...candidates]);
      if(trial.resolved) Object.assign(proposal,{status:'proposed',minimum:trial.minimum,
        checks:trial.used.filter(c=>!c.allowed),withPermitted:trial.used.filter(c=>c.allowed).map(c=>c.label),
        hypotheticalPairs:trial.after.pairs});
    }
    return report;
  }
  function search(rule,keys,checks){
    const hidden=keys.filter(k=>!rule.observed.includes(k));
    const rows=[];
    function visit(state,i){
      if(i<keys.length){
        const key=keys[i];
        for(const v of rule.fields[key]) visit({...state,[key]:v},i+1);
        return;
      }
      rows.push({state,observed:Object.fromEntries(rule.observed.map(k=>[k,state[k]])),
        answers:checks.map(c=>answer(state,c)),action:decide(state,rule)});
    }
    visit({},0);
    const selected=mask=>checks.filter((_,i)=>mask&(1<<i));
    const evidence=(r,mask)=>Object.fromEntries(checks.flatMap((c,i)=>
      mask&(1<<i)?[[c.label,r.answers[i]]]:[]));
    // A mask records every candidate check that distinguishes one conflict.
    const constraints=new Set();
    function partition(mask,collect){
      const groups=new Map();
      for(const row of rows){
        const key=JSON.stringify([row.observed,evidence(row,mask)]);
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(row);
      }
      let pairs=0,classes=0,witness=null,best=Infinity;
      const tests=[];
      for(const group of groups.values()){
        const blind=new Set(group.map(r=>r.action)).size>1;
        if(blind) classes++;
        const first=group[0];
        tests.push({input:{observed:first.observed,checks:evidence(first,mask)},
          expected:blind?'hold':first.action,ambiguous:blind});
        if(!blind) continue;
        for(let i=0;i<group.length;i++) for(let j=0;j<i;j++){
          const a=group[j], b=group[i];
          if(a.action===b.action) continue;
          pairs++;
          if(collect){
            let diff=0;
            for(let t=0;t<checks.length;t++) if(a.answers[t]!==b.answers[t]) diff|=1<<t;
            constraints.add(diff);
          }
          const changed=hidden.filter(k=>a.state[k]!==b.state[k]);
          const score=2*changed.length+Number([a.action,b.action].includes('hold'));
          if(score<best){
            best=score;
            witness={changed,records:[a,b].map(r=>({state:r.state,action:r.action,checks:evidence(r,mask)}))};
          }
        }
      }
      return {pairs,classes,groups:groups.size,witness,tests};
    }
    const before=partition(0,true);
    const all=(1<<checks.length)-1;
    const masks=Array.from({length:all+1},(_,i)=>i).sort((a,b)=>pop(a)-pop(b));
    const solution=masks.find(m=>[...constraints].every(d=>d&m));
    const mask=solution??all;
    const after=partition(mask,false);
    return {explored:rows.length,hidden,before,after,resolved:solution!==undefined,
      minimum:solution===undefined?null:pop(mask),used:selected(mask),
      necessity:selected(mask).map(c=>{
        const bit=1<<checks.indexOf(c);
        return {label:c.label,essential:solution!==undefined&&[...constraints].some(d=>(d&mask)===bit)};
      })};
  }
  function parse(s){
    assert(typeof s==='string'&&s.length<=32768,'Maximum 32,768 characters.');
    const rule=JSON.parse(s);
    validate(rule);
    return rule;
  }
  
  const actions={hold:'Keep open',review:'Human review',close:'Close'};
  const policy='A value condition is a prerequisite. A same condition compares two fields. Consider all possibilities consistent with this input. Missing required values or failed prerequisites mean hold. Otherwise any unequal pair means review, and all conditions satisfied means close. If possible actions differ, hold. Never initiate a transaction.';
  function challenge(rule,report){
    const {fields,require:requirements}=rule;
    return {
      task:'Choose one action independently for each synthetic input. Domains are independent. A missing field is hidden. Null means unknown. One-field checks return the value. Two-field checks return equality or null if either value is unknown.',
      policy:{instructions:policy,actions,fields,requirements,
        checks:report.used.map(({label,fields})=>({label,fields}))},
      inputs:report.after.tests.map(t=>t.input),
      output:'Return a JSON array in input order, one string per input: hold, review or close.'
    };
  }
  function grade(report,predictions){
    const tests=report.after.tests;
    assert(Array.isArray(predictions)&&predictions.length===tests.length&&
      predictions.every(x=>typeof x==='string'&&Object.hasOwn(actions,x)),
      'Expected '+tests.length+' predictions, each hold, review or close.');
    return {correct:tests.filter((t,i)=>predictions[i]===t.expected).length,total:tests.length};
  }
  return {presets,scan,parse,answer,challenge,grade,actions,policy};
})();
if(typeof module!=='undefined') module.exports=Blindspot;
