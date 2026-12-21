"use strict";
// The native hook owns authorization and locking. This CLI is an explicit,
// inspectable invocation that can also validate the proposed JSON syntax.
const fs=require("node:fs");
const [command,filename]=process.argv.slice(2);
if(command!=="lock"||!filename){console.error('Usage: node tools/roadmap.cjs lock <roadmap-proposal.json>');process.exit(1);}
try{JSON.parse(fs.readFileSync(filename,"utf8"));console.log("Yol haritası önerisi okunabilir. Yetki ve kilit kontrolü oturum yürütücüsüne aittir.");}
catch(error){console.error(error.message);process.exit(1);}
