"use strict";
// This CLI submits a proposal to the native host. Only the user-turn hook
// may create a locked plan; successful CLI exit is not authorization.
const fs=require("node:fs");
const [command,filename]=process.argv.slice(2);
if(command!=="propose"||!filename){console.error("Usage: node tools/roadmap.cjs propose <roadmap-proposal.json>");process.exit(1);}
try{JSON.parse(fs.readFileSync(filename,"utf8"));console.log("Öneri okunabilir. Üretim için kullanıcının plan onayı beklenir.");}
catch(error){console.error(error.message);process.exit(1);}
