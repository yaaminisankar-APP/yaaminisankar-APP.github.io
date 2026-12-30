/* மூணு விதை – cloud layer (Supabase).
   Only signed-in 18+ users sync. Guests and under-18 users stay on the phone only.
   Never sent: moods, the letter to myself, seed notes, phone numbers. */
(function(){
const CFG = window.MV_CONFIG || {};
if (!window.supabase || !CFG.url) return;
const sb = window.supabase.createClient(CFG.url, CFG.key, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, flowType:"pkce"}});
window.MV_sb = sb;
Object.assign(T.ta, {"code_ph": "Email-ல வந்த code", "verify_code": "Login பண்ணுங்க", "resend_code": "Code வரலையா? மறுபடி அனுப்பு", "code_sent_to": "{e}-க்கு code அனுப்பியாச்சு. Email-ஐ பாருங்க (Spam folder-லயும்).", "bad_email": "சரியான Email போடுங்க", "bad_code": "Code சரியில்ல அல்லது காலாவதி ஆயிடுச்சு", "signed_in": "Login ஆயிடுச்சு. உங்க முன்னேற்றம் இனி பத்திரமா சேமிக்கப்படும்.", "g_soon": "Google login விரைவில். இப்போதைக்கு Email code பயன்படுத்துங்க.", "signout_q": "Logout பண்ணணுமா? உங்க தகவல் இந்த போன்லயும் இருக்கும்.", "del_confirm": "உங்க Account-உம் எல்லா தகவலும் நிரந்தரமா நீக்கப்படும். உறுதியா?", "clear_confirm": "இந்த போன்ல இருக்கிற எல்லா தகவலும் அழிக்கப்படும். உறுதியா?", "cp_many": "நிறைய முறை முயற்சி பண்ணிட்டீங்க. ஒரு மணி நேரம் கழிச்சு முயற்சி பண்ணுங்க.", "cp_net": "Internet இல்ல. மறுபடி முயற்சி பண்ணுங்க.", "cm_open": "{p} திறக்குது…", "sending": "அனுப்புறோம்…", "s_signin": "Login பண்ணுங்க", "restored": "உங்க பழைய முன்னேற்றம் திரும்ப வந்தாச்சு!", "signed_out": "Logout ஆயிடுச்சு"}); Object.assign(T.en, {"code_ph": "Code from your email", "verify_code": "Sign in", "resend_code": "No code? Send again", "code_sent_to": "Code sent to {e}. Check your email, including spam.", "bad_email": "Enter a valid email", "bad_code": "That code is wrong or has expired", "signed_in": "Signed in. Your progress is now backed up.", "g_soon": "Google sign-in is coming soon. Use an email code for now.", "signout_q": "Sign out? Your progress stays on this phone too.", "del_confirm": "This permanently deletes your account and all your data. Are you sure?", "clear_confirm": "This clears all data on this phone. Are you sure?", "cp_many": "Too many tries. Please try again in an hour.", "cp_net": "No internet. Please try again.", "cm_open": "Opening {p}…", "sending": "Sending…", "s_signin": "Sign in", "restored": "Your saved progress is back!", "signed_out": "Signed out"});
let user = null, googleOn = false, pushT = null, pulledFor = null, pendingEmail = "";
const events = [];
const AFTER_KEY = "moonu_vidhai_after_login";
const reloadApp = () => (window.MV_reload || (() => location.reload()))();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
function ensureGoalIds(){ goals.forEach(g => { if (!g.id) g.id = uuid(); }); }
function progressOf(S){ return (S.goals || []).reduce((x, g) => x + (g.seeds || 0), 0) * 10 + (S.pts || 0); }
function localState(){ try { return JSON.parse(store().getItem(STORE_KEY) || "null"); } catch (e) { return null; } }

