const $ = s => document.querySelector(s);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const safeId = v => (typeof v === 'string' && /^[A-Za-z0-9_-]+$/.test(v)) ? v : uid();
function freshId(used) {
    let id;
    do { id = uid() } while (used.has(id));
    used.add(id);
    return id
}
const themeLabel = t => t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : 'System';


const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const isDate = s => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00');
    return !isNaN(d.getTime()) && d.getFullYear() === +s.slice(0, 4) && d.getMonth() + 1 === +s.slice(5, 7) && d.getDate() === +s.slice(8, 10);
};
const wk = s => (new Date(s + 'T00:00:00').getDay() + 6) % 7;
const fmt = s => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const todayIdx = () => wk(today());
const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
function dateForWeekday(idx, refDate) {
    const ref = new Date((isDate(refDate) ? refDate : today()) + 'T00:00:00');
    const cur = (ref.getDay() + 6) % 7;
    const d = new Date(ref); d.setDate(ref.getDate() + (idx - cur));
    return iso(d)
}
// Shift a YYYY-MM-DD date by whole days using local midnight (DST-safe).
function shiftDate(date, days) {
    const d = new Date((isDate(date) ? date : today()) + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return iso(d)
}
const yesterday = () => shiftDate(today(), -1);
const isCompleted = s => !!s && s.d === true && +s.r > 0;

// A completed set needs at least one repetition. Fractional repetitions are
// rounded up to the nearest whole number so boot, restore, and Finish never
// diverge on how a fractional rep is handled.
const normReps = r => Math.max(1, Math.floor(+r || 0));

// A completed set needs a non-negative weight: 0 is valid for bodyweight,
// but a negative value must be corrected rather than silently clamped on save.
function firstNegativeWeightSet(draft) {
    for (let i = 0; i < draft.ex.length; i++) {
        const e = draft.ex[i];
        if (!e.on) continue;
        for (let j = 0; j < e.sets.length; j++) {
            if (isCompleted(e.sets[j]) && +e.sets[j].w < 0) return { i, j, exercise: e };
        }
    }
    return null;
}


const ex = (n, m, a, b, c, d) => ({ id: uid(), n, m, smin: a, smax: b, rmin: c, rmax: d });
// Planned ranges are guidance, but they must not allocate or render without a
// bound: a corrupt import or routine edit could otherwise freeze the page.
const MAX_PLANNED_SETS = 50;
const MAX_PLANNED_REPS = 1000;
const def = () => ({
    plan: {
        0: { name: 'Chest + Shoulder + Triceps', ex: [ex('Bench Press', 'Chest', 3, 4, 6, 10), ex('Incline DB Press', 'Chest', 3, 3, 8, 12), ex('Shoulder Press', 'Shoulders', 3, 4, 8, 12), ex('Lateral Raise', 'Shoulders', 3, 4, 12, 15), ex('Triceps Pushdown', 'Triceps', 3, 3, 10, 15)] },
        1: { name: 'Back + Biceps', ex: [ex('Lat Pulldown', 'Back', 3, 4, 8, 12), ex('Barbell Row', 'Back', 3, 4, 6, 10), ex('Barbell Curl', 'Biceps', 3, 3, 8, 12)] },
        2: { name: 'Legs', ex: [ex('Squat', 'Quads', 3, 4, 6, 10), ex('Leg Curl', 'Hamstrings', 3, 3, 10, 15), ex('Calf Raise', 'Calves', 4, 4, 12, 20)] },
        3: { name: 'Rest', ex: [] }, 4: { name: '', ex: [] }, 5: { name: '', ex: [] }, 6: { name: 'Rest', ex: [] }
    }, logs: []
});


const normBound = v => {
    if (v === '' || v == null) return '';
    const n = Math.floor(+v);
    return Number.isFinite(n) && n > 0 ? n : '';
};
function cappedBound(v, max, diag) {
    const n = normBound(v);
    if (n !== '' && n > max) {
        if (diag) diag.clamped++;
        return max;
    }
    return n;
}
const setBound = (v, diag) => cappedBound(v, MAX_PLANNED_SETS, diag);
const repBound = (v, diag) => cappedBound(v, MAX_PLANNED_REPS, diag);
function normalizeRanges(e) {
    if (e.smin !== '' && e.smax !== '' && e.smin > e.smax) e.smax = e.smin;
    if (e.rmin !== '' && e.rmax !== '' && e.rmin > e.rmax) e.rmax = e.rmin;
}
function fixEditedRange(e, key) {
    if (key === 'smin' && e.smin !== '' && e.smax !== '' && e.smin > e.smax) e.smax = e.smin;
    if (key === 'smax' && e.smax !== '' && e.smin !== '' && e.smax < e.smin) e.smin = e.smax;
    if (key === 'rmin' && e.rmin !== '' && e.rmax !== '' && e.rmin > e.rmax) e.rmax = e.rmin;
    if (key === 'rmax' && e.rmax !== '' && e.rmin !== '' && e.rmax < e.rmin) e.rmin = e.rmax;
}
function normRoutineEx(e, diag) {
    if (!e || typeof e !== 'object') return null;
    const name = e.n ?? e.name;
    if (!('n' in e) && !('name' in e)) return null;
    const out = { id: (typeof e.id === 'string' && e.id) ? e.id : uid(), n: typeof name === 'string' ? name : '', m: String(e.m ?? e.muscle ?? ''), smin: setBound(e.smin ?? e.minSets, diag), smax: setBound(e.smax ?? e.maxSets, diag), rmin: repBound(e.rmin ?? e.minReps, diag), rmax: repBound(e.rmax ?? e.maxReps, diag) };
    normalizeRanges(out);
    return out
}
function usablePlan(plan) {
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return false;
    return Object.keys(plan).some(k => /^[0-6]$/.test(k) || FULL.includes(k));
}
function normPlan(plan, diag, fallbackPlan) {
    const source = (plan && typeof plan === 'object' && !Array.isArray(plan)) ? plan : null;
    let fallback = null;
    const defaults = () => (fallback || (fallback = def().plan));
    const useDefault = !!fallbackPlan && !usablePlan(source);
    const out = {};
    for (let i = 0; i < 7; i++) {
        const hasKey = !!source && ((i in source) || (FULL[i] in source));
        const raw = source ? (source[i] ?? source[FULL[i]]) : null;
        let p;
        if (useDefault) {
            p = defaults()[i];
            if (diag) diag.planFallback = true;
        } else if (!hasKey) {
            p = {};
        } else if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            if (fallbackPlan) {
                p = defaults()[i];
                if (diag) diag.planFallback = true;
            } else {
                p = {};
                if (diag) diag.droppedPlanDays++;
            }
        } else {
            p = raw;
        }
        out[i] = { name: typeof p.name === 'string' ? p.name : '', ex: Array.isArray(p.ex) ? p.ex.map(e => normRoutineEx(e, diag)).filter(Boolean) : [] }
    }
    return out
}
function normLogEx(e, diag) {
    if (!e || typeof e !== 'object') { if (diag) diag.droppedExercises++; return null; }
    const name = e.n ?? e.name;
    if (typeof name !== 'string' || !name.trim()) { if (diag) diag.droppedExercises++; return null; }
    const sets = [];
    if (Array.isArray(e.sets)) {
        e.sets.forEach(s => {
            if (!s || typeof s !== 'object') { if (diag) diag.droppedSets++; return; }
            const w = +s.w, r = +s.r;
            if (!Number.isFinite(w) || !Number.isFinite(r) || r <= 0) { if (diag) diag.droppedSets++; return; }
            if (w < 0 && diag) diag.negativeWeights = (diag.negativeWeights || 0) + 1;
            sets.push({ w: Math.max(0, w), r: normReps(r) });
        });
    }
    if (!sets.length) { if (diag) diag.droppedExercises++; return null; }
    return { n: name, m: String(e.m ?? e.muscle ?? ''), xid: (typeof e.xid === 'string' && e.xid) ? e.xid : '', sets };
}
function normLog(l, diag) {
    if (!l || typeof l !== 'object' || !isDate(l.date)) return null;
    if (diag && l.ex != null && !Array.isArray(l.ex)) diag.droppedExercises++;
    return { id: safeId(l.id), date: l.date, day: FULL[wk(l.date)], year: +l.date.slice(0, 4), di: wk(l.date), name: typeof l.name === 'string' ? l.name : '', ex: Array.isArray(l.ex) ? l.ex.map(e => normLogEx(e, diag)).filter(Boolean) : [] }
}
function dedupeLogIds(logs) {
    const used = new Set(logs.map(l => l.id));
    const seen = new Set();
    logs.forEach(l => {
        if (seen.has(l.id)) l.id = freshId(used);
        seen.add(l.id)
    })
}
function dedupePlanIds(plan) {
    const groups = new Map();
    Object.values(plan).forEach(p => p.ex.forEach(e => {
        if (!groups.has(e.id)) groups.set(e.id, []);
        groups.get(e.id).push(e)
    }));
    const used = new Set(groups.keys());
    const remap = new Map();
    groups.forEach((exs, oldId) => {
        if (exs.length < 2) return;
        const entries = [{ id: oldId, n: exs[0].n, m: exs[0].m }];
        exs.slice(1).forEach(e => {
            const id = freshId(used);
            e.id = id;
            entries.push({ id, n: e.n, m: e.m })
        });
        remap.set(oldId, entries)
    });
    return remap
}
function reconcileLogXids(logs, remap) {
    if (!remap.size) return;
    logs.forEach(l => l.ex.forEach(e => {
        const candidates = remap.get(e.xid);
        if (!candidates) return;
        const byName = candidates.filter(c => c.n === e.n);
        let matches = e.m ? byName.filter(c => c.m === e.m) : byName;
        if (matches.length !== 1) matches = byName;
        e.xid = matches.length === 1 ? matches[0].id : ''
    }))
}
function normalizeData(o, opts) {
    const fallbackPlan = !opts || opts.fallbackPlan !== false;
    const diag = { planFallback: false, droppedPlanDays: 0, droppedLogs: 0, droppedExercises: 0, droppedSets: 0, futureLogs: 0, duplicateDates: 0, clamped: 0, negativeWeights: 0 };
    const plan = normPlan(o && o.plan, diag, fallbackPlan);
    if (o && o.logs != null && !Array.isArray(o.logs)) diag.droppedLogs++;
    const rawLogs = (o && Array.isArray(o.logs)) ? o.logs : [];
    const seenDates = new Set();
    const logs = [];
    rawLogs.forEach(raw => {
        if (!raw || typeof raw !== 'object' || !isDate(raw.date)) { diag.droppedLogs++; return; }
        if (raw.date > today()) { diag.futureLogs++; return; }
        if (seenDates.has(raw.date)) { diag.duplicateDates++; return; }
        const l = normLog(raw, diag);
        if (!l || !l.ex.length) { diag.droppedLogs++; return; }
        seenDates.add(raw.date);
        logs.push(l);
    });
    logs.sort(byDate);
    dedupeLogIds(logs);
    const remap = dedupePlanIds(plan);
    reconcileLogXids(logs, remap);
    return { plan, logs, report: diag }
}
function normDraft(d) {
    if (!d || typeof d !== 'object' || !isDate(d.date) || !Array.isArray(d.ex)) return null;
    return {
        date: d.date, di: wk(d.date), editId: (typeof d.editId === 'string' && d.editId) ? d.editId : '', base: (typeof d.base === 'string') ? d.base : null, baseDate: isDate(d.baseDate) ? d.baseDate : ((typeof d.base === 'string') ? d.date : ''),
        ex: d.ex.filter(e => e && typeof e === 'object').map(e => {
            const out = { xid: (typeof e.xid === 'string') ? e.xid : '', n: String(e.n ?? ''), m: String(e.m ?? ''), smin: setBound(e.smin), smax: setBound(e.smax), rmin: repBound(e.rmin), rmax: repBound(e.rmax), on: e.on !== false, sets: Array.isArray(e.sets) ? e.sets.slice(0, MAX_PLANNED_SETS).filter(s => s && typeof s === 'object').map(s => ({ w: s.w ?? '', r: s.r ?? '', d: !!s.d })) : [] };
            normalizeRanges(out);
            return out
        })
    }
}
function backfillXids() {
    // Exercise names are user data; a null-prototype map keeps names such as
    // "toString", "constructor", or "__proto__" from resolving inherited properties.
    const byName = Object.create(null);
    Object.values(S.plan).forEach(p => p.ex.forEach(e => { (byName[e.n] = byName[e.n] || new Set()).add(e.id) }));
    S.logs.forEach(l => l.ex.forEach(e => { if (e.xid) return; const ids = byName[e.n]; if (ids && ids.size === 1) e.xid = [...ids][0] }));
}
// A draft saved before its generated plan was persisted can reference exercise
// IDs that no longer exist. Remap only unambiguous name/muscle matches so the
// same exercise keeps one identity, and repair the baseline so a clean draft
// stays clean. Unmatched/ambiguous IDs are left alone (a removed routine
// exercise must keep its identity).
function remapDraftXids(d) {
    if (!d) return false;
    const planEx = Object.values(S.plan).flatMap(p => p.ex);
    const ids = new Set(planEx.map(e => e.id));
    let changed = false;
    const fix = e => {
        if (!e || typeof e !== 'object' || !e.xid || !e.n || ids.has(e.xid)) return;
        const byName = planEx.filter(p => p.n === e.n);
        let matches = e.m ? byName.filter(p => p.m === e.m) : byName;
        if (matches.length !== 1) matches = byName;
        if (matches.length === 1) { e.xid = matches[0].id; changed = true }
    };
    d.ex.forEach(fix);
    if (typeof d.base === 'string') {
        try {
            const base = JSON.parse(d.base);
            if (Array.isArray(base)) { base.forEach(fix); d.base = JSON.stringify(base) }
        } catch (e) { }
    }
    return changed
}


