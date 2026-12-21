"use strict";
// A short-lived loopback endpoint permits standard HTML submission even when
// the host's local-file preview disables all JavaScript. It returns the same
// approval text as the browser enhancement, never grants chat authorization.
const http=require("node:http");
const fs=require("node:fs");
const forms=require("./project-form.cjs");
const filename=process.argv[2];
const {form,token,marker}=JSON.parse(fs.readFileSync(filename,"utf8"));
fs.rmSync(filename,{force:true});
let address;
const route="/form/"+token;
function page(message,body){
 return '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GenStudio · Form</title><style>:root{color-scheme:dark}body{max-width:800px;margin:56px auto;padding:0 24px;background:#101113;color:#f0f0f0;font:16px/1.6 system-ui,sans-serif}textarea{width:100%;box-sizing:border-box;min-height:220px;background:#191b1f;color:#f0f0f0;border:1px solid #31343b;border-radius:10px;padding:14px;font:14px/1.5 monospace}a{color:#bddd9a}button{padding:10px 16px;background:#bddd9a;color:#142017;border:0;border-radius:6px;font:inherit;cursor:pointer}</style><h1>GenStudio</h1><p>'+forms.escapeHtml(message)+'</p>'+body+'</html>';
}
const server=http.createServer((req,res)=>{
 res.setHeader("Content-Type","text/html; charset=utf-8");
 res.setHeader("Cache-Control","no-store");
 res.setHeader("Referrer-Policy","no-referrer");
 if(req.url!==route){res.statusCode=404;return res.end("Form bulunamadı.");}
 if(req.method==="GET")return res.end(forms.html(form,address));
 if(req.method!=="POST"){res.statusCode=405;return res.end();}
 let size=0,body="";
 req.setEncoding("utf8");
 req.on("data",chunk=>{size+=Buffer.byteLength(chunk);if(size>128*1024){req.destroy();return;}body+=chunk;});
 req.on("end",()=>{
   try{
     const approval=forms.submission(form,forms.valuesFromForm(form,new URLSearchParams(body)));
     res.end(page("Form onaylandı. Aşağıdaki onay metnini aynı sohbetine gönder.",'<textarea id="approval" readonly aria-label="Onay metni">'+forms.escapeHtml(approval)+'</textarea><p><button type="button" id="copy">Onayı kopyala</button> <a href="'+address+'">Forma dön</a></p><script>document.getElementById("copy").onclick=async()=>{const field=document.getElementById("approval");field.select();try{await navigator.clipboard.writeText(field.value);document.getElementById("copy").textContent="Kopyalandı";}catch{document.execCommand("copy");}};</script>'));
   }catch(error){res.statusCode=400;res.end(page(error.message,'<p><a href="'+address+'">Forma dön ve seçimlerini düzelt</a></p>'));}
 });
});
server.listen(0,"127.0.0.1",()=>{
 address="http://127.0.0.1:"+server.address().port+route;
 fs.writeFileSync(marker,JSON.stringify({url:address}),{mode:0o600});
});
const ttl=Math.min(20*60*1000,Math.max(1000,Number(process.env.GENSTUDIO_FORM_SERVER_TTL_MS)||20*60*1000));
setTimeout(()=>server.close(),ttl).unref();
