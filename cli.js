'use strict';
const fs=require('node:fs');
const {presets,parse,scan,grade,challenge}=require('./core');
try {
  const [arg='refund',mode,...rest]=process.argv.slice(2);
  if(rest.length||mode&&!['--rule','--challenge','--grade'].includes(mode)||arg==='-'&&mode==='--grade') throw Error('Usage: node cli.js [refund|delivery|access|file.json|-] [--rule|--challenge|--grade < predictions.json]');
  function read(file){
    const fd=file==='-'?0:fs.openSync(file,'r');
    const buffer=Buffer.alloc(131073);
    let size=0;
    while(size<buffer.length){
      const n=fs.readSync(fd,buffer,size,buffer.length-size,null);
      if(!n) break;
      size+=n;
    }
    if(fd) fs.closeSync(fd);
    if(size===buffer.length) throw Error('Input too large.');
    return new TextDecoder('utf8',{fatal:true}).decode(buffer.subarray(0,size));
  }
  const rule=Object.hasOwn(presets,arg)?presets[arg]:parse(read(arg));
  const report=mode==='--rule'?null:scan(rule);
  const output=mode==='--rule'?rule:mode==='--challenge'?challenge(rule,report):
    mode==='--grade'?grade(report,JSON.parse(read('-'))):{rule,...report};
  console.log(JSON.stringify(output,null,2));
} catch(e){
  console.error(JSON.stringify({error:e.message}));
  process.exitCode=1;
}