function validateBackup(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: 'backup must be a JSON object.' };
    if (!o.plan || typeof o.plan !== 'object' || Array.isArray(o.plan)) return { ok: false, error: 'missing or invalid "plan".' };
    const planKeys = Object.keys(o.plan);
    if (!planKeys.length) return { ok: false, error: 'a plan has no valid days.' };
    for (const k of planKeys) {
        if (!/^[0-6]$/.test(k) && !FULL.includes(k)) return { ok: false, error: 'a plan has an invalid day key.' };
    }
    for (const p of Object.values(o.plan)) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, error: 'a plan entry is invalid.' };
        if (p.name != null && typeof p.name !== 'string') return { ok: false, error: 'a plan name is invalid.' };
        if (p.ex != null && !Array.isArray(p.ex)) return { ok: false, error: 'a plan exercise list is invalid.' };
        for (const e of (p.ex || [])) { if (!e || typeof e !== 'object' || typeof (e.n ?? e.name) !== 'string') return { ok: false, error: 'a plan exercise is invalid.' } }
    }
    if (!Array.isArray(o.logs)) return { ok: false, error: 'missing or invalid "logs".' };
    for (const l of o.logs) {
        if (!l || typeof l !== 'object') return { ok: false, error: 'a workout entry is invalid.' };
        if (!isDate(l.date)) return { ok: false, error: 'a workout has an invalid date.' };
        if (l.ex != null && !Array.isArray(l.ex)) return { ok: false, error: 'a workout exercise list is invalid.' };
        for (const e of (l.ex || [])) {
            if (!e || typeof e !== 'object') return { ok: false, error: 'a workout exercise is invalid.' };
            if (e.sets != null && !Array.isArray(e.sets)) return { ok: false, error: 'a set list is invalid.' };
        }
    }
    return { ok: true }
}
// Imports must not silently lose data. Boot repairs legacy/partial data and
// reports what it dropped; restore is strict and rejects the backup instead.
function validateImport(o) {
    const base = validateBackup(o);
    if (!base.ok) return base;
    const dates = new Set();
    for (const l of o.logs) {
        if (l.date > today()) return { ok: false, error: 'a workout date is in the future.' };
        if (dates.has(l.date)) return { ok: false, error: 'two workouts share the date ' + l.date + '.' };
        dates.add(l.date);
        if (!Array.isArray(l.ex) || !l.ex.length) return { ok: false, error: 'a workout has no exercises.' };
        for (const e of l.ex) {
            const name = e.n ?? e.name;
            if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'a workout exercise has no name.' };
            if (!Array.isArray(e.sets) || !e.sets.length) return { ok: false, error: 'a workout exercise has no sets.' };
            for (const s of e.sets) {
                if (!s || typeof s !== 'object') return { ok: false, error: 'a set entry is invalid.' };
                const w = +s.w, r = +s.r;
                if (!Number.isFinite(w) || w < 0) return { ok: false, error: 'a set has an invalid weight.' };
                if (!Number.isFinite(r) || r <= 0) return { ok: false, error: 'a set has invalid repetitions.' };
            }
        }
    }
    return { ok: true }
}


