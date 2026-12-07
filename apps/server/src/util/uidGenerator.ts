import * as crypto from 'crypto';

type UidPrefix = 'usr' | 'work' | 'workmem' | 'srv' | 'proj' | 'projmem' | 'noti' | 'invi' | 'site' | 'inv' | 'idem' | 'tree' | 'projspc' | 'invspc' | 'flag' | 'noti' | 'img' | 'mgr' | 'log' | 'mgrreq' | 'treerec' | 'dev' | 'rvth' | 'rvcm' | 'feed' | 'apikey' | 'mplot' | 'plobs' | 'pgrp' | 'pgrpm' | 'form' | 'batch' | 'tma' | 'tmr' | 'tmar' | 'lmk' | 'ptrl' | 'ptph' | 'satc' | 'jdom';


export function generateUid(prefix: UidPrefix) {
  const randomPart = crypto.randomBytes(16).toString('hex').substring(0, 24);
  return `${prefix}_${randomPart}`;
}
