/* RP Kit for SillyTavern: Inventory / Combat / Group Fix. Three independent toggles. */
(() => {
'use strict';
const K = 'rpkit', BAG = 25;
const C = () => SillyTavern.getContext();
const SLOTS = ['head', 'lhand', 'rhand', 'cloth', 'chest', 'armor', 'under', 'shoes'];
const SL = { head: 'head', lhand: 'lhand', rhand: 'rhand', cloth: 'cloth', clothing: 'cloth', chest: 'chest', bra: 'chest', armor: 'armor', armour: 'armor', under: 'under', underwear: 'under', shoes: 'shoes', feet: 'shoes' };
const DEF = { inv: true, combat: true, group: true, roles: true, aistats: false, ooc: true };
const KW = /\b(attack\w*|stab\w*|slash\w*|slic(e|es|ed|ing)|punch\w*|kick\w*|strik(e|es|ing)|struck|shoot\w*|fires? at|lunge\w*|tackl\w*|ambush\w*|duel\w*|fight\w*|brawl\w*|battle\w*|combat|smash\w*|impal\w*|behead\w*|hack(s|ed|ing)?|grappl\w*|draws? (his |her |their |my |a |the )?(sword|blade|dagger|axe|bow|weapon|knife|gun|spear))\b/i;

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = x => { const n = parseFloat(String(x ?? '').replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
const d = n => 1 + Math.floor(Math.random() * n);
const md = v => Math.floor((v - 10) / 2);

const cfg = () => {
    const e = C().extensionSettings;
    e[K] = e[K] || {};
    for (const k in DEF) if (e[K][k] === undefined) e[K][k] = DEF[k];
    return e[K];
};
const S = () => {
    const m = C().chatMetadata;
    if (!m[K]) m[K] = { inv: {}, cs: {}, fight: { on: false, calm: 0, who: [] }, snap: {}, notes: [] };
    return m[K];
};
const P = (id, text, depth = 1) => C().setExtensionPrompt(id, text || '', 1, depth, false, 0);
const recent = n => C().chat.slice(-n).map(m => (m.mes || '').toLowerCase()).join(' ');

function present() {
    const c = C();
    if (c.groupId) {
        const g = (c.groups || []).find(x => String(x.id) === String(c.groupId));
        return (g?.members || []).map(av => c.characters.find(ch => ch.avatar === av)?.name).filter(Boolean);
    }
    return c.name2 ? [c.name2] : [];
}
function who(o, fb) {
    const c = C(); o = (o || '').trim();
    if (!o) return fb;
    if (/^(user|you|\{\{user\}\}|player)$/i.test(o)) return c.name1;
    return [c.name1, ...present(), fb].find(n => n && n.toLowerCase() === o.toLowerCase()) || o;
}

/* ───────────── INVENTORY ───────────── */
const mk = (n, dsc, s, v, g) => {
    const it = { n: n.slice(0, 60), d: (dsc || '').slice(0, 280), s: clamp(Math.round(num(s)), 0, 10), v: Math.max(0, Math.round(num(v))) };
    const dm = Math.round(num(g)); if (dm > 0) it.dmg = clamp(dm, 1, 20);
    return it;
};
const score = (it, mx) => 0.65 * it.s / 10 + 0.35 * (mx ? it.v / mx : 0) + (it.dmg ? 0.05 : 0);
const findIn = (arr, q) => {
    q = (q || '').toLowerCase().trim(); if (!q) return -1;
    const i = arr.findIndex(x => x.n.toLowerCase() === q);
    return i >= 0 ? i : arr.findIndex(x => x.n.toLowerCase().includes(q) || q.includes(x.n.toLowerCase()));
};
const getI = o => (S().inv[o] = S().inv[o] || { eq: {}, bag: [] });

function toBag(o, it, notes) {
    const I = getI(o);
    if (I.bag.length >= BAG) {
        const all = [...I.bag, it], mx = Math.max(1, ...all.map(x => x.v));
        all.sort((a, b) => score(a, mx) - score(b, mx));
        const out = all[0];
        notes.push(`${o}'s bag was full: ${out.v > 0 ? 'sold' : 'tossed'} ${out.n}${out.v > 0 ? ` for ~${Math.ceil(out.v / 2)}` : ''}${out === it ? ' instead of keeping it' : ' to make room'}`);
        if (out === it) return;
        I.bag = I.bag.filter(x => x !== out);
    }
    I.bag.push(it);
}

function applyInv(raw, fb, notes) {
    for (const line of raw.split('\n')) {
        const p = line.split('|').map(x => x.trim());
        if (p.length < 2) continue;
        const op = p[0].toUpperCase(), o = who(p[1], fb), I = getI(o);
        if (op === '+' && p[2]) {
            toBag(o, mk(p[2], p[3], p[4], p[5], p[6]), notes);
        } else if (op === 'E') {
            const slot = SL[(p[2] || '').toLowerCase()], j = findIn(I.bag, p[3]);
            if (!slot || j < 0) continue;
            const it = I.bag[j];
            if ((slot === 'lhand' || slot === 'rhand') && !it.dmg) continue;
            I.bag.splice(j, 1);
            const old = I.eq[slot]; I.eq[slot] = it;
            if (old) toBag(o, old, notes);
        } else if (op === 'U') {
            const slot = SL[(p[2] || '').toLowerCase()];
            if (slot && I.eq[slot]) { const it = I.eq[slot]; delete I.eq[slot]; toBag(o, it, notes); }
        } else if (op === '-') {
            let it = null, j = findIn(I.bag, p[2]);
            if (j >= 0) it = I.bag.splice(j, 1)[0];
            else {
                const q = (p[2] || '').toLowerCase();
                const k = q && Object.keys(I.eq).find(x => I.eq[x].n.toLowerCase().includes(q));
                if (k) { it = I.eq[k]; delete I.eq[k]; }
            }
            if (it && it.s >= 7) notes.push(`${o} lost something dear (${it.n}: ${p[3] || 'gone'}); they are upset`);
        } else if (op === 'S') {
            let it = I.bag[findIn(I.bag, p[2])];
            if (!it) { const q = (p[2] || '').toLowerCase(); const k = q && Object.keys(I.eq).find(x => I.eq[x].n.toLowerCase().includes(q)); it = k && I.eq[k]; }
            if (it) { it.s = clamp(Math.round(num(p[3])), 0, 10); if (p[4]) it.v = Math.max(0, Math.round(num(p[4]))); }
        }
    }
}

const IR = `[INVENTORY: Track gear per character. Slots: head, lhand, rhand (weapons only; sheathed at belt unless drawn), cloth, chest (bra; female chars), armor, under, shoes. Unlisted slot = empty. Bag max 25. Narrate exactly what is worn/held; never contradict it. Whenever an item is gained, equipped, removed, lost/stolen/broken, or sentiment shifts, end the reply with <inv>one op per line</inv>:
+|Owner|Item|1-2 vivid sentences from owner's view, embellishing details given|sentiment 0-10|value in local currency (integer)|dmg 1-12 (weapons only)
E|Owner|slot|Item (must be in bag)
U|Owner|slot
-|Owner|Item|why
S|Owner|Item|new sentiment
Sentiment = owner's personal attachment; it rises/falls with their experiences and opinion of the item. Owners are visibly upset when high-sentiment items are lost, stolen or broken.]`;

const fmtI = (it, full) => full ? `${it.n} (${it.d}) [s${it.s} v${it.v}${it.dmg ? ' dmg' + it.dmg : ''}]` : it.n;
function invText() {
    const s = S(), rec = recent(3), out = [];
    for (const n of [C().name1, ...present()]) {
        const I = s.inv[n]; if (!I) continue;
        const eq = SLOTS.filter(k => I.eq[k]).map(k => `${k}: ${fmtI(I.eq[k], true)}`);
        const bag = I.bag.map(it => fmtI(it, rec.includes(it.n.toLowerCase())));
        out.push(`${n}: ${eq.join(' | ') || 'nothing equipped'} || bag ${I.bag.length}/${BAG}: ${bag.join(', ') || 'empty'}`);
    }
    return IR + (out.length ? '\n' + out.join('\n') : '') + (s.notes.length ? '\nNotes: ' + s.notes.join('; ') : '');
}

/* ───────────── COMBAT ───────────── */
const fromNums = a => {
    const st = x => clamp(Math.round(x), 3, 20), H = clamp(Math.round(a[7]), 4, 400);
    return { str: st(a[0]), dex: st(a[1]), con: st(a[2]), int: st(a[3]), wis: st(a[4]), cha: st(a[5]), lvl: clamp(Math.round(a[6]), 1, 20), hp: H, mhp: H, ac: clamp(Math.round(a[8]), 8, 25) };
};
function heur(name, card) {
    const t = (card || '').toLowerCase(), b = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    const up = (re, k, n) => { if (re.test(t)) b[k] += n; };
    up(/warrior|knight|soldier|guard|barbarian|orc|brute|muscular|strong|mercenary|gladiator|blacksmith/, 'str', 4);
    up(/warrior|knight|barbarian|orc|tough|soldier|veteran/, 'con', 3);
    up(/thief|rogue|assassin|archer|agile|nimble|dancer|ranger|swift|slender|acrobat/, 'dex', 4);
    up(/mage|wizard|scholar|sorcer|witch|clever|genius|alchemist|librarian/, 'int', 4);
    up(/priest|cleric|druid|monk|wise|seer|healer/, 'wis', 4);
    up(/charming|noble|bard|seductive|queen|princess|diplomat|beautiful|courtesan/, 'cha', 3);
    up(/frail|weak|child|elderly|sickly|petite|delicate|timid|shy/, 'str', -3);
    up(/frail|sickly|elderly/, 'con', -3);
    const h = [...name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach((k, i) => { b[k] = clamp(b[k] + ((h >> (i * 3)) % 3) - 1, 3, 20); });
    const lvl = /veteran|captain|general|master|legend|champion|queen|king/.test(t) ? 7 : /warrior|knight|mage|rogue|assassin|soldier/.test(t) ? 4 : 2;
    const hp = 8 + lvl * (5 + md(b.con)), ac = 10 + Math.max(0, md(b.dex)) + (/knight|armor|plate|guard|soldier/.test(t) ? 4 : 0);
    return fromNums([b.str, b.dex, b.con, b.int, b.wis, b.cha, lvl, hp, ac]);
}
function cardText(name) {
    const c = C();
    if (name === c.name1) return (c.powerUserSettings?.persona_description || (window.$ ? $('#persona_description').val() : '') || '');
    const ch = c.characters.find(x => x.name === name);
    return ch ? [ch.description, ch.personality].filter(Boolean).join(' ') : '';
}
const clean = s => (s || '').replace(/\|/g, '/').replace(/\{\{|\}\}/g, '').replace(/[{}]/g, '(').replace(/\s+/g, ' ').trim();
async function genStats(name) {
    const card = clean(cardText(name)).slice(0, 1500);
    if (!cfg().aistats) return heur(name, card);
    try {
        const p = `Assign D&D 5e combat stats to ${clean(name)} based on this description. Reply with ONLY nine integers separated by commas: STR,DEX,CON,INT,WIS,CHA (3-20),LEVEL (1-12),MAX HP,AC. Description: ${card || 'an ordinary adult'}`;
        const r = await C().executeSlashCommandsWithOptions('/genraw ' + p, { handleParserErrors: false, handleExecutionErrors: false });
        const a = (String(r?.pipe || '').match(/\d+/g) || []).map(Number);
        if (a.length >= 9) return fromNums(a);
    } catch (e) { console.warn('[rpkit] stat gen failed, using heuristic', e); }
    return heur(name, card);
}
const wpn = I => I ? [I.eq.rhand, I.eq.lhand].filter(Boolean).sort((a, b) => (b.dmg || 0) - (a.dmg || 0))[0] : null;

const CR = `[COMBAT MODE: D&D-stat driven and choreographed like a big-budget Hollywood fight: shifting positions, terrain, momentum swings, near-misses, injuries; graphic, kinetic, cinematic. Cover about 3 rounds per reply; the fight runs several replies unless the mismatch is extreme. Higher DEX acts first. Resolve with the stats/dice below, using each fighter's dice in order: an attack hits if its total >= target AC (c = critical, double damage; f = fumble/miss). Never show numbers, stats or dice in the prose, only consequences. {{user}} acts only through their own posts; never write their actions. End the reply with <fight>H|Name|HP left</fight> (one line per fighter who took damage) and add <fight>end</fight> when the fight is over. New enemies get stats once: <cs>Name|STR|DEX|CON|INT|WIS|CHA|LVL|HP|AC</cs>]`;
function combatText() {
    const s = S();
    const rows = (s.fight.who || []).map(n => {
        const c = s.cs[n]; if (!c) return null;
        if (c.hp <= 0) return `${n}: DOWN`;
        const w = wpn(s.inv[n]), pb = 2 + Math.floor((c.lvl - 1) / 4), m = Math.max(md(c.str), md(c.dex)), die = w ? w.dmg : 2;
        const atk = [0, 0, 0].map(() => { const r = d(20); return r === 20 ? '20c' : r === 1 ? '1f' : String(r + pb + m); });
        const dmg = [0, 0, 0].map(() => Math.max(1, d(die) + m));
        return `${n}: STR${c.str} DEX${c.dex} CON${c.con} INT${c.int} WIS${c.wis} CHA${c.cha} HP${c.hp}/${c.mhp} AC${c.ac} ${w ? w.n + ' d' + w.dmg : 'unarmed'} | atk ${atk.join(',')} | dmg ${dmg.join(',')}`;
    }).filter(Boolean);
    return CR + '\n' + rows.join('\n');
}
const csKey = n => { const s = S(), q = (n || '').toLowerCase(); return Object.keys(s.cs).find(k => k.toLowerCase() === q); };
function applyCs(raw) {
    const s = S();
    for (const line of raw.split('\n')) {
        const p = line.split('|').map(x => x.trim()), a = p.slice(1).map(num);
        if (p[0] && a.length >= 9) { if (!csKey(p[0])) s.cs[p[0]] = fromNums(a); const k = csKey(p[0]); if (!s.fight.who.includes(k)) s.fight.who.push(k); }
    }
}
function applyFight(raw) {
    const s = S(); let ended = false;
    for (const line of raw.split(/\n|;/)) {
        const t = line.trim(); if (!t) continue;
        if (/^end$/i.test(t)) { ended = true; continue; }
        const p = t.split('|').map(x => x.trim());
        if (p[0].toUpperCase() === 'H') { const k = csKey(p[1]); if (k) s.cs[k].hp = clamp(Math.round(num(p[2])), 0, s.cs[k].mhp); }
    }
    return ended;
}

/* ───────────── GROUP FIX ───────────── */
function groupDirective() {
    const c = C(), me = c.name2, others = present().filter(n => n !== me);
    return `[Write ONLY ${me}'s next turn. Never write dialogue, actions, thoughts or reactions for ${c.name1}${others.length ? ' or for ' + others.join(', ') : ''}, and do not start lines with name labels. Lines tagged [Name]: in the history are other characters' past turns, not yours. Stop when ${me}'s turn ends; the others reply on their own turn.]`;
}
function trimCross(msg, t) {
    const c = C(); if (!c.groupId || !cfg().group || !msg.name) return t;
    const rest = [c.name1, ...present()].filter(n => n && n !== msg.name);
    t = t.replace(new RegExp('^\\s*(?:\\*\\*|\\[)?' + esc(msg.name) + '(?:\\*\\*|\\])?\\s*:\\s*', 'i'), '');
    let cut = -1;
    for (const o of rest) {
        const m = new RegExp('(?:^|\\n)[ \\t]*(?:\\*\\*|\\[|_)?' + esc(o) + '(?:\\*\\*|\\]|_)?[ \\t]*:', 'i').exec(t);
        if (m && m.index > 0 && (cut < 0 || m.index < cut)) cut = m.index;
    }
    return cut > 0 ? t.slice(0, cut).trimEnd() : t;
}
function onPromptReady(data) {
    try {
        const c = C(), st = cfg();
        if (!st.group || !st.roles || !c.groupId || !data?.chat) return;
        const me = c.name2, names = present(), norm = n => n.replace(/[^\w-]/g, '_');
        for (const m of data.chat) {
            if (m.role !== 'assistant' || typeof m.content !== 'string') continue;
            let sp = m.name && names.find(n => n === m.name || norm(n) === m.name), body = m.content;
            const mm = body.match(/^\s*([^:\n]{1,40}):\s+/);
            if (mm) { const f = names.find(n => n.toLowerCase() === mm[1].trim().toLowerCase()); if (f) { sp = sp || f; body = body.slice(mm[0].length); } }
            if (!sp || sp === me) { m.content = body; continue; }
            m.role = 'user'; m.content = `[${sp}]: ${body}`; delete m.name;
        }
    } catch (e) { console.error('[rpkit]', e); }
}

/* ───────────── OOC ───────────── */
const OOC_RE = /(?:^|[\s(\[*])ooc\s*:/i, RESUME_RE = /resume\s+(?:the\s+)?role[\s-]?play/i, CARD_RE = /\b(card|character sheet|profile|stat block|npc)\b/i;
const TPL = ['Name', 'Age', 'Race', 'Sex', 'Height', 'Weight', 'Face Details', 'Clothing', 'Breast Size and Shape', 'Genital Appearance', 'Personality', 'Likes', 'Dislikes', 'Sense of Humor', 'Quirks', 'Kinks', 'Skills', 'Occupation', 'History'];
const RESUME_TXT = '[Roleplay resumes now. Return to in-character narration exactly where the scene left off, using any setup, gear and notes agreed out of character. No OOC commentary.]';
function oocState() {
    let on = false, turned = -1, last = -1, lastText = '';
    C().chat.forEach((m, i) => {
        if (!m.is_user || m.is_system) return;
        const t = m.mes || ''; last = i; lastText = t;
        if (on && RESUME_RE.test(t) && t.length < 120) { on = false; turned = i; }
        else if (!on && OOC_RE.test(t)) on = true;
    });
    return { on, resumeNow: !on && turned >= 0 && turned === last, lastText };
}
const oocText = last => `[OOC MODE: roleplay is PAUSED. Do not write in-character dialogue, narration, actions or scene continuation. Answer {{user}} directly as the AI, plainly and concisely, out of character. You may: set up starting gear (emit <inv> ops per the inventory rules, owner = the named character); accept information or direction (confirm briefly, and for anything that must persist add <note>one short standing instruction</note>); write character cards on request. All characters are adults (18+). Stay out of character until {{user}} says "resume roleplay".]`
    + (CARD_RE.test(last) ? '\nCharacter cards must use exactly this template, every field filled, in this order, bold label then value:\n' + TPL.map(f => `**${f}:**`).join('\n') + '\nInvent fitting details for any field not given, consistent with the story so far.' : '');

/* ───────────── EVENTS ───────────── */
async function onGen(type, params, dry) {
    try {
        if (dry || type === 'quiet' || type === 'impersonate') return;
        const c = C(), st = cfg(), s = S();
        const o = st.ooc ? oocState() : { on: false, resumeNow: false, lastText: '' };
        P('rpkit_inv', st.inv ? invText() : '');
        P('rpkit_ooc', o.on ? oocText(o.lastText) : o.resumeNow ? RESUME_TXT : '', 0);
        P('rpkit_nts', s.nts && s.nts.length ? `[Standing notes: ${s.nts.join('; ')}]` : '');
        if (st.combat && !o.on) {
            const f = s.fight;
            if (!f.on) {
                let lastAI = -1, lastU = '';
                for (let i = c.chat.length - 1; i >= 0 && (lastAI < 0 || !lastU); i--) {
                    const m = c.chat[i]; if (m.is_system) continue;
                    if (m.is_user) { if (!lastU) lastU = m.mes || ''; } else if (lastAI < 0) lastAI = i;
                }
                const aiHit = lastAI >= 0 && lastAI > (f.off ?? -1) && KW.test(c.chat[lastAI].mes || '');
                if (KW.test(lastU) || aiHit) {
                    f.on = true; f.calm = 0; f.who = [c.name1, ...present()];
                    for (const n of f.who) if (s.cs[n]) s.cs[n].hp = s.cs[n].mhp;
                }
            }
            if (f.on) {
                for (const n of f.who) if (!s.cs[n]) { window.toastr?.info('Generating combat stats: ' + n); s.cs[n] = await genStats(n); }
                P('rpkit_cmb', combatText());
            } else P('rpkit_cmb', '');
        } else P('rpkit_cmb', '');
        P('rpkit_grp', st.group && c.groupId && !o.on ? groupDirective() : '', 0);
    } catch (e) { console.error('[rpkit]', e); }
}

async function onMsg(idx, type) {
    try {
        const c = C(), msg = c.chat[idx], st = cfg();
        if (!msg || msg.is_user || msg.is_system || type === 'impersonate') return;
        const s = S(); let t = msg.mes || '';
        const oo = st.ooc ? oocState() : { on: false };
        const before = t, trk = st.inv || st.combat || st.ooc;
        if (trk) {
            if (type === 'swipe' || type === 'regenerate') {
                const sn = s.snap[idx];
                if (sn) { const o = JSON.parse(sn); s.inv = o.inv; s.cs = o.cs; s.fight = o.fight; s.nts = o.nts || []; }
            } else if (type !== 'continue') {
                for (const k of Object.keys(s.snap)) if (+k > idx || +k < idx - 8) delete s.snap[k];
                s.snap[idx] = JSON.stringify({ inv: s.inv, cs: s.cs, fight: s.fight, nts: s.nts || [] });
            }
            if (type !== 'continue') s.notes = [];
        }
        const grab = tag => { const o = []; t = t.replace(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'gi'), (_, x) => { o.push(x); return ''; }); return o.join('\n'); };
        const inv = grab('inv'), cs = grab('cs'), fi = grab('fight'), nt = grab('note');
        t = t.replace(/<(inv|fight|cs|note)>[\s\S]*$/i, '');
        t = trimCross(msg, t).trimEnd();
        if (trk) {
            if (st.inv && inv) applyInv(inv, msg.name, s.notes);
            if (st.ooc && oo.on && nt) {
                s.nts = s.nts || [];
                for (const x of nt.split('\n').map(y => y.trim().slice(0, 200)).filter(Boolean)) if (!s.nts.includes(x)) s.nts.push(x);
                s.nts = s.nts.slice(-12);
            }
            if (st.combat) {
                if (cs) applyCs(cs);
                let ended = fi ? applyFight(fi) : false;
                const f = s.fight;
                if (f.on && !oo.on) {
                    if (ended) f.on = false;
                    else if (fi || KW.test(t)) f.calm = 0;
                    else if (++f.calm >= 3) f.on = false;
                    if (!f.on) { f.who = []; f.off = idx; }
                }
            }
        }
        if (t !== before) {
            msg.mes = t;
            if (Array.isArray(msg.swipes)) { const i = msg.swipe_id ?? 0; if (msg.swipes[i] !== undefined) msg.swipes[i] = t; }
            try { c.updateMessageBlock?.(idx, msg); } catch { /* ignore */ }
            await c.saveChat?.();
        }
        await c.saveMetadata?.();
    } catch (e) { console.error('[rpkit]', e); }
}

/* ───────────── UI ───────────── */
async function editState() {
    const c = C(), { snap, ...rest } = S(), cur = JSON.stringify(rest, null, 1);
    let res;
    try { res = await c.callGenericPopup('RP Kit state (edit JSON)', c.POPUP_TYPE.INPUT, cur, { rows: 18, wide: true, large: true }); }
    catch { res = window.prompt('RP Kit state JSON', cur); }
    if (!res || typeof res !== 'string') return;
    try { Object.assign(S(), JSON.parse(res)); await c.saveMetadata(); window.toastr?.success('Saved'); }
    catch { window.toastr?.error('Invalid JSON'); }
}
function ui() {
    const st = cfg();
    const box = (id, label) => `<label class="checkbox_label"><input type="checkbox" id="rpkit_${id}"><span>${label}</span></label>`;
    $('#extensions_settings2').append(`<div class="rpkit-settings"><div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>RP Kit</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content">
${box('inv', 'Inventory')}${box('combat', 'Combat')}${box('group', 'Group chat fix')}${box('roles', 'Group fix: relabel other characters\' past turns (stronger)')}${box('ooc', 'OOC commands: ((ooc: message)) pauses roleplay until you say resume roleplay')}${box('aistats', 'Combat: AI-written stats (extra API call, may error on some APIs)')}
<div class="menu_button" id="rpkit_edit">View / edit chat state</div><div class="menu_button" id="rpkit_reset">Reset chat state</div></div></div></div>`);
    for (const k of Object.keys(DEF)) $('#rpkit_' + k).prop('checked', st[k]).on('change', e => { cfg()[k] = e.target.checked; C().saveSettingsDebounced(); });
    $('#rpkit_edit').on('click', editState);
    $('#rpkit_reset').on('click', async () => { delete C().chatMetadata[K]; await C().saveMetadata(); window.toastr?.success('RP Kit state reset'); });
}

jQuery(() => {
    if (window.__rpkit) return; window.__rpkit = true;
    const c = C(), ev = c.eventTypes || c.event_types;
    ui();
    c.eventSource.on(ev.GENERATION_STARTED, onGen);
    c.eventSource.on(ev.MESSAGE_RECEIVED, onMsg);
    c.eventSource.on(ev.CHAT_COMPLETION_PROMPT_READY, onPromptReady);
    c.eventSource.on(ev.CHAT_CHANGED, () => { P('rpkit_inv', ''); P('rpkit_cmb', ''); P('rpkit_nts', ''); P('rpkit_grp', '', 0); P('rpkit_ooc', '', 0); });
});

if (globalThis.__RPKIT_TEST) globalThis.__RPKIT_TEST = { applyInv, applyCs, applyFight, trimCross, invText, combatText, onPromptReady, S, oocState, oocText };
})();