function recoverCopy(rawStr, why, loaded, prefix = 'gym_data_recovery_', label = 'workout data') {
    const key = prefix + Date.now();
    let kept = false;
    try {
        localStorage.setItem(key, rawStr);
        kept = true;
    } catch (e) { }
    if (kept) {
        // Keep the latest copy only, so repeated reloads cannot consume storage.
        Store.keys(prefix).forEach(k => { if (k !== key) Store.remove(k) });
    }
    const copy = kept ? `A recovery copy was kept under "${key}" in this browser.` : 'A recovery copy could not be saved in this browser.';
    try { alert('Your saved ' + label + ' was unreadable (' + why + '). ' + copy + ' ' + loaded) } catch (e) { }
    return kept
}
function bootState() {
    const rawStr = Store.readRaw('gym_data');
    if (rawStr == null) return { S: def(), persist: true, generatedPlan: true };
    let raw; try { raw = JSON.parse(rawStr) } catch (e) { recoverCopy(rawStr, 'not valid JSON', 'Default data has been loaded.'); return { S: def(), persist: false, generatedPlan: true } }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { recoverCopy(rawStr, 'unexpected structure', 'Default data has been loaded.'); return { S: def(), persist: false, generatedPlan: true } }
    const normalized = normalizeData(raw);
    const r = normalized.report;
    const repaired = [];
    if (r.planFallback) repaired.push('the default routine was restored');
    if (r.futureLogs) repaired.push(r.futureLogs + ' future-dated workout(s) were dropped');
    if (r.duplicateDates) repaired.push(r.duplicateDates + ' duplicate-date workout(s) were dropped');
    if (r.droppedLogs) repaired.push(r.droppedLogs + ' workout(s) were dropped');
    if (r.droppedExercises) repaired.push(r.droppedExercises + ' exercise entr(ies) were dropped');
    if (r.droppedSets) repaired.push(r.droppedSets + ' set entr(ies) were dropped');
    if (r.negativeWeights) repaired.push(r.negativeWeights + ' negative weight(s) were reset to 0');
    if (r.clamped) repaired.push(r.clamped + ' oversized target(s) were capped');
    if (repaired.length) recoverCopy(rawStr, 'missing or malformed fields', 'Readable data was normalized: ' + repaired.join('; ') + '.');
    return { S: { plan: normalized.plan, logs: normalized.logs }, persist: true, generatedPlan: r.planFallback }
}

