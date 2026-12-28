"use strict";
(() => {
 const cfg=window.MT_CLOUD_CONFIG||{}, configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cfg.url||"")&&/^sb_publishable_/.test(cfg.publishableKey||"");
 const alphabet="23456789ABCDEFGHJKLMNPQRSTUVWXYZ", storageKey="mexican-train-cloud-v1";
 const bar=el("#cloudbar");
 let host=null, guest=null, saving=false, conflict=null, timer=null, pollBusy=false, status="";
 const codeClean=v=>String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
 const codeOK=v=>/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/.test(v);
 const keyOK=v=>/^[a-f0-9]{64}$/.test(v);
 const pretty=v=>v.match(/.{1,4}/g).join("-");
 const validCloudGame=g=>g&&Array.isArray(g.players)&&validate({...g,draft:g.players.map(()=>null)})&&typeof g.gameId==="string"&&/^[a-zA-Z0-9-]{1,80}$/.test(g.gameId);
 const validSnapshot=s=>s&&validCloudGame(s.active)&&Array.isArray(s.history)&&s.history.length<=100&&s.history.every(validCloudGame);
 const validRoom=r=>r&&codeOK(r.code)&&validSnapshot(r.snapshot)&&Number.isSafeInteger(r.revision)&&r.revision>0;
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const toGame=g=>normalizeGame({...g,draft:g.players.map(()=>null)});
 const cleanGame=g=>({version:1,gameId:g.gameId,players:g.players.slice(),start:g.start,blank:g.blank,rounds:g.rounds.map(r=>r.slice()),ended:g.ended,startedAt:g.startedAt});
 const randomCode=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(x=>alphabet[x&31]).join("");
 const randomKey=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("");
 function readLocal(){try{const d=JSON.parse(localStorage.getItem(storageKey));if(d?.host&&codeOK(d.host.code)&&keyOK(d.host.key)&&validSnapshot(d.host.snapshot)&&Number.isSafeInteger(d.host.revision)&&d.host.revision>0)host=d.host;if(d?.guest&&validRoom(d.guest))guest=d.guest;}catch{}}
 function persist(){try{localStorage.setItem(storageKey,JSON.stringify({host,guest}));return true}catch{status="Cloud settings could not be saved on this device. Keep your recovery key.";return false}}
 async function rpc(fn,body){
  if(!configured)throw Error("Cloud is not connected yet.");
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch(cfg.url+"/functions/v1/mexican-train-room",{method:"POST",headers:{apikey:cfg.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({action:fn,args:body}),signal:controller.signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});
   const result=await response.json().catch(()=>null);
   if(!response.ok)throw Error(result?.message==="Room limit reached"?"Room limit reached. Try again later.":"Could not connect to the room. Check your code and connection.");
   return result;
  }finally{clearTimeout(timeout)}
 }
 function inviteURL(code){const u=new URL(location.href);u.search="";u.hash="room="+encodeURIComponent(code);return u.href}
 function hostOwns(){return host&&validate(state)&&state.gameId===host.snapshot.active.gameId}
 function updateBar(){
  if(!bar)return;
  const text=guest?"Watching "+pretty(guest.code)+(status?" · "+status:""):hostOwns()?(conflict?"Cloud conflict":host.dirty?"Pending cloud sync":"Cloud room · "+pretty(host.code)):(configured?"Share a game or join friends":"Offline scoring available");
  bar.innerHTML='<div class="cloud-bar-inner"><button class="btn secondary small" id="cloudmenu">'+(guest?"Room":hostOwns()?"Shared game":"Play together")+'</button><span role="status" class="cloud-state">'+esc(text)+'</span></div>';
  el("#cloudmenu").onclick=openMenu;
 }
 function modal(html){dialog.innerHTML='<div class="modal"><div class="modal-head"><h2>Play together</h2><button class="btn small" id="cloudclose">Close</button></div>'+html+'</div>';if(!dialog.open)dialog.showModal();el("#cloudclose").onclick=()=>dialog.close()}
 function info(t){const n=el("#cloudnotice");if(n)n.textContent=t}
 async function copyText(value){try{await navigator.clipboard.writeText(value);info("Copied.")}catch{const f=el("#cloudcopyfield");if(f){f.hidden=false;f.value=value;f.select();info("Copy the selected text.")}}}
 function bind(id,cb){const b=el(id);if(b)b.onclick=cb}
 function menuButtons(){
  return '<p class="sub">Start or open a local game first, then share it. Only the host enters and changes scores. Everyone with the room link can follow the scoreboard.</p>'+
   '<button class="btn primary block" id="cloudcreate" '+(!validate(state)||guest||!configured?"disabled":"")+'>Create shared room</button>'+
   '<label><span class="label">Join with a room code</span><input class="field" id="cloudcode" maxlength="16" placeholder="ABCD-EFGH-JKLM" autocapitalize="characters" autocomplete="off"></label><button class="btn block" id="cloudjoin" '+(!configured?"disabled":"")+'>Join scoreboard</button>'+
   '<button class="btn block" id="cloudrestore" '+(!configured?"disabled":"")+'>Recover host room</button>';
 }
 function openMenu(){
  const active=hostOwns(), room=guest||host;
  let html='';
  if(!configured)html+='<div class="notice">Cloud setup is not complete. Your local games still work normally.</div>';
  if(guest){
   html+='<div class="room-code">'+esc(pretty(guest.code))+'</div><button class="btn block" id="cloudinvite">Copy invitation link</button><button class="btn block" id="cloudleave">Return to my local game</button>';
  }else if(host){
   html+='<div class="room-code">'+esc(pretty(host.code))+'</div><p class="sub">'+esc(active?(conflict?"Another host changed the saved game. Resolve the conflict before syncing.":host.dirty?"Changes saved on this phone; waiting to sync.":"Your shared scores are saved in the cloud."):"Your existing room is available to reopen.")+'</p>'+
   '<button class="btn primary block" id="cloudinvite">Copy invitation link</button><button class="btn block" id="cloudkey">Copy private host recovery key</button>'+
   '<p class="hint">Keep the recovery key somewhere safe and private. Anyone with it and the room code can edit this room.</p>'+
   '<button class="btn block" id="cloudopenhost">'+(active?"View group statistics":"Open shared game")+'</button>'+
   (host.dirty&&!conflict?'<button class="btn block" id="cloudsync">Sync now</button>':'')+
   (conflict?'<button class="btn block" id="cloudconflict">Resolve sync conflict</button>':'')+
   '<button class="btn block" id="clouddetach">Disconnect this device</button><button class="btn block danger" id="clouddelete">Delete shared room from cloud</button>';
  }else html+=menuButtons();
  html+='<input class="field" id="cloudcopyfield" readonly hidden><p class="hint" id="cloudnotice" role="status">'+esc(status)+'</p>';
  modal(html);
  bind("#cloudinvite",()=>copyText(inviteURL(room.code)));
  bind("#cloudkey",()=>copyText(host.key));
  bind("#cloudleave",()=>{guest=null;persist();dialog.close();status="";render();updateBar()});
  bind("#cloudopenhost",()=>{if(active)showStats(host.snapshot);else openHost()});
  bind("#cloudsync",()=>{dialog.close();flush()});
  bind("#cloudconflict",()=>resolveConflict());
  bind("#clouddetach",()=>{if(host.dirty&&!confirm("There are unsynced changes. Disconnecting will stop cloud sync. Continue?"))return;if(!confirm("Make sure you saved the private recovery key first. Disconnect this host device?"))return;host=null;conflict=null;status="";persist();dialog.close();updateBar()});
  bind("#clouddelete",async()=>{if(!host||!confirm("Permanently delete this shared room and its cloud history? Local games on this phone remain."))return;const h=host;info("Deleting room…");try{if(!await rpc("mt_delete_room",{p_code:h.code,p_host_key:h.key}))throw Error("Room or host key not recognized.");host=null;conflict=null;status="Room deleted";persist();if(dialog.open)dialog.close();updateBar()}catch(e){info(e.message||"Could not delete room.")}});
  bind("#cloudcreate",createRoom);
  bind("#cloudjoin",()=>joinRoom(el("#cloudcode").value));
  bind("#cloudrestore",restoreForm);
 }
 async function createRoom(){
  if(!configured||!validate(state)||guest||host)return;
  if(!confirm("Share player names and recorded scores from this game with anyone who has the secret room link? Photos and other local game history are not shared."))return;
  const b=el("#cloudcreate");b.disabled=true;info("Creating your room…");
  const snapshot={active:cleanGame(state),history:[]},code=randomCode(),key=randomKey();
  // If the create response is lost, verify the same generated credentials before retrying.
  try{
   const r=await rpc("mt_create_room",{p_code:code,p_host_key:key,p_snapshot:snapshot});
   if(!validRoom(r))throw Error("Room was not created.");
   host={code,key,revision:r.revision,snapshot:r.snapshot,dirty:false};guest=null;
   status="";persist();updateBar();openMenu();
  }catch(e){
   // Verify ownership rather than retrying a possibly successful create.
   try{const ok=await rpc("mt_verify_host",{p_code:code,p_host_key:key});const r=ok&&await rpc("mt_get_room",{p_code:code});if(validRoom(r)){host={code,key,revision:r.revision,snapshot:r.snapshot,dirty:false};status="";persist();updateBar();openMenu();return}}catch{}
   info(e.message||"Could not create room. Try again when online.");b.disabled=false;
  }
 }
 async function joinRoom(value){
  const code=codeClean(value);if(!codeOK(code)){info("Enter a 12-character room code.");return}
  if(host&&host.code===code){info("This is your host room. Use Open shared game instead.");return}
  info("Joining…");
  try{const r=await rpc("mt_get_room",{p_code:code});if(!validRoom(r))throw Error("Room not found. Check the code.");guest=r;status="Live";persist();if(dialog.open)dialog.close();render();updateBar()}
  catch(e){info(e.message||"Could not join. Try again.");status="Unable to join room";updateBar()}
 }
 function restoreForm(){
  modal('<p class="sub">Restore a shared game with its room code and the private host recovery key.</p><label><span class="label">Room code</span><input class="field" id="recovercode" autocomplete="off" maxlength="16"></label><label><span class="label">Host recovery key</span><input class="field" id="recoverkey" type="password" autocomplete="off" maxlength="64"></label><button class="btn primary block" id="recover">Recover</button><p class="hint" id="cloudnotice" role="status"></p>');
  bind("#recover",async()=>{const code=codeClean(el("#recovercode").value),key=el("#recoverkey").value.trim().toLowerCase();if(!codeOK(code)||!keyOK(key)){info("Check your room code and 64-character recovery key.");return}info("Checking recovery key…");try{if(!await rpc("mt_verify_host",{p_code:code,p_host_key:key}))throw Error("Room or recovery key not recognized.");const r=await rpc("mt_get_room",{p_code:code});if(!validRoom(r))throw Error("Could not restore room.");host={code,key,revision:r.revision,snapshot:r.snapshot,dirty:false};guest=null;status="";persist();openHost()}catch(e){info(e.message||"Recovery failed.")}});
 }
 function openHost(){
  if(!host)return;
  if(validate(state)&&state.gameId!==host.snapshot.active.gameId){if(!confirm("Save your current game locally and open the shared room?"))return;archiveGame(state)}
  guest=null;state=toGame(host.snapshot.active);
  for(const g of host.snapshot.history)archiveGame(toGame(g));
  if(dialog.open)dialog.close();save();persist();render();updateBar();
 }
 function onSave(){
  if(guest||!hostOwns()){updateBar();return}
  const active=cleanGame(state);
  if(same(active,host.snapshot.active))return;
  host.snapshot={active,history:host.snapshot.history};host.dirty=true;
  persist();updateBar();schedule();
 }
 function rematch(previous,next){
  if(!host||guest||host.snapshot.active.gameId!==previous.gameId)return;
  const completed=cleanGame(previous),history=[completed,...host.snapshot.history.filter(g=>g.gameId!==completed.gameId)].slice(0,100);
  host.snapshot={active:cleanGame(next),history};host.dirty=true;persist();updateBar();schedule();
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(flush,750)}
 async function flush(){
  if(!configured||!host?.dirty||saving||conflict||!navigator.onLine)return;
  const h=host, snapshot=JSON.parse(JSON.stringify(h.snapshot)), rev=h.revision;
  saving=true;status="Syncing";
  try{
   const r=await rpc("mt_update_room",{p_code:h.code,p_host_key:h.key,p_revision:rev,p_snapshot:snapshot});
   if(host!==h)return;
   if(!validRoom(r))throw Error("Cloud reply invalid");
   if(r.conflict){
    // If previous request succeeded but its response was lost, acknowledge same snapshot.
    if(same(r.snapshot,snapshot)){h.revision=r.revision;h.dirty=!same(h.snapshot,snapshot)}
    else{conflict=r;status="Conflict";persist();updateBar();return}
   }else{h.revision=r.revision;h.dirty=!same(h.snapshot,snapshot)}
   status=h.dirty?"Pending sync":"Synced";persist();
  }catch{if(host===h){status="Offline / sync pending";persist()}}
  finally{saving=false;updateBar();if(host===h&&h.dirty&&!conflict&&status==="Pending sync")schedule()}
 }
 function resolveConflict(){
  if(!conflict||!host)return;modal('<div class="notice">Another host changed this game. Your local version is still on this phone. Choose which version to keep in the cloud.</div><button class="btn primary block" id="usecloud">Use cloud version</button><button class="btn block" id="uselocal">Keep my version and overwrite cloud</button>');
  bind("#usecloud",()=>{if(!confirm("Replace your shared local version with the latest cloud version?"))return;host.snapshot=conflict.snapshot;host.revision=conflict.revision;host.dirty=false;conflict=null;status="";persist();openHost()});
  bind("#uselocal",()=>{if(!confirm("Replace the existing cloud scores with this phone's version?"))return;host.revision=conflict.revision;host.dirty=true;conflict=null;persist();dialog.close();flush()});
 }
 function rankings(snapshot){
  const games=[snapshot.active,...snapshot.history].filter((g,i,a)=>a.findIndex(x=>x.gameId===g.gameId)===i).filter(g=>(g.ended||g.rounds.length>=g.start+1)&&g.rounds.length);
  const ranks=new Map();
  for(const g of games){const scores=gameTotals(g),best=Math.min(...scores);g.players.forEach((name,i)=>{const v=ranks.get(name)||{name,played:0,wins:0,total:0,rounds:0};v.played++;v.wins+=scores[i]===best?1:0;v.total+=scores[i];v.rounds+=g.rounds.length;ranks.set(name,v)})}
  return {games:games.length,rows:[...ranks.values()].sort((a,b)=>b.wins-a.wins||a.name.localeCompare(b.name))};
 }
 function statsHTML(snapshot){const s=rankings(snapshot);return '<section class="card"><div class="sectionhead"><h2>Group lifetime statistics</h2><span class="tag">'+s.games+' finished</span></div>'+(s.rows.length?'<div class="history"><table><thead><tr><th>Player</th><th>Played</th><th>Wins</th><th>Avg/round</th></tr></thead><tbody>'+s.rows.map(v=>'<tr><td>'+esc(v.name)+'</td><td>'+v.played+'</td><td>'+v.wins+'</td><td>'+(v.total/v.rounds).toFixed(1)+'</td></tr>').join("")+'</tbody></table></div>':'<p class="sub">Finish a game to start tracking statistics.</p>')+'</section>'}
 function showStats(snapshot){modal(statsHTML(snapshot))}
 function renderViewer(){
  if(!guest){updateBar();return false}
  const g=guest.snapshot.active,t=gameTotals(g),order=g.players.map((name,i)=>({name,score:t[i]})).sort((a,b)=>a.score-b.score);
  const done=g.ended||g.rounds.length>=g.start+1;
  app.innerHTML='<section class="roundcard card"><div class="eyebrow">Shared room · '+esc(pretty(guest.code))+'</div><div class="round-title">'+(done?"Final standings":"Double "+(g.start-g.rounds.length))+'</div><p class="sub">'+esc(status||"Watching live")+' · '+g.rounds.length+' rounds recorded</p></section>'+
   '<section class="card"><div class="sectionhead"><h2>Live leaderboard</h2><span class="tag">Lowest wins</span></div><div class="standing">'+order.map((p,i)=>'<div class="standingrow"><span class="rank">'+(i+1)+'</span><span class="name">'+esc(p.name)+'</span><span class="total">'+p.score+'<small>pts</small></span></div>').join("")+'</div></section>'+
   '<section class="card"><h2>Round history</h2>'+ (g.rounds.length?'<div class="history"><table><thead><tr><th>Double</th>'+g.players.map(n=>'<th>'+esc(n)+'</th>').join("")+'</tr></thead><tbody>'+g.rounds.map((r,i)=>'<tr><td>'+(g.start-i)+'</td>'+r.map(n=>'<td>'+n+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<p class="sub">Waiting for the host to record scores.</p>')+'</section>'+
   statsHTML(guest.snapshot)+'<button class="btn block" id="viewerexit">Back to my local game</button><p class="hint">Read-only scoreboard. Scores update about every 8 seconds while online.</p>';
  bind("#viewerexit",()=>{guest=null;status="";persist();render();updateBar()});return true;
 }
 async function refresh(){
  if(!guest||pollBusy||document.hidden)return;const code=guest.code;pollBusy=true;
  try{const r=await rpc("mt_get_room",{p_code:code,p_if_revision:guest.revision});if(!guest||guest.code!==code)return;if(r?.unchanged&&r.code===code&&r.revision===guest.revision){if(status!=="Live"){status="Live";renderViewer()}return}if(!validRoom(r))throw Error("Room unavailable");const changed=r.revision!==guest.revision||status!=="Live";guest=r;status="Live";persist();if(changed)renderViewer()}
  catch{if(guest?.code===code&&status!=="Offline · last saved scores"){status="Offline · last saved scores";renderViewer()}}
  finally{pollBusy=false;updateBar()}
 }
 window.mtCloud={onSave,rematch,renderViewer};
 readLocal();updateBar();
 if(guest){status="Last saved scores";renderViewer();refresh()}
 if(host?.dirty)schedule();
 setInterval(()=>{if(!document.hidden){refresh();if(host?.dirty&&!conflict)flush()}},8000);
 window.addEventListener("online",()=>{refresh();flush()});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){refresh();flush()}});
 const invite=new URLSearchParams(location.hash.slice(1)).get("room");
 if(invite&&codeOK(codeClean(invite))&&configured){
  history.replaceState(null,"",location.pathname+location.search);
  if(!guest||guest.code!==codeClean(invite)){openMenu();if(!host&&!guest){el("#cloudcode").value=pretty(codeClean(invite));joinRoom(invite)}else{modal('<p class="sub">Open the invited read-only scoreboard? Your local game stays on this device.</p><button class="btn primary block" id="openinvite">Open scoreboard</button><p class="hint" id="cloudnotice" role="status"></p>');bind("#openinvite",()=>joinRoom(invite))}}
 }
})();