/* ---- keep goal ids in the saved copy, and push to the cloud shortly after each change ---- */
const _save = saveState;
saveState = function(){ ensureGoalIds(); _save(); schedulePush(); };
function schedulePush(ms){ if (!user) return; clearTimeout(pushT); pushT = setTimeout(pushNow, ms || 4000); }
async function pushNow(){
 if (!user || !navigator.onLine) return;
 const S = localState(); if (!S) return;
 ensureGoalIds();
 const rows = goals.map((g, i) => ({id:g.id, user_id:user.id, type:g.type, exam_code: g.type === "exam" ? g.exam : null, semester: g.sem || 0,
  name: (g.name || "").slice(0, 80) || null, target_date: g.date || null, seeds: Math.min(90, g.seeds || 0), sort: i}));
 const r1 = await sb.from("goals").upsert(rows, {onConflict:"id"});
 await sb.from("user_state").upsert({user_id:user.id, state:S, progress:progressOf(S), updated_at:new Date().toISOString()}, {onConflict:"user_id"});
 if (!r1.error) while (events.length){
  const e = events.shift();
  const q = e.t === "seed_logs" ? sb.from("seed_logs").upsert(e.row, {onConflict:"goal_id,day,slot", ignoreDuplicates:true}) : sb.from(e.t).insert(e.row);
  const r = await q; if (r.error && !/duplicate/i.test(r.error.message || "")) { events.unshift(e); break; }
 }
}

/* ---- points: the server keeps its own capped copy; activity rows feed the admin totals ---- */
const _addPts = addPts;
addPts = function(kind){
 const v = _addPts(kind);
 if (v && user){
  sb.rpc("award_points", {p_kind: kind}).then(() => {}, () => {});
  const day = ymd(), g = goals[ag]; ensureGoalIds();
  if (kind === "seed") events.push({t:"seed_logs", row:{user_id:user.id, goal_id:g.id, day:day, slot:curSlot, kind:SEEDSET[goal][curSlot], busy_day:!!busy}});
  if (kind === "focus") events.push({t:"focus_sessions", row:{user_id:user.id, mode:fm, minutes: fm === "exam" ? examH*60 : (FM[fm].f || 25), goal_id:g.id, seed_slot: fFor >= 0 ? fFor : null, day:day}});
  if (kind === "med") events.push({t:"mind_sessions", row:{user_id:user.id, kind:medK, day:day}});
  schedulePush(1500);
 }
 return v;
};