let S, D, tab = 'today', pick = null, planDay = null, lastKnownToday = today(), staleDraftNotice = false;
let addName = '', addMuscle = '';
// A proposed date change while editing. Kept in memory only: nothing moves until
// the user explicitly confirms, and a reload leaves the draft date unchanged.
let pendingMove = null;
const save = () => Store.saveData(S), saveD = () => Store.saveDraft(D);
const boot = bootState();
S = boot.S;
backfillXids();
if (boot.persist && !save()) Store.notifyStorageFailure(); // persist the plan before any draft can reference its IDs
const draftRaw = Store.readRaw('gym_draft');
D = normDraft(Store.loadDraft());
if (draftRaw != null && draftRaw.trim() !== 'null' && !D) {
    let draftWhy = 'unexpected structure';
    try { JSON.parse(draftRaw) } catch (e) { draftWhy = 'not valid JSON' }
    recoverCopy(draftRaw, draftWhy, 'A fresh draft has been created.', 'gym_draft_recovery_', 'workout draft');
}
if (boot.generatedPlan && D && remapDraftXids(D)) {
    if (!saveD()) Store.notifyStorageFailure();
}
repairDraftEditId();
staleDraftNotice = !!(D && D.date < today() && draftHasData(D));
rollCleanDraftToToday();

// Theme persistence (light / dark / system). Applies before first render.
// Validate the stored value so tampered storage cannot reach the theme label,
// and so an unknown value always resolves to system.
const THEMES = ['light', 'dark', 'system'];
const storedTheme = Store.loadTheme();
let theme = THEMES.includes(storedTheme) ? storedTheme : 'system';
function applyTheme(t) {
    theme = THEMES.includes(t) ? t : 'system';
    const de = document.documentElement;
    if (de) {
        if (theme === 'system') de.removeAttribute('data-theme');
        else de.dataset.theme = theme;
    }
    if (!Store.saveTheme(theme)) Store.notifyStorageFailure();
}
applyTheme(theme);


function canNameMatch(name) {
    const ids = new Set();
    Object.values(S.plan).forEach(p => p.ex.forEach(e => { if (e.n === name) ids.add(e.id) }));
    S.logs.forEach(l => l.ex.forEach(e => { if (e.n === name) ids.add(e.xid || '') }));
    return ids.size === 0 || (ids.size === 1 && ids.has(''))
}
function findUniquePlanExercise(name) {
    const matches = [];
    Object.values(S.plan).forEach(p => p.ex.forEach(e => { if (e.n === name) matches.push(e) }));
    const ids = new Set(matches.map(e => e.id));
    return ids.size === 1 ? matches[0] : null
}
function lastSets(e, date, skip) {
    for (let i = S.logs.length - 1; i >= 0; i--) {
        const L = S.logs[i];
        if (L.id === skip || (date && L.date >= date)) continue;
        let m = null;
        if (e.xid) m = L.ex.find(x => x.xid === e.xid);
        else if (canNameMatch(e.n)) m = L.ex.find(x => (x.xid || '') === '' && x.n === e.n);
        if (m) return m.sets
    }
    return null
}
function mk(e, date, skip) {
    const l = lastSets({ n: e.n, xid: e.id || '' }, date, skip) || [];
    const smin = setBound(e.smin), smax = setBound(e.smax), rmin = repBound(e.rmin), rmax = repBound(e.rmax);
    const c = Math.min(MAX_PLANNED_SETS, Math.max(1, smin || 3));
    return { xid: e.id || '', n: e.n, m: e.m, smin, smax, rmin, rmax, on: true, sets: Array.from({ length: c }, (_, i) => ({ w: (l[i] || l[l.length - 1] || {}).w ?? '', r: '', d: false })) }
}
function newDraft(di, date = today()) { pendingMove = null; staleDraftNotice = false; D = { date, di, ex: (S.plan[di]?.ex || []).map(e => mk(e, date)) }; D.base = JSON.stringify(D.ex); D.baseDate = D.date; if (!saveD()) Store.notifyStorageFailure() }
function fromLog(l) {
    pendingMove = null;
    staleDraftNotice = false;
    const di = wk(l.date), pl = S.plan[di]?.ex || [];
    D = {
        date: l.date, di, editId: l.id, ex: l.ex.map(e => {
            // Only a unique routine match may upgrade a legacy name to a stable
            // identity; ambiguous names stay name-based.
            const p = (e.xid && pl.find(x => x.id === e.xid)) || findUniquePlanExercise(e.n) || {};
            return { xid: e.xid || p.id || '', n: e.n, m: e.m || p.m || '', smin: p.smin || '', smax: p.smax || '', rmin: p.rmin || '', rmax: p.rmax || '', on: true, sets: e.sets.map(s => ({ w: s.w, r: s.r, d: true })) }
        })
    };
    D.base = JSON.stringify(D.ex); // baseline for draftHasData: the auto-loaded state is not "unsaved work"
    D.baseDate = D.date;
    if (!saveD()) Store.notifyStorageFailure()
}
function openDate(date) { const l = S.logs.find(x => x.date === date); l ? fromLog(l) : newDraft(wk(date), date) }
function dateTaken(date) {
    const editId = D.editId || null;
    const editing = editId ? S.logs.find(l => l.id === editId) : null;
    // Legacy/imported duplicate dates must remain editable in place.
    if (editing && editing.date === date) return false;
    return S.logs.some(l => l.id !== editId && l.date === date)
}
const dateConflictMsg = date => `Another workout already exists on ${date}. Choose another date, or use Cancel edit to stop editing this workout.`;
// A saved workout keeps the name it was created with, even if it is later
// moved to another weekday. New drafts use the selected weekday's routine name.
function draftName() {
    const existing = D && D.editId ? S.logs.find(l => l.id === D.editId) : null;
    return existing ? (existing.name || '') : ((S.plan[D.di] || {}).name || '')
}
function allEx() { const m = Object.create(null); Object.values(S.plan).forEach(p => p.ex.forEach(e => m[e.n] = e.m)); S.logs.forEach(l => l.ex.forEach(e => m[e.n] = m[e.n] || e.m)); return m }
function rangePart(min, max, unit) {
    const lo = Number.isFinite(+min) && +min > 0 ? +min : null;
    const hi = Number.isFinite(+max) && +max > 0 ? +max : null;
    if (lo == null && hi == null) return '';
    if (lo == null) return `≤${hi} ${unit}`;
    if (hi == null) return `${lo}+ ${unit}`;
    if (lo === hi) return `${lo} ${unit}`;
    return `${lo}-${hi} ${unit}`;
}
// Show only the targets that exist, so partial routines never render
// dangling ranges such as "3- sets × - reps".
function targetLabel(e) {
    const parts = [
        rangePart(e.smin, e.smax, 'sets'),
        rangePart(e.rmin, e.rmax, 'reps')
    ].filter(Boolean);
    return parts.length ? parts.join(' × ') : 'Extra exercise';
}
// "Dirty" = differs from the auto-generated baseline that newDraft/fromLog
// snapshot into D.base/D.baseDate, so auto-prefilled weights and the initial
// date are not unsaved work. Legacy drafts saved before base/baseDate existed
// can't distinguish auto-fill from typing: weight-only is ignored,
// reps/completed/skip/date changes recorded after the upgrade still count.
function draftHasData(d) {
    if (!d) return false;
    if (d.baseDate && d.date !== d.baseDate) return true;
    if (d.base != null) return JSON.stringify(d.ex) !== d.base;
    return d.ex.some(e => e.on === false || e.sets.some(s => s.d || +s.r > 0))
}
function mayDiscard(msg = 'Unsaved changes on this screen will be lost. Continue?') {
    if (!draftHasData(D)) return true;
    return confirm(msg)
}
function repairDraftEditId() {
    if (!D || !D.editId) return;
    const anchor = D.baseDate || D.date;
    const linked = S.logs.find(l => l.id === D.editId);
    if (linked && linked.date === anchor) return;
    const sameDate = S.logs.filter(l => l.date === anchor);
    D.editId = sameDate.length === 1 ? sameDate[0].id : '';
    if (!saveD()) Store.notifyStorageFailure()
}
// A clean draft left on an earlier day must not pin the app to that date after
// a reload. Drafts with real unsaved work are preserved and flagged in Today.
function rollCleanDraftToToday() {
    if (!D || D.date >= today() || draftHasData(D)) return;
    openDate(today());
}

