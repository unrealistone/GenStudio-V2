"use strict";
// This is evidence validation, NOT a live billing API or a spending limit.
// A record may only be entered after the user explicitly approves verified
// account settings. Never accept tool arguments as entitlement evidence.
function verifiedCost(records,provider,operation,now=Date.now()){
  return Array.isArray(records)&&records.some(r=>{
    if(!r||r.provider!==provider||r.operation!==operation||r.noExtraCharge!==true||
       r.overageDisabled!==true||r.userApproved!==true||typeof r.evidence!=="string"||!r.evidence.trim())return false;
    const verified=Date.parse(r.verifiedAt),until=Date.parse(r.validUntil);
    return Number.isFinite(verified)&&Number.isFinite(until)&&verified<=now&&now<until&&until-verified<=31*86400000;
  })
}
module.exports={verifiedCost};
