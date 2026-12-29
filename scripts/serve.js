'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {fetchProof,replayProof}=require('../evidence');
const root=path.resolve(__dirname,'../web');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.zip':'application/zip','.mp4':'video/mp4','.webm':'video/webm','.webp':'image/webp','.json':'application/json'};
function makeServer(fetcher=fetch){
 return http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end('Method not allowed');}
  if(url.pathname==='/api/deposits'){
   res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Type','application/json');
   try {
    const {params}=JSON.parse(fs.readFileSync(path.join(root,'deposits.json'),'utf8'));
    const result=await require('../web/soroban').rpc(fetcher,'getEvents',params);
    return res.end(JSON.stringify(result));
   } catch(error) {
    res.statusCode=502;
    return res.end(JSON.stringify({error:error.message}));
   }
  }
  if(url.pathname==='/api/import'){
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   try{
    const proof=await fetchProof(url.searchParams.get('network'),url.searchParams.get('hash'),fetcher);
    const example=await replayProof(proof,'imported');
    return res.end(JSON.stringify({example}));
   }catch(e){res.statusCode=400;return res.end(JSON.stringify({error:e.message==='fetch failed'?'Horizon network request failed. Check connectivity and network selection.':e.message}));}
  }
  let file;
  try{file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));}catch{res.writeHead(400);return res.end('Invalid path');}
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end('Not found');}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  if(path.extname(file)==='.zip')res.setHeader('Content-Disposition','attachment; filename="xetlo-source.zip"');
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(file).pipe(res);
 });
}
if(require.main===module){
 const args=process.argv.slice(2); const arg=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1]};
 const port=Number(arg('--port')||process.env.PORT||(args[0]&&/^\d+$/.test(args[0])?args[0]:4173)),host=arg('--host')||process.env.HOST||'127.0.0.1';
 makeServer().listen(port,host,()=>console.log('Xetlo local demo: http://'+host+':'+port+' (read-only Horizon import if online)'));
}
module.exports={makeServer};