/* ---- after sign-in: profile, restore or upload progress, unlocks ---- */
async function afterLogin(){
 if (!user || pulledFor === user.id) return; pulledFor = user.id;
 sb.from("profiles").update({lang:lang, is_adult:true, auto_voice:autoVoice, guide_mode:mMode, updated_at:new Date().toISOString()}).eq("id", user.id).then(() => {}, () => {});
 let adopted = false;
 try {
  const {data} = await sb.from("user_state").select("state,progress,updated_at").eq("user_id", user.id).maybeSingle();
  const L = localState(), lp = L ? progressOf(L) : 0;
  if (data && data.state && (data.progress > lp || !onb)){
   data.state.onb = true; store().setItem(STORE_KEY, JSON.stringify(data.state));
   booting = true; loadState(); booting = false; adopted = true;
  }
 } catch (e) {}
 await loadUnlocks();
 render();
 const after = store().getItem(AFTER_KEY); if (store().setItem) store().setItem(AFTER_KEY, "");
 if (adopted){ toast(t("restored")); go("home"); }
 else if (after) go(after);
 schedulePush(500);
}
async function loadUnlocks(){
 try {
  const {data} = await sb.from("entitlements").select("element,until").gt("until", new Date().toISOString());
  (data || []).forEach(e => { const u = Date.parse(e.until); if (e.element === "premium") premUntil = Math.max(premUntil, u); else ELU[e.element] = Math.max(ELU[e.element] || 0, u); });
 } catch (e) {}
}
async function loadPublic(){
 try {
  const {data} = await sb.from("app_settings").select("key,value");
  (data || []).forEach(r => { if (r.key === "premium_gate") gate = r.value === true; });
 } catch (e) {}
 try {
  const {data} = await sb.from("communities").select("*").eq("active", true).order("sort");
  if (data && data.length){
   COMMS.length = 0;
   data.forEach(c => COMMS.push({id:c.id, p:c.platform, type:c.kind, tags:c.tags || ["*"], ta:c.name_ta, en:c.name_en, url:c.url, minAge:c.min_age || 0}));
  }
 } catch (e) {}
 try {
  const r = await fetch(CFG.url + "/auth/v1/settings", {headers:{apikey:CFG.key}});
  const j = await r.json(); googleOn = !!(j.external && j.external.google);
 } catch (e) {}
 render();
}
// community cards: real invite links, right label per platform, 18+ lock for groups
commCard = function(c){
 const pl = c.p === "yt" ? "YouTube" : t(c.p === "wa" ? "cm_wa" : "cm_tg"), ty = c.type === "yt" ? "@KathaiTharumPaadam" : t(c.type === "channel" ? "cm_channel" : "cm_group");
 const icn = c.p === "yt" ? "youtube" : c.p === "wa" ? "message-circle" : "send";
 const note = t(c.type === "yt" ? "cm_yt_note" : c.type === "channel" ? "cm_ch_note" : "cm_gr_note");
 const locked = !adult && (c.type === "group" || (c.minAge || 0) >= 18);
 const btn = locked ? '<span class="cmlock">' + esc(t("cm_18")) + '</span>'
  : c.url ? '<a class="cmb' + (c.p === "yt" ? " yt" : "") + '" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(t(c.p === "yt" ? "cm_sub" : "cm_join")) + '</a>'
  : '<button class="cmb" data-cm="' + esc(c.id) + '">' + esc(t("cm_join")) + '</button>';
 return '<div class="cm"><span class="cmi ' + c.p + '"><i data-lucide="' + icn + '"></i></span><span class="cmx"><b>' + esc(c[lang] || c.ta) + '</b><small>' + esc(pl + " " + ty) + '</small><small class="cmn">' + esc(note) + '</small></span>' + btn + '</div>';
};

/* ---- sign-in screen ---- */
function show(id, on){ const el = $(id); if (el) el.hidden = !on; }
async function sendCode(){
 const email = ($("emailIn").value || "").trim().toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { toast(t("bad_email")); return; }
 const b = $("bSend"); b.disabled = true; b.textContent = t("sending");
 const {error} = await sb.auth.signInWithOtp({email:email, options:{shouldCreateUser:true}});
 b.disabled = false; b.textContent = t("send_code");
 if (error){ toast(navigator.onLine ? error.message : t("cp_net")); return; }
 pendingEmail = email; show("codeBox", true); toast(t("code_sent_to", {e:email})); setTimeout(() => $("codeIn").focus(), 50);
}
replaceListener("bEmail", () => { show("emailBox", true); $("emailIn").focus(); });
replaceListener("bSend", sendCode);
replaceListener("bGoogle", async () => {
 if (!googleOn){ toast(t("g_soon")); show("emailBox", true); return; }
 store().setItem(AFTER_KEY, onb ? "home" : "exam");
 await sb.auth.signInWithOAuth({provider:"google", options:{redirectTo: location.href.split("#")[0].split("?")[0]}});
});
$("bVerify").addEventListener("click", async () => {
 const code = ($("codeIn").value || "").replace(/\D/g, "");
 if (code.length < 6 || code.length > 8){ toast(t("bad_code")); return; }
 const b = $("bVerify"); b.disabled = true;
 const {error} = await sb.auth.verifyOtp({email:pendingEmail, token:code, type:"email"});
 b.disabled = false;
 if (error){ toast(t("bad_code")); return; }
 toast(t("signed_in"));
 store().setItem(AFTER_KEY, onb ? "home" : "exam");
});
$("bResend").addEventListener("click", sendCode);
$("codeIn").addEventListener("keydown", (ev) => { if (ev.key === "Enter") $("bVerify").click(); });

