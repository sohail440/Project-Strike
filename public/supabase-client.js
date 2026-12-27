(function(){
  const cfg=window.PROJECT_STRIKE_SUPABASE;
  if(!window.supabase?.createClient||!cfg?.url||!cfg?.publishableKey){console.error('Project Strike Supabase client configuration missing.');return;}
  const client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  window.strikeSupabase=client;
  window.strikeApi=async function(url,options={}){
    const {data}=await client.auth.getSession();
    const token=data?.session?.access_token;
    const headers={'Content-Type':'application/json',...(options.headers||{})};
    if(token)headers.Authorization='Bearer '+token;
    return fetch(url,{...options,headers});
  };
})();