"use strict";
const assert=require("node:assert/strict"),r=require("./recovery.cjs");
let x=r.next(null,{completed:[],ready:["A"]},"A");assert.equal(x.resume,true);
x=r.next(x.state,{completed:[],ready:["A"]},"A");assert.equal(x.resume,true);
x=r.next(x.state,{completed:["A"],ready:["B"]},"B");assert.equal(x.resume,true);assert.equal(x.state.count,1);
x=r.next(x.state,{completed:["A"],ready:["B"],failed:["primary"]},"fallback");assert.equal(x.resume,true);assert.equal(x.state.count,1);
x=r.next(x.state,{completed:["A"],ready:["B"],failed:["primary"]},"fallback");assert.equal(x.resume,true);
x=r.next(x.state,{completed:["A"],ready:["B"],failed:["primary"]},"fallback");assert.equal(x.resume,false);assert.match(x.reason,/tamamlanmamış/);
console.log("PASS: observed progress or failure reopens continuation; stalled state remains incomplete");