/* ---- settings: account row, delete / clear ---- */
const accRow = $("sAccV").parentNode; accRow.style.cursor = "pointer";
accRow.addEventListener("click", async () => {
 if (user){ if (confirm(t("signout_q"))){ await sb.auth.signOut(); toast(t("signed_out")); } return; }
 if (!adult){ toast(t("cp_login")); return; }
 go("signin");
});
replaceListener("bDelete", async () => {
 if (!confirm(t(user ? "del_confirm" : "clear_confirm"))) return;
 clearTimeout(pushT); booting = true;   // stop any further saving while we wipe
 if (user){
  const {error} = await sb.rpc("delete_my_account");
  if (error){ booting = false; toast(navigator.onLine ? error.message : t("cp_net")); return; }
  try { await sb.auth.signOut(); } catch (e) {}
 }
 const st = store(); if (st.removeItem) st.removeItem(STORE_KEY); else st.setItem(STORE_KEY, "");
 reloadApp();
});
const _render = render;
render = function(){
 _render();
 const a = $("sAccV"); if (a) a.textContent = user ? (user.email || "✓") : (adult ? t("s_signin") : t("s_guest"));
 const d = $("delLbl"); if (d) d.textContent = t(user ? "s_delete" : "s_clear");
};

/* ---- coupons are checked by the server only ---- */
const ERR = {invalid:"cp_invalid", expired:"cp_expired", full:"cp_full", used:"cp_used", login:"cp_login", too_many:"cp_many"};
redeem = async function(){
 const code = $("cpIn").value.trim().toUpperCase().replace(/\s+/g, ""); if (!code) return;
 const local = COUPONS[code];
 if (local && local.el){   // a 1000-point reward code earned on this phone
  usedCodes[code] = 1; ELU[local.el] = Math.max(Date.now(), ELU[local.el] || 0) + 30*86400000;
  if (user) sb.rpc("claim_reward", {p_threshold: (rewards.find(r => r.code === code) || {}).at || 1000, p_element: local.el}).then(() => {}, () => {});
  $("cpIn").value = ""; cpMsg = {cls:"ok", key:"cp_el_ok", vars:{el:t(local.el), date:fdate(ELU[local.el])}}; render(); return;
 }
 if (!user){ cpMsg = {cls:"err", key:"cp_login"}; render(); return; }
 if (!navigator.onLine){ cpMsg = {cls:"err", key:"cp_net"}; render(); return; }
 const {data, error} = await sb.rpc("redeem_coupon", {p_code: code});
 if (error || !data){ cpMsg = {cls:"err", key:"cp_net"}; render(); return; }
 if (!data.ok){ cpMsg = {cls:"err", key: ERR[data.err] || "cp_invalid"}; render(); return; }
 const until = Date.parse(data.until);
 if (data.element === "premium"){ premUntil = Math.max(premUntil, until); premCode = code; cpMsg = {cls:"ok", key:"cp_ok", vars:{date:fdate(until), d:Math.round((until - Date.now())/86400000)}}; }
 else { ELU[data.element] = Math.max(ELU[data.element] || 0, until); cpMsg = {cls:"ok", key:"cp_el_ok", vars:{el:t(data.element), date:fdate(until)}}; }
 $("cpIn").value = ""; render();
};
replaceListener("cpApply", () => redeem());

/* ---- session ---- */
sb.auth.onAuthStateChange((ev, session) => {
 user = session && session.user ? session.user : null;
 if (user) setTimeout(afterLogin, 0); else pulledFor = null;
 render();
});
window.addEventListener("online", () => schedulePush(500));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") pushNow(); });
loadPublic();
})();