function today_v() {
    if (lastKnownToday !== today()) {
        lastKnownToday = today();
        staleDraftNotice = !!(D && D.date < today() && draftHasData(D));
        rollCleanDraftToToday();
    }
    if (!D) openDate(today());
    const stale = staleDraftNotice && D.date < today();
    const moved = !!(D.editId && D.baseDate && D.date !== D.baseDate);
    let h = `<h2>Workout</h2><div class="card"><div class="row date-row" style="margin:0"><input type="date" id="dt" value="${D.date}" max="${today()}"><b style="flex:none">${FULL[wk(D.date)]} · ${D.date.slice(0, 4)}</b></div>${D.editId ? '<div class="row" style="margin-top:6px"><span class="mu">✏️ Editing a saved workout. Changes update it.</span><button class="btn g" data-a="cedit">Cancel edit</button></div>' : ''}${moved ? `<div class="mu" style="margin-top:6px">This workout moves from ${fmt(D.baseDate)} to ${fmt(D.date)} when you press Update.</div>` : ''}${stale ? `<div class="row" style="margin-top:8px"><span class="mu">Unfinished workout from ${fmt(D.date)}</span><button class="btn g" data-a="gotoday">Start today</button></div>` : ''}</div>`;
    if (pendingMove) h += `<div class="card" style="border-color:var(--ac)"><b>Move this workout to ${fmt(pendingMove)}?</b><div class="mu">The saved workout keeps its name and exercises. Nothing changes until you press Update.</div><div class="actions"><button class="btn g" data-a="move">Move workout</button><button class="btn g" data-a="newhere">Start new here</button><button class="btn g" data-a="pkeep">Keep editing</button></div><div class="mu">Start new here leaves the saved workout on its original date and begins a separate workout on ${pendingMove}.</div></div>`;
    h += `<div class="chips">${DAYS.map((d, i) => `<button class="chip ${i === D.di ? 'on' : ''}" data-a="day" data-i="${i}"${dateForWeekday(i, D.date) > today() ? ' disabled' : ''}>${d}</button>`).join('')}</div>
 <div class="mu" style="margin-bottom:8px">${esc(draftName() || 'No routine set')}</div>`;
    D.ex.forEach((e, i) => {
        const l = lastSets(e, D.date, D.editId);
        h += `<div class="card ${e.on ? '' : 'skip'}"><div class="hd"><div><b>${esc(e.n)}</b> <span class="mu">${esc(e.m)}</span>
  <div class="mu">${targetLabel(e)}${l ? ` · Last: ${l.map(s => s.w + '×' + s.r).join(', ')}` : ''}</div></div>
  <button class="chip" data-a="tog" data-i="${i}">${e.on ? 'Skip' : 'Include'}</button></div>`;
        if (e.on) {
            e.sets.forEach((s, j) => {
                h += `<div class="row"><span class="n">${j + 1}</span>
   <input type="number" inputmode="decimal" min="0" step="any" placeholder="kg" value="${esc(s.w)}" data-f="w" data-i="${i}" data-j="${j}">
   <input type="number" inputmode="numeric" min="1" step="1" placeholder="${e.rmin ? e.rmin + '-' + e.rmax : 'reps'}" value="${esc(s.r)}" data-f="r" data-i="${i}" data-j="${j}">
   <input type="checkbox" class="ok" ${s.d ? 'checked' : ''} data-f="d" data-i="${i}" data-j="${j}">
   <button class="x" data-a="ds" data-i="${i}" data-j="${j}">✕</button></div>`
            });
            h += `<div class="row"><button class="btn g" data-a="as" data-i="${i}">+ Set</button><button class="btn g" data-a="cp" data-i="${i}">Copy weight to all</button><button class="x" data-a="de" data-i="${i}" title="Remove">🗑</button></div>`
        }
        h += '</div>'
    });
    const known = allEx();
    h += `<div class="card"><b>Add exercise</b><div class="row"><input list="ex" id="nx" placeholder="Exercise name" value="${esc(addName)}"><input id="nm" placeholder="Muscle" style="max-width:110px" value="${esc(addMuscle)}"></div>
 <datalist id="ex">${Object.keys(known).map(k => `<option value="${esc(k)}">`).join('')}</datalist>
 <div class="row"><button class="btn g w" data-a="addx">+ Add to today</button></div></div>
 <button class="btn w" data-a="fin">${D.editId ? '✔ Update Workout' : '✔ Finish & Save Workout'}</button>`;
    return h
}

function hist_v() {
    let h = `<h2>History</h2><div class="card"><b>Past workout</b><div class="mu">Open a past date to log a new workout or edit an existing one.</div>
 <div class="row"><input type="date" id="pd" aria-label="Past workout date" value="${yesterday()}" max="${yesterday()}"><button class="btn g" data-a="past">Log / edit past day</button></div></div>`;
    if (!S.logs.length) return h + '<div class="mu" style="margin-top:12px">No workouts saved yet.</div>';
    [...new Set(S.logs.map(l => l.year))].sort((a, b) => b - a).forEach(y => {
        const ls = S.logs.filter(l => l.year === y).reverse();
        const n = ls.length;
        h += `<h3 style="margin:14px 0 8px">${y} <span class="mu">${n} ${n === 1 ? 'workout' : 'workouts'}</span></h3>`;
        ls.forEach(l => {
            const vol = l.ex.reduce((a, e) => a + e.sets.reduce((b, s) => b + s.w * s.r, 0), 0);
            h += `<details class="card"><summary><b>${fmt(l.date)}</b> · ${esc(l.name || 'Workout')} <span class="mu">${l.ex.length} ex · ${Math.round(vol)} kg vol</span></summary>
   ${l.ex.map(e => `<div style="margin-top:8px"><b>${esc(e.n)}</b> <span class="mu">${esc(e.m)}</span><div class="mu">${e.sets.map(s => s.w + 'kg×' + s.r).join(' · ')}</div></div>`).join('')}
   <div class="row"><button class="btn" data-a="edit" data-id="${esc(l.id)}">Edit</button><button class="btn g" data-a="dl" data-id="${esc(l.id)}">Delete</button></div></details>`
        })
    });
    return h
}

