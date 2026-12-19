'use strict';
const AAMAuth=(()=>{
 let client=null;
 function configure(url,key){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))throw Error('Invalid Supabase project URL');
  if(!key.startsWith('sb_publishable_'))throw Error('Use a publishable key only; never a secret key');
  client=supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  return client;
 }
 function ready(){if(!client)throw Error('Cloud authentication is not configured');return client}
 async function signIn(email,password){const {error}=await ready().auth.signInWithPassword({email,password});if(error)throw error}
 async function signOut(){const {error}=await ready().auth.signOut();if(error)throw error}
 async function memberships(){const {data,error}=await ready().from('aam_members').select('scope,role');if(error)throw error;return data}
 async function publish(report){const {error}=await ready().from('aam_reports').upsert({scope:report.scope,report,updated_at:new Date().toISOString()});if(error)throw error}
 async function read(scope){const {data,error}=await ready().from('aam_reports').select('report').eq('scope',scope).single();if(error)throw error;return data.report}
 return {configure,signIn,signOut,memberships,publish,read};
})();
