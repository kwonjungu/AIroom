// 학습도약 계절학기 — 일자별 출석·수업 내용 (/api/doyak)
//  저장 한 단위는 '반 + 날짜'. 화면이 본 rev 와 저장된 rev 가 다르면 409 로 돌려보내 서로 덮어쓰지 않는다.
//  학생 이름은 저장소·기본값에 넣지 않는다. 관리자가 화면의 '명단 설정' 칸에 붙여 넣는다.
const FILE = 'doyak.json';
const STATUS_KEYS = ['o', 'absent', 'late', 'early', 'special', 'camp'];
const MAX_SIGN = 60000;
const EMPTY = () => ({ config: null, records: {} });
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isDate = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };
// 줄 바꿈·탭만 남기고 제어 문자를 지운다(한글 파일은 XML 이라 제어 문자가 있으면 열리지 않는다)
const clean = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').slice(0, max);
const cleanName = v => clean(v, 30).replace(/\s+/g, ' ').trim();
const split = s => s.split(',').map(x => x.trim()).filter(Boolean);
const EMPTY_PERIODS = () => [0, 1, 2, 3].map(() => ({ content: '', att: {}, notes: {} }));

// ── 명단 설정 글 ↔ 설정값 ──
function parseSetup(text) {
    const cfg = { title: '학습도약 계절학기 운영 기록부', days: [], times: [], subjects: [], classes: {} };
    let cur = null;
    clean(text, 20000).split('\n').forEach((raw, i) => {
        const line = raw.trim(), err = m => bad(`${i + 1}번째 줄: ${m}`);
        if (!line || line.startsWith('#')) return;
        let m;
        if ((m = line.match(/^\[(.+?)\]\s*(.*)$/))) {
            const id = m[1].replace(/반$/, '').trim(), [grades = '', room = ''] = m[2].split('|').map(s => s.trim());
            if (!/^[A-Za-z0-9가-힣]{1,10}$/.test(id)) throw err('반 이름은 한글, 영문, 숫자 10자까지 쓸 수 있습니다.');
            if (Object.hasOwn(cfg.classes, id)) throw err(`${id}반이 두 번 나옵니다.`);
            cur = cfg.classes[id] = { label: id + '반', grades: grades.slice(0, 40), room: room.slice(0, 40), students: [], teachers: {}, special: [] };
        } else if ((m = line.match(/^(제목|날짜|시간|과목)\s*[:：]\s*(.+)$/))) {
            if (m[1] === '제목') cfg.title = m[2].slice(0, 60);
            if (m[1] === '날짜') { cfg.days = [...new Set(split(m[2]))].sort(); const x = cfg.days.find(d => !isDate(d)); if (x) throw err(`날짜 형식이 다릅니다(${x}). 2027-01-04처럼 써 주세요.`); if (cfg.days.length > 40) throw err('날짜는 40일까지 넣을 수 있습니다.'); }
            if (m[1] === '시간') { cfg.times = split(m[2]).map(t => t.split(/\s*[-~]\s*/)); if (cfg.times.length !== 4 || cfg.times.some(t => t.length !== 2 || t.some(x => !/^([01]\d|2[0-3]):[0-5]\d$/.test(x)))) throw err('시간은 09:00-09:40처럼 네 교시를 모두 써 주세요.'); }
            if (m[1] === '과목') { cfg.subjects = split(m[2]).map(s => s.slice(0, 20)); if (cfg.subjects.length !== 4) throw err('과목은 네 교시를 모두 써 주세요.'); }
        } else if (!cur) throw err('반 이름을 먼저 써 주세요. 예: [A반] 1~3학년 | 3학년 교실');
        else if ((m = line.match(/^교사\s+(.+?)\s*[:：]\s*(.+)$/))) {
            const name = cleanName(m[1]);
            split(m[2]).forEach(d => { if (!cfg.days.includes(d)) throw err(`수업 날짜에 없는 날입니다(${d}).`); cur.teachers[d] = name; });
        } else if ((m = line.match(/^(특강|캠프)\s+(.+?)\s*[:：]\s*(.+?)\s*\|\s*([1-4](?:\s*,\s*[1-4])*)\s*교시?$/))) {
            const name = cleanName(m[2]), periods = split(m[4]).map(Number), kind = m[1] === '캠프' ? 'camp' : 'special';
            if (!cur.students.some(s => s.name === name)) throw err(`${name} 학생이 이 반 명단에 없습니다.`);
            split(m[3]).forEach(d => { if (!cfg.days.includes(d)) throw err(`수업 날짜에 없는 날입니다(${d}).`); cur.special.push({ name, date: d, periods, kind }); });
        } else if ((m = line.match(/^([1-6](?:-[가-힣A-Za-z0-9]{1,6})?)(?:학년)?\s+([^|]+?)(?:\s*\|\s*(.*))?$/))) {
            const name = cleanName(m[2]);
            if (!name || name === '__proto__') throw err('학생 이름을 확인해 주세요.');
            if (cur.students.some(s => s.name === name)) throw err(`${name} 학생이 두 번 나옵니다. 이름이 같으면 뒤에 A, B를 붙여 주세요.`);
            if (cur.students.length >= 30) throw err('한 반은 30명까지 넣을 수 있습니다.');
            cur.students.push({ grade: m[1], name, ...(m[3] ? { memo: m[3].trim().slice(0, 80) } : {}) });
        } else throw err('읽을 수 없는 줄입니다.');
    });
    const ids = Object.keys(cfg.classes);
    if (!cfg.days.length) throw bad('"날짜:" 줄이 필요합니다.');
    if (!cfg.times.length) throw bad('"시간:" 줄이 필요합니다.');
    if (!ids.length || ids.length > 6) throw bad('반은 1개부터 6개까지 넣을 수 있습니다.');
    ids.forEach(id => { if (!cfg.classes[id].students.length) throw bad(`${id}반에 학생이 없습니다.`); });
    if (!cfg.subjects.length) cfg.subjects = ['', '', '', ''];
    return cfg;
}
function formatSetup(cfg) {
    if (!cfg) return '';
    const out = [`제목: ${cfg.title}`, `날짜: ${cfg.days.join(', ')}`, `시간: ${cfg.times.map(t => t.join('-')).join(', ')}`];
    if (cfg.subjects.every(Boolean)) out.push(`과목: ${cfg.subjects.join(', ')}`);
    for (const c of Object.values(cfg.classes)) {
        out.push('', `[${c.label}] ${c.grades} | ${c.room}`, ...c.students.map(s => `${s.grade} ${s.name}${s.memo ? ' | ' + s.memo : ''}`));
        const by = new Map();
        cfg.days.forEach(d => { const t = c.teachers[d]; if (t) by.set(t, [...(by.get(t) || []), d]); });
        by.forEach((ds, t) => out.push(`교사 ${t}: ${ds.join(', ')}`));
        const sp = new Map();
        c.special.forEach(x => { const k = `${x.kind === 'camp' ? '캠프' : '특강'} ${x.name}|${x.periods.join(', ')}`; sp.set(k, [...(sp.get(k) || []), x.date]); });
        sp.forEach((ds, k) => { const [name, ps] = k.split('|'); out.push(`${name}: ${ds.join(', ')} | ${ps}교시`); });
    }
    return out.join('\n');
}