function prog_v() {
    // Group history by stable identity (xid) so renaming a routine exercise
    // never splits its progress; legacy logs without an xid fall back to name.
    const keyOf = e => e.xid ? 'xid:' + e.xid : 'name:' + e.n;
    // Null-prototype maps: IDs and labels are user/import data and may be names
    // such as "toString" or "__proto__".
    const planName = Object.create(null);
    Object.values(S.plan).forEach(p => p.ex.forEach(e => { if (e.id) planName[e.id] = e.n }));
    const groups = [], byKey = new Map();
    S.logs.forEach(l => l.ex.forEach(e => {
        if (!e.sets.length) return;
        const key = keyOf(e), g = byKey.get(key);
        if (g) { g.name = e.n; g.m = e.m || g.m; g.label = e.n } // S.logs is oldest-first: newest name wins
        else { const ng = { key, xid: e.xid || '', name: e.n, m: e.m, label: e.n }; byKey.set(key, ng); groups.push(ng) }
    }));
    groups.forEach(g => {
        if (!g.xid) return;
        const current = planName[g.xid]; // prefer the current routine name when it is not blank
        if (typeof current === 'string' && current.trim()) g.label = current
    });
    const labelCount = Object.create(null); groups.forEach(g => (labelCount[g.label] = (labelCount[g.label] || 0) + 1));
    const usedLabels = new Set();
    groups.forEach(g => {
        let label = g.label;
        if (labelCount[label] > 1) { // different identities share a name: keep the dropdown usable
            const base = g.m ? `${label} · ${g.m}` : label;
            label = base;
            let i = 2; while (usedLabels.has(label)) label = `${base} (${i++})`
        }
        usedLabels.add(label); g.label = label
    });
    let h = '<h2>Progression</h2>';
    if (!groups.length) return h + '<div class="mu">Save a workout to see progress.</div>';
    const g = groups.find(x => x.key === pick) || groups[0];
    pick = g.key;
    h += `<select id="pk" style="width:100%;margin-bottom:10px">${groups.map(x => `<option value="${esc(x.key)}" ${x.key === pick ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>`;
    // One point per date: a legacy/imported duplicate must not count as two sessions.
    const pointByDate = new Map();
    S.logs.forEach(l => {
        const e = l.ex.find(x => g.xid ? x.xid === g.xid : (!x.xid && x.n === g.name)); if (!e || !e.sets.length) return;
        const top = e.sets.reduce((a, s) => s.w > a.w || (s.w === a.w && s.r > a.r) ? s : a, e.sets[0]);
        pointByDate.set(l.date, { d: l.date, w: top.w, r: top.r, rm: Math.max(...e.sets.map(s => s.w * (1 + s.r / 30))) });
    });
    const pts = [...pointByDate.values()];
    if (!pts.length) return h + '<div class="mu">No completed sets recorded for this exercise yet.</div>';
    const pr = pts.length ? Math.max(...pts.map(p => p.w)) : 0, rm = pts.length ? Math.max(...pts.map(p => p.rm)) : 0;
    h += `<div class="card st"><div><b>${pr}kg</b><span class="mu">Best weight</span></div><div><b>${rm.toFixed(0)}kg</b><span class="mu">Est. 1RM</span></div><div><b>${pts.length}</b><span class="mu">Sessions</span></div></div>`;
    const W = 320, H = 150, P = 24, mx = Math.max(...pts.map(p => p.w)), mn = Math.min(...pts.map(p => p.w)), rg = (mx - mn) || 1;
    const xy = pts.map((p, i) => [P + (pts.length > 1 ? i * (W - 2 * P) / (pts.length - 1) : (W - 2 * P) / 2), H - P - ((p.w - mn) / rg) * (H - 2 * P)]);
    h += `<div class="card"><div class="mu">Top-set weight per session</div><svg viewBox="0 0 ${W} ${H}"><polyline fill="none" stroke="var(--ac)" stroke-width="2" points="${xy.map(a => a.join(',')).join(' ')}"/>
 ${xy.map((a, i) => `<circle cx="${a[0]}" cy="${a[1]}" r="3.5" fill="var(--ac)"/><text x="${a[0]}" y="${a[1] - 8}" font-size="10" text-anchor="middle" fill="var(--mu)">${pts[i].w}</text>`).join('')}</svg></div>`;
    h += [...pts].reverse().map(p => `<div class="card hd"><span>${p.d}</span><b>${p.w}kg × ${p.r}</b></div>`).join('');
    return h
}

function plan_v() {
    if (planDay == null) planDay = todayIdx();
    const p = S.plan[planDay];
    let h = `<h2>Routine</h2><div class="chips">${DAYS.map((d, i) => `<button class="chip ${i === planDay ? 'on' : ''}" data-a="pd" data-i="${i}">${d}</button>`).join('')}</div>
 <input id="pn" value="${esc(p.name)}" placeholder="e.g. Chest + Shoulder + Triceps" style="width:100%;margin-bottom:10px">`;
    p.ex.forEach((e, i) => {
        h += `<div class="card"><div class="hd"><b>Exercise ${i + 1}</b><button class="x" data-a="pdel" data-i="${i}">✕</button></div>
  <div class="pl"><input data-p="n" data-i="${i}" value="${esc(e.n)}" placeholder="Name"><input data-p="m" data-i="${i}" value="${esc(e.m)}" placeholder="Muscle">
  <input type="number" min="1" step="1" data-p="smin" data-i="${i}" max="${MAX_PLANNED_SETS}" value="${e.smin}" placeholder="Sets min"><input type="number" min="1" step="1" data-p="smax" data-i="${i}" max="${MAX_PLANNED_SETS}" value="${e.smax}" placeholder="Sets max">
  <input type="number" min="1" step="1" data-p="rmin" data-i="${i}" max="${MAX_PLANNED_REPS}" value="${e.rmin}" placeholder="Reps min"><input type="number" min="1" step="1" data-p="rmax" data-i="${i}" max="${MAX_PLANNED_REPS}" value="${e.rmax}" placeholder="Reps max"></div></div>`
    });
    h += `<button class="btn g w" data-a="padd">+ Add exercise to ${DAYS[planDay]}</button>
 <div class="card" style="margin-top:16px"><b>Backup</b><div class="mu">Data is saved in this browser only.</div>
 <div class="row"><button class="btn g" data-a="bk">Copy backup</button><button class="btn g" data-a="rs">Restore</button></div></div>
 <div class="card" style="margin-top:10px"><b>Theme</b><div class="mu">Appearance follows your system by default.</div>
 <div class="row"><button class="btn g" data-a="theme">Theme: ${esc(themeLabel(theme))}</button></div></div>`;
    return h
}

const V = { today: today_v, history: hist_v, progress: prog_v, routine: plan_v };
function render() {
    $('#v').innerHTML = V[tab]();
    $('#nav').innerHTML = [['today', '🏋️ Today'], ['history', '📅 History'], ['progress', '📈 Progress'], ['routine', '⚙️ Routine']].map(([k, t]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-t="${k}">${t}</button>`).join('')
}

