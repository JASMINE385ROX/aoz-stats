'use strict';
const AAMCloud=(()=>{
 const repo='JASMINE385ROX/aoz-stats',branch='aam-development',path='aam/public-report.json';
 const endpoint='https://api.github.com/repos/'+repo+'/contents/'+path;
 async function publish(report,token){
  if(!token.trim())throw Error('GitHub token required');
  const headers={Authorization:'Bearer '+token.trim(),Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  const existing=await fetch(endpoint+'?ref='+branch,{headers,cache:'no-store'});
  let sha;if(existing.ok)sha=(await existing.json()).sha;else if(existing.status!==404)throw Error('GitHub read failed: '+existing.status);
  const bytes=new TextEncoder().encode(JSON.stringify(report,null,2));let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
  const body={message:'Publish approved AAM report',content:btoa(binary),branch};if(sha)body.sha=sha;
  const response=await fetch(endpoint,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw Error('GitHub publish failed: '+response.status);
  return (await response.json()).commit.sha;
 }
 return {publish};
})();