// ── 기록 ──
function cleanPeriods(v) {
    if (!Array.isArray(v) || v.length !== 4) throw bad('네 교시 기록이 필요합니다.');
    return v.map(p => {
        if (!isObj(p)) throw bad('기록 형식이 올바르지 않습니다.');
        const out = { content: clean(p.content, 1000), att: {}, notes: {} };
        for (const [k, s] of Object.entries(isObj(p.att) ? p.att : {}).slice(0, 60)) { const n = cleanName(k); if (n && n !== '__proto__' && STATUS_KEYS.includes(s)) out.att[n] = s; }
        for (const [k, s] of Object.entries(isObj(p.notes) ? p.notes : {}).slice(0, 60)) { const n = cleanName(k), t = clean(s, 200).trim(); if (n && n !== '__proto__' && t) out.notes[n] = t; }
        return out;
    });
}
const publicRecord = r => { const { sign, ...rest } = r; return { ...rest, hasSign: !!sign }; }; // 서명 그림은 화면에 돌려주지 않는다(한글 파일에만 들어간다)
const publicData = d => ({ config: d.config || null, records: Object.fromEntries(Object.entries(d.records || {}).map(([k, r]) => [k, publicRecord(r)])) });

function pageFor(data, cls, date) {
    const cfg = data.config, c = cfg.classes[cls], r = data.records[`${cls}|${date}`];
    return { date, startNo: cfg.days.indexOf(date) * 4 + 1, title: `${cfg.title} (${c.label})`, times: cfg.times, students: c.students,
        teacher: r ? r.teacher : (c.teachers[date] || ''), sign: r && r.sign, periods: r ? r.periods : EMPTY_PERIODS() };
}