document.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, i = +b.dataset.i, j = +b.dataset.j;
    if (a === 'tab') { tab = b.dataset.t }
    else if (a === 'day') {
        const nv = dateForWeekday(i, D.date);
        if (nv > today()) return; // never allow selecting a future date
        if (nv === D.date) pendingMove = null;
        else if (D.editId) {
            // A date change while editing is a proposal: the user confirms whether
            // to move this record or start a separate workout on that date.
            if (dateTaken(nv)) { alert(dateConflictMsg(nv)); render(); return }
            pendingMove = nv
        }
        else { if (!mayDiscard()) { render(); return } openDate(nv) }
    }
    else if (a === 'tog') { D.ex[i].on = !D.ex[i].on; if (!saveD()) Store.notifyStorageFailure() }
    else if (a === 'as') { const s = D.ex[i].sets, l = s[s.length - 1]; s.push({ w: l ? l.w : '', r: '', d: false }); if (!saveD()) Store.notifyStorageFailure() }
    else if (a === 'ds') { D.ex[i].sets.splice(j, 1); if (!saveD()) Store.notifyStorageFailure() }
    else if (a === 'de') { D.ex.splice(i, 1); if (!saveD()) Store.notifyStorageFailure() }
    else if (a === 'cp') { const w = D.ex[i].sets[0]?.w; D.ex[i].sets.forEach(s => s.w = w); if (!saveD()) Store.notifyStorageFailure() }
    else if (a === 'addx') {
        const n = $('#nx').value.trim(); if (!n) return;
        const known = findUniquePlanExercise(n);
        const lower = n.toLowerCase();
        const existing = D.ex.find(e => (known && e.xid === known.id) || String(e.n).trim().toLowerCase() === lower);
        if (existing) {
            // Adding the same exercise twice would duplicate its volume and its
            // history, so point the user at the card that already exists.
            addName = n; addMuscle = $('#nm').value.trim();
            alert(`"${n}" is already in this workout.`);
            render(); return
        }
        const m = $('#nm').value.trim() || known?.m || allEx()[n] || 'Other';
        D.ex.push(mk({
            id: known?.id,
            n,
            m,
            smin: known?.smin ?? '',
            smax: known?.smax ?? '',
            rmin: known?.rmin ?? '',
            rmax: known?.rmax ?? ''
        }, D.date));
        // Clear the add form only after a successful add.
        addName = ''; addMuscle = '';
        const nx = $('#nx'), nm = $('#nm');
        if (nx) nx.value = '';
        if (nm) nm.value = '';
        if (!saveD()) Store.notifyStorageFailure()
    }
    else if (a === 'fin') {
        if (pendingMove) { alert('Choose Move workout, Start new here, or Keep editing before saving.'); return }
        const unnamed = D.ex.filter(e => e.on && !String(e.n).trim() && e.sets.some(isCompleted));
        if (unnamed.length) { alert('Name every exercise with completed sets, or remove it before finishing.'); return }
        const badWeight = firstNegativeWeightSet(D);
        if (badWeight) {
            alert(`Weight cannot be negative for ${badWeight.exercise.n || 'this exercise'} (set ${badWeight.j + 1}). Enter 0 for bodyweight or remove the minus sign.`);
            const input = document.querySelector(`input[data-f="w"][data-i="${badWeight.i}"][data-j="${badWeight.j}"]`);
            if (input && typeof input.focus === 'function') input.focus();
            if (input && typeof input.select === 'function') input.select();
            return;
        }
        const ex = D.ex.filter(e => e.on && String(e.n).trim()).map(e => ({ n: e.n, m: e.m, xid: e.xid || '', sets: e.sets.filter(isCompleted).map(s => ({ w: Math.max(0, +s.w || 0), r: normReps(+s.r) })) })).filter(e => e.sets.length);
        if (!ex.length) { alert('Mark at least one set as completed and enter its repetitions.'); return }
        const date = D.date;
        if (!isDate(date) || date > today()) { alert('Please choose a valid date that is not in the future.'); return }
        if (dateTaken(date)) { alert(dateConflictMsg(date)); return }
        const di = wk(date);
        const existing = D.editId ? S.logs.find(l => l.id === D.editId) : null;
        const rec = { id: D.editId || uid(), date, day: FULL[di], year: +date.slice(0, 4), di, name: existing ? (existing.name || '') : ((S.plan[di] || {}).name || ''), ex };
        const prevLogs = S.logs;
        S.logs = prevLogs.filter(l => l.id !== rec.id);
        S.logs.push(rec);
        S.logs.sort(byDate);
        if (!save()) { S.logs = prevLogs; alert('Could not save to this browser\'s storage (it may be full or blocked). Your workout is kept on this screen — free up space and try again.'); return }
        D = null; pendingMove = null; if (!Store.saveDraft(null)) Store.notifyStorageFailure(); tab = 'history'
    }
    else if (a === 'edit') {
        const l = S.logs.find(x => x.id === b.dataset.id);
        if (l) {
            if (!mayDiscard()) { render(); return }
            fromLog(l); tab = 'today'
        }
    }
    else if (a === 'gotoday') {
        if (D && D.date >= today()) return;
        if (!mayDiscard()) { render(); return }
        openDate(today()); tab = 'today'
    }
    else if (a === 'move') {
        if (!pendingMove || !D || !D.editId) { pendingMove = null; render(); return }
        const nv = pendingMove;
        if (!isDate(nv) || nv > today()) { alert('Please choose a valid date that is not in the future.'); pendingMove = null; render(); return }
        if (dateTaken(nv)) { alert(dateConflictMsg(nv)); render(); return } // keep the proposal: another date can be chosen
        D.date = nv; D.di = wk(nv); pendingMove = null;
        if (!saveD()) Store.notifyStorageFailure()
    }
    else if (a === 'newhere') {
        if (!pendingMove || !D || !D.editId) { pendingMove = null; render(); return }
        const nv = pendingMove;
        if (!isDate(nv) || nv > today()) { alert('Please choose a valid date that is not in the future.'); pendingMove = null; render(); return }
        if (dateTaken(nv)) { alert(dateConflictMsg(nv)); render(); return }
        if (!mayDiscard('Discard your unsaved changes to this workout and start a new one on ' + fmt(nv) + '?')) { render(); return }
        newDraft(wk(nv), nv) // clears pendingMove; the saved record is untouched
    }
    else if (a === 'pkeep') { pendingMove = null }
    else if (a === 'cedit') {
        if (!D || !D.editId) return;
        if (!mayDiscard('Discard your unsaved changes to this workout? The saved record will not change.')) { render(); return }
        D = null; pendingMove = null; staleDraftNotice = false;
        if (!Store.saveDraft(null)) Store.notifyStorageFailure();
        // History is the only destination that cannot immediately re-open the
        // same record through Today's edit-mode auto-load.
        tab = 'history'
    }
    else if (a === 'past') {
        const v = ($('#pd') || {}).value;
        if (!isDate(v) || v >= today()) { alert('Choose a valid date before today.'); render(); return }
        // Re-selecting the current date must not reset a draft the user is editing.
        if (!D || v !== D.date) {
            if (!mayDiscard()) { render(); return }
            openDate(v)
        }
        tab = 'today'
    }
    else if (a === 'dl') {
        if (!confirm('Delete this workout?')) { render(); return }
        // Deleting the workout that is being edited also throws away unsaved
        // changes, so ask again before doing that.
        if (D && D.editId === b.dataset.id && draftHasData(D) && !confirm('You have unsaved changes in this workout. Delete it and discard those changes?')) { render(); return }
        const prev = S.logs;
        S.logs = S.logs.filter(l => l.id !== b.dataset.id);
        if (!save()) { S.logs = prev; alert('Could not update storage; the workout was not deleted.'); return }
        if (D && D.editId === b.dataset.id) { D = null; pendingMove = null; if (!Store.saveDraft(null)) Store.notifyStorageFailure() }
    }
    else if (a === 'pd') { planDay = i }
    else if (a === 'pdel') { S.plan[planDay].ex.splice(i, 1); if (!save()) Store.notifyStorageFailure() }
    else if (a === 'padd') { S.plan[planDay].ex.push(ex('', '', 3, 4, 8, 12)); if (!save()) Store.notifyStorageFailure() }
    else if (a === 'bk') { const t = JSON.stringify(S); try { await navigator.clipboard.writeText(t); alert('Backup copied.') } catch (e) { prompt('Copy this backup:', t) } return }
    else if (a === 'rs') {
        const t = prompt('Paste backup JSON:'); if (!t) return;
        let o; try { o = JSON.parse(t) } catch (e) { alert('Invalid backup: not valid JSON.'); return }
        const v = validateImport(o);
        if (!v.ok) { alert('Invalid backup: ' + v.error); return }
        if (!mayDiscard()) return;
        pendingMove = null;
        const normalized = normalizeData(o, { fallbackPlan: false });
        S = { plan: normalized.plan, logs: normalized.logs };
        backfillXids();
        if (!save()) { D = null; alert('Backup is valid, but it could not be saved to this browser\'s storage. It stays visible until you reload.'); return }
        D = null; if (!Store.saveDraft(null)) Store.notifyStorageFailure(); tab = 'history'; alert('Backup restored.')
        if (normalized.report.droppedPlanDays) alert(normalized.report.droppedPlanDays + ' routine day(s) had invalid plan entries and were cleared.')
        if (normalized.report.clamped) alert(normalized.report.clamped + ' oversized target(s) were reduced to the supported maximum.')
    }
    else if (a === 'theme') {
        const cur = THEMES.indexOf(theme);
        applyTheme(THEMES[(cur + 1) % THEMES.length]);
    }
    render()
});

