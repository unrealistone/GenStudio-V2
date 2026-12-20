// Apply the policy to the local render server before it serves any scene.
const {Server}=require("node:http");
const emit=Server.prototype.emit;
Server.prototype.emit=function(event,...args){
  if(event==="request"){
    args[1].setHeader("Content-Security-Policy",[
      "default-src 'self' data: blob:", "script-src 'self' 'unsafe-inline' blob:",
      "style-src 'self' 'unsafe-inline'", "connect-src 'self'", "frame-src 'none'",
      "object-src 'none'", "base-uri 'none'", "form-action 'none'", "worker-src 'none'"
    ].join("; "));
  }
  return emit.call(this,event,...args);
};