module.exports = function mountDoyak(app, { requireAuth, requireAdmin, rateLimit, limitKey, withRedisLock, readData, writeData, decodeSign }) {
    const load = async () => { const d = await readData(FILE); return isObj(d) ? { config: d.config || null, records: isObj(d.records) ? d.records : {} } : EMPTY(); };
    const fail = (res, e, what) => {
        const known = e.status && e.status < 600;
        if (!known) console.error(what, e);
        res.status(known ? e.status : 500).json({ error: known ? e.message : '서버 오류가 발생했습니다.', ...(e.current ? { current: e.current } : {}) });
    };
    const target = (data, cls, date) => {
        if (!data.config) throw bad('명단 설정을 먼저 해 주세요.', 409);
        if (!Object.hasOwn(data.config.classes, cls)) throw bad('없는 반입니다.', 404);
        if (date !== undefined && !data.config.days.includes(date)) throw bad('수업 날짜가 아닙니다.', 404);
    };

    app.get('/api/doyak', requireAuth, async (req, res) => {
        try { res.set('Cache-Control', 'no-store').json(publicData(await load())); } catch (e) { fail(res, e, 'GET /api/doyak'); }
    });
    app.get('/api/doyak/setup', requireAdmin, async (req, res) => {
        try { res.set('Cache-Control', 'no-store').json({ text: formatSetup((await load()).config) }); } catch (e) { fail(res, e, 'GET /api/doyak/setup'); }
    });
    // 명단·날짜 설정. 이미 쓴 기록은 지우지 않는다.
    app.post('/api/doyak/setup', requireAdmin, async (req, res) => {
        try {
            const cfg = parseSetup(req.body && req.body.text);
            const out = await withRedisLock('data:doyak', async () => { const d = await load(); d.config = cfg; await writeData(FILE, d); return publicData(d); });
            res.json(out);
        } catch (e) { fail(res, e, 'POST /api/doyak/setup'); }
    });
    app.patch('/api/doyak/records/:cls/:date', requireAuth, rateLimit('doyak-save', 120, 60000, limitKey), async (req, res) => {
        try {
            const { cls, date } = req.params, b = isObj(req.body) ? req.body : {};
            const periods = cleanPeriods(b.periods), teacher = cleanName(b.teacher);
            let sign; // undefined = 그대로, null = 지움
            if (b.sign === null) sign = null;
            else if (b.sign !== undefined) { if (typeof b.sign !== 'string' || b.sign.length > MAX_SIGN || !decodeSign(b.sign)) throw bad('서명 그림을 읽을 수 없습니다. 다시 서명해 주세요.'); sign = b.sign; }
            const saved = await withRedisLock('data:doyak', async () => {
                const d = await load(); target(d, cls, date);
                const key = `${cls}|${date}`, cur = d.records[key], rev = cur ? cur.rev : 0;
                if (b.rev !== rev) throw Object.assign(bad('다른 곳에서 먼저 저장한 내용이 있습니다.', 409), { current: cur ? publicRecord(cur) : null });
                const next = { teacher, periods, rev: rev + 1, updatedAt: new Date().toISOString() };
                const keep = sign === undefined ? cur && cur.teacher === teacher && cur.sign : sign; // 지도교사가 바뀌면 앞 사람 서명은 남기지 않는다
                if (keep) next.sign = keep;
                d.records[key] = next; await writeData(FILE, d); return next;
            });
            res.json(publicRecord(saved));
        } catch (e) { fail(res, e, 'PATCH /api/doyak/records'); }
    });
    // 한글 파일: ?cls=A&date=2027-01-04 (하루) 또는 ?cls=A (모든 날짜, 하루 1쪽)
    app.get('/api/doyak/hwpx', requireAuth, rateLimit('doyak-hwpx', 60, 60000, limitKey), async (req, res) => {
        try {
            const cls = String(req.query.cls || ''), date = req.query.date === undefined ? undefined : String(req.query.date), d = await load();
            target(d, cls, date);
            const buf = await require('./doyak-hwpx').generateRecords((date ? [date] : d.config.days).map(x => pageFor(d, cls, x)));
            const name = `${d.config.title}_${d.config.classes[cls].label}_${date || '전체'}.hwpx`.replace(/[\\/:*?"<>|]/g, ' ');
            res.set('Cache-Control', 'no-store').set('Content-Type', 'application/hwp+zip').set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`).send(buf);
        } catch (e) { fail(res, e, 'GET /api/doyak/hwpx'); }
    });
};
Object.assign(module.exports, { parseSetup, formatSetup, cleanPeriods, publicData, pageFor });