// A tab left open across midnight should not keep showing yesterday's date.
document.addEventListener('visibilitychange', () => {
    if (document.hidden || lastKnownToday === today()) return;
    lastKnownToday = today();
    staleDraftNotice = !!(D && D.date < today() && draftHasData(D));
    rollCleanDraftToToday();
    if (tab === 'today') render();
});

document.addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.f) { const s = D.ex[+t.dataset.i].sets[+t.dataset.j]; s[t.dataset.f] = t.dataset.f === 'd' ? t.checked : t.value; if (!saveD()) Store.notifyStorageFailure() }
    else if (t.dataset.p) {
        const pi = planDay == null ? todayIdx() : planDay; const e = S.plan[pi].ex[+t.dataset.i], k = t.dataset.p;
        e[k] = ['n', 'm'].includes(k) ? t.value : (k === 'smin' || k === 'smax' ? setBound(t.value) : repBound(t.value));
        if (!save()) Store.notifyStorageFailure()
    }
    else if (t.id === 'pn') { S.plan[planDay].name = t.value; if (!save()) Store.notifyStorageFailure() }
    else if (t.id === 'nx') { addName = t.value }
    else if (t.id === 'nm') { addMuscle = t.value }
});
document.addEventListener('change', ev => {
    if (ev.target.id === 'pk') { pick = ev.target.value; render() }
    if (ev.target.dataset.p) {
        const k = ev.target.dataset.p;
        if (['smin', 'smax', 'rmin', 'rmax'].includes(k)) {
            const pi = planDay == null ? todayIdx() : planDay;
            const e = S.plan[pi].ex[+ev.target.dataset.i];
            e[k] = (k === 'smin' || k === 'smax') ? setBound(ev.target.value) : repBound(ev.target.value);
            fixEditedRange(e, k);
            if (!save()) Store.notifyStorageFailure();
            const pair = { smin: 'smax', smax: 'smin', rmin: 'rmax', rmax: 'rmin' }[k];
            const pInput = $(`[data-p="${pair}"][data-i="${ev.target.dataset.i}"]`);
            ev.target.value = e[k];
            if (pInput) pInput.value = e[pair]
        }
        return
    }
    if (ev.target.id === 'dt') {
        const v = ev.target.value;
        if (!isDate(v)) { render(); return }
        if (v > today()) { alert('Future dates are not allowed.'); render(); return }
        if (v === D.date) { pendingMove = null; render(); return }
        if (D.editId) {
            // Same rule as the weekday chips: propose, never move silently.
            if (dateTaken(v)) { alert(dateConflictMsg(v)); render(); return }
            pendingMove = v;
            render();
            return
        }
        if (!mayDiscard()) { render(); return }
        openDate(v);
        render()
    }
});
render();
