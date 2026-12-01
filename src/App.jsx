import { Fragment, useEffect, useMemo, useState } from 'react';
import { isDemo, loadAll } from './data.js';

const nf = new Intl.NumberFormat('th-TH');
const pct = (a, b) => (b ? (a / b) * 100 : 0);
const p1 = (a, b) => `${pct(a, b).toFixed(1)}%`;
const fmtDate = (d, long) => (d ? new Date(d).toLocaleDateString('th-TH', long ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: '2-digit' }) : '-');
const nameKey = (rows) => Object.keys(rows[0] ?? {}).find((k) => /name$/.test(k));
const byId = (rows, k) => new Map(rows.map((r) => [r[k], r]));
const daysLeft = (d) => (d ? Math.ceil((new Date(d) - new Date().setHours(0, 0, 0, 0)) / 864e5) : null);
const PAGE = 10;

const IC = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', file: 'M6 2h9l5 5v15H6zM14 2v6h6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5', building: 'M4 21V9l8-6 8 6v12M9 21v-6h6v6M3 21h18',
  check: 'M5 12l5 5L20 7', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM21 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
};
const Ic = ({ n, s = 20 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={IC[n]} /></svg>;

// อัตราที่ "นับเพิ่ม" จริงของแต่ละแถว (ต่อ ชุดบัญชี + อปท. เรียงตามรอบ)
// ที่ค้าง = ที่ขอไว้รอบก่อน ๆ ที่ยังไม่ถูกเลือก (หรือถูกเพิกถอน/สละสิทธิ์คืนมา) ถ้ารอบหลังขอ อปท. เดิมอีก ส่วนที่ซ้ำกับที่ค้างไม่นับเพิ่ม
// ผลลัพธ์: แต่ละแถวได้ fresh (นับเพิ่ม) และ carried (ซ้ำกับที่ค้างจากรอบก่อน ไม่นับ) ลำดับแถวเหมือนเดิม
function annotateRequests(rows) {
  const groups = new Map();
  rows.forEach((r, i) => {
    const k = `${r.batch_name ?? ''}|${r.local_gov_id ?? r.local_gov_name}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  const out = rows.map((r) => ({ ...r, fresh: +r.requested_count || 0, carried: 0 }));
  for (const idx of groups.values()) {
    idx.sort((a, b) => (+rows[a].round_no || 0) - (+rows[b].round_no || 0) || (+rows[a].exam_round_id || 0) - (+rows[b].exam_round_id || 0));
    let pool = 0;
    for (const i of idx) {
      const req = +rows[i].requested_count || 0, picked = +rows[i].picked_count || 0;
      const fresh = Math.max(req - pool, 0);
      out[i].fresh = fresh; out[i].carried = req - fresh;
      pool = Math.max(Math.max(pool, req) - picked, 0);
    }
  }
  return out;
}

function Stat({ tone, icon, label, n, unit, pc, sub, onClick }) {
  const click = onClick && n != null ? { role: 'button', tabIndex: 0, onClick, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } } : {};
  return (
    <div className={`stat t-${tone}${click.onClick ? ' click' : ''}`} {...click}>
      <div className="sh"><span className="ico"><Ic n={icon} s={22} /></span><b>{label}</b>{pc != null && <em>{pc.toFixed(1)}%</em>}</div>
      <div className="sn">{n == null ? '-' : nf.format(n)} <small>{unit}</small></div>
      <div className="ss">{sub}</div>
      {pc != null && <div className="pb"><i style={{ width: `${Math.min(pc, 100)}%` }} /></div>}
      {click.onClick && <div className="hint">คลิกดูรายละเอียด</div>}
    </div>
  );
}

// รายละเอียดหลังการ์ด: รวมต่อ อปท. จากรายการรอบ (นับเพิ่มจริง) + จำนวนที่ถูกเลือก
const roundLabel = (r) => `รอบที่ ${r.round_no ?? '-'}`;
function buildDetail(cur, kind) {
  const m = new Map();
  const slot = (id, name) => {
    const k = id ?? name;
    if (!m.has(k)) m.set(k, { key: k, id, name, req: 0, carried: 0, used: 0, rounds: [] });
    return m.get(k);
  };
  for (const r of cur.reqRows) { const a = slot(r.local_gov_id, r.local_gov_name); a.req += r.fresh; a.carried += r.carried; a.rounds.push(r); }
  const lgById = new Map(cur.lgs.map((l) => [l.id, l])), lgByName = new Map(cur.lgs.map((l) => [l.lg, l]));
  for (const a of m.values()) { const l = lgById.get(a.id) ?? lgByName.get(a.name); a.used = l?.used ?? 0; }
  // อปท. ที่มีการเลือกแล้วแต่ไม่มีรายการรอบ (เช่น รอบยังไม่เผยแพร่) ก็ให้แสดงในหน้า "เลือกแล้ว"
  const have = new Set([...m.values()].map((a) => lgById.get(a.id)?.id ?? lgByName.get(a.name)?.id));
  for (const l of cur.lgs) if (l.used > 0 && !have.has(l.id)) { const a = slot(l.id, l.lg); a.used = l.used; }
  const all = [...m.values()].map((a) => ({ ...a, left: Math.max(a.req - a.used, 0) }));
  if (kind === 'requested') return all.filter((a) => a.req > 0).sort((x, y) => y.req - x.req || x.name.localeCompare(y.name, 'th'));
  if (kind === 'picked') return all.filter((a) => a.used > 0).sort((x, y) => y.used - x.used || x.name.localeCompare(y.name, 'th'));
  return all.filter((a) => a.left > 0).sort((x, y) => y.left - x.left || x.name.localeCompare(y.name, 'th'));
}

const DETAIL = {
  requested: { title: 'อัตราที่ อปท. ขอใช้ (ทุกรอบ)', note: 'นับเฉพาะอัตราที่เพิ่มขึ้นจริง ถ้า อปท. เดิมขอซ้ำและตรงกับที่ค้างจากรอบก่อนจะไม่นับเพิ่ม', col: 'ขอใช้', val: (a) => a.req },
  picked: { title: 'ถูกเลือกใช้ไปแล้ว', note: 'เฉพาะลำดับที่ยังมีผล (ไม่รวมที่ถูกเพิกถอน/สละสิทธิ์)', col: 'เลือกแล้ว', val: (a) => a.used },
  left: { title: 'อัตราคงเหลือ', note: 'อัตราที่ขอใช้ − ถูกเลือกใช้ไปแล้ว เฉพาะ อปท. ที่ยังเหลือ', col: 'คงเหลือ', val: (a) => a.left },
};

function StatModal({ kind, cur, onClose }) {
  const d = DETAIL[kind];
  const [q, setQ] = useState('');
  const rows = useMemo(() => buildDetail(cur, kind), [cur, kind]);
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); return t ? rows.filter((a) => String(a.name ?? '').toLowerCase().includes(t)) : rows; }, [rows, q]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  const total = rows.reduce((s, a) => s + d.val(a), 0);
  const detail = (a) => {
    if (kind === 'requested') return a.rounds.filter((r) => r.requested_count > 0).map((r) => `${roundLabel(r)}: ${nf.format(r.requested_count)}${r.carried > 0 ? ` (ค้าง ${nf.format(r.carried)} ไม่นับ)` : ''}`).join(' · ');
    if (kind === 'picked') return a.rounds.filter((r) => r.picked_count > 0).map((r) => `${roundLabel(r)}: ${nf.format(r.picked_count)}`).join(' · ');
    return `ขอใช้ ${nf.format(a.req)} − เลือกแล้ว ${nf.format(a.used)}`;
  };
  return (
    <div className="mback" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={d.title} onClick={(e) => e.stopPropagation()}>
        <div className="mh"><h2>{d.title}</h2><button className="mx" onClick={onClose} aria-label="ปิด">×</button></div>
        <p className="mnote">{d.note}</p>
        <div className="msum"><b>{nf.format(total)}</b> อัตรา · {nf.format(rows.length)} อปท.</div>
        <input className="mq" placeholder="ค้นหาชื่อ อปท." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="scroll mbody">
          <table>
            <thead><tr><th>อปท.</th><th className="num">{d.col}</th><th>รายละเอียด</th></tr></thead>
            <tbody>
              {shown.map((a) => <tr key={a.key}><td>{a.name}</td><td className="num"><b>{nf.format(d.val(a))}</b></td><td className="md">{detail(a)}</td></tr>)}
              {!shown.length && <tr><td colSpan={3} className="empty">{rows.length ? 'ไม่พบ อปท. ที่ค้นหา' : 'ยังไม่มีข้อมูล'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CallGauge({ cs }) {
  const total = cs ? +cs.persons_total || 0 : null;
  const used = cs ? Math.min(+cs.called_total || 0, total) : null; // ใช้ตำแหน่งแล้ว
  const exited = cs ? Math.min(+cs.exited_total || 0, total - used) : null; // เพิกถอน + สละสิทธิ์
  const revoked = cs ? +cs.revoked_total || 0 : 0, waived = cs ? +cs.waived_total || 0 : 0;
  const called = cs ? used + exited : null; // เรียกไปแล้ว = ใช้ตำแหน่ง + เพิกถอน/สละสิทธิ์
  const left = cs ? total - called : null;
  const pa = total ? (used / total) * 100 : 0, pb = total ? (exited / total) * 100 : 0, p = pa + pb;
  const pc = total ? Math.round(p) : 0;
  const th = Math.PI * (1 - p / 100);
  const kx = 100 + 80 * Math.cos(th), ky = 100 - 80 * Math.sin(th);
  const fmt = (v) => (v == null ? '-' : nf.format(v));
  const G = '#5c8a5a', R = '#d98aa3', T = '#d6c7a8', ARC = 'M20 100A80 80 0 0 1 180 100';
  return (
    <div className="card callc">
      <div className="ctitle">
        <span className="ico"><Ic n="users" s={24} /></span>
        <div><h2>สรุปผลการเรียกใช้บัญชี</h2><p>ตำแหน่งนักวิชาการคอมพิวเตอร์</p></div>
      </div>
      <div className="cg">
        <svg viewBox="0 0 200 122" className="gauge" role="img" aria-label={`เรียกไปแล้ว ${fmt(called)} จาก ${fmt(total)} คน`}>
          <path d={ARC} pathLength="100" fill="none" stroke="#e3e7e2" strokeWidth="16" strokeLinecap="round" />
          {pb > 0 && <path d={ARC} pathLength="100" fill="none" stroke={R} strokeWidth="16" strokeDasharray={`0 ${pa} ${pb} 200`} />}
          {pa > 0 && <path d={ARC} pathLength="100" fill="none" stroke={G} strokeWidth="16" strokeLinecap="round" strokeDasharray={`${pa} 200`} />}
          {p > 0 && <circle cx={kx} cy={ky} r="7" fill="#fff" stroke={pb > 0 ? R : G} strokeWidth="3" />}
          <text x="100" y="86" textAnchor="middle" className="gn">{fmt(called)}</text>
          <text x="100" y="101" textAnchor="middle" className="gu">คน</text>
          <text x="100" y="114" textAnchor="middle" className="gs">จากทั้งหมด {fmt(total)} คน</text>
          <text x="20" y="121" textAnchor="middle" className="gs">0</text>
          <text x="180" y="121" textAnchor="middle" className="gs">{fmt(total)}</text>
        </svg>
        <div className="cside">
          <div className="cs"><span><i className="dot" style={{ background: G }} />เรียกไปแล้ว</span><b style={{ color: '#3f6a3d' }}>{fmt(called)} <small>คน</small></b><em>({pc}%)</em>
            <em>ใช้ตำแหน่ง {fmt(used)} · เพิกถอน/สละสิทธิ์ {fmt(exited)}</em></div>
          <div className="cs"><span><i className="dot" style={{ background: T }} />คงเหลือ</span><b style={{ color: '#b08d4a' }}>{fmt(left)} <small>คน</small></b><em>({total ? 100 - pc : 0}%)</em></div>
        </div>
      </div>
      <div className="leg2">
        <span><i className="dot" style={{ background: G }} />ใช้ตำแหน่ง <b>{fmt(used)}</b> คน</span>
        <span><i className="dot" style={{ background: R }} />เพิกถอน <b>{fmt(revoked)}</b> · สละสิทธิ์ <b>{fmt(waived)}</b> คน</span>
        <span><i className="dot" style={{ background: T }} />คงเหลือ <b>{fmt(left)}</b> คน ({total ? 100 - pc : 0}%)</span>
      </div>
    </div>
  );
}

function RoundRequests({ rows }) {
  const [rid, setRid] = useState('');
  const rounds = useMemo(() => [...new Map(rows.map((r) => [r.exam_round_id, r])).values()], [rows]);
  const list = rid ? rows.filter((r) => String(r.exam_round_id) === rid) : rows;
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of list) { const g = m.get(r.exam_round_id) ?? { head: r, items: [] }; g.items.push(r); m.set(r.exam_round_id, g); }
    return [...m.values()];
  }, [list]);
  const sum = (k) => list.reduce((s, r) => s + (+r[k] || 0), 0);
  const label = (r) => `รอบที่ ${r.round_no ?? '-'}${r.call_date ? ` · ${fmtDate(r.call_date)}` : ''}`;
  return (
    <div className="card">
      <div className="ch">
        <h2>อปท. ที่ขอใช้บัญชีในแต่ละรอบ</h2>
        <select className="rsel" value={rid} onChange={(e) => setRid(e.target.value)}>
          <option value="">ทุกรอบ</option>{rounds.map((r) => <option key={r.exam_round_id} value={r.exam_round_id}>{label(r)}</option>)}
        </select>
      </div>
      <div className="scroll tall rq">
        <table>
          <thead><tr><th>อปท.</th><th className="num">ขอใช้ (อัตรา)</th><th className="num">นับเพิ่ม</th><th className="num">เลือกแล้ว</th></tr></thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.head.exam_round_id}>
                <tr className="gh"><td colSpan={4}><b>{label(g.head)}</b>{g.head.batch_name && <span> · {g.head.batch_name}</span>}</td></tr>
                {g.items.map((r) => <tr key={`${r.exam_round_id}-${r.local_gov_name}`}><td>{r.local_gov_name}</td><td className="num">{nf.format(r.requested_count)}</td><td className="num">{r.carried > 0 ? <span title="ซ้ำกับอัตราที่ค้างจากรอบก่อน ไม่นับเพิ่ม">{nf.format(r.fresh)} <small>(ค้างจากรอบก่อน {nf.format(r.carried)})</small></span> : nf.format(r.fresh)}</td><td className="num">{nf.format(r.picked_count)}</td></tr>)}
              </Fragment>
            ))}
            {!list.length && <tr><td colSpan={4} className="empty">ยังไม่มีข้อมูล</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="rtot">{nf.format(list.length)} รายการ · ขอใช้ (นับเพิ่มจริง) <b>{nf.format(sum('fresh'))}</b> อัตรา{sum('carried') > 0 && <> · ค้างจากรอบก่อน ไม่นับ {nf.format(sum('carried'))}</>} · เลือกแล้ว <b>{nf.format(sum('picked_count'))}</b></div>
    </div>
  );
}

function Pager({ page, pages, setPage, total }) {
  return (
    <div className="pager">
      <span>{nf.format(total)} รายการ</span>
      <button disabled={page <= 0} onClick={() => setPage(page - 1)}>ก่อนหน้า</button>
      <span>{page + 1} / {Math.max(pages, 1)}</span>
      <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>ถัดไป</button>
    </div>
  );
}

function LgList({ rows, title }) {
  const [page, setPage] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => setPage(0), [rows]);
  const view = all ? rows : rows.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <div className="card">
      <div className="ch"><h2>{title}</h2><button className="link" onClick={() => setAll(!all)}>{all ? 'แบ่งหน้า' : 'ดูทั้งหมด →'}</button></div>
      <div className={`scroll ${all ? 'tall' : ''}`}>
        <table>
          <thead><tr><th>ลำดับ</th><th>ชื่อ อปท.</th><th>ประเภท อปท.</th><th>อำเภอ</th><th>จังหวัด</th><th className="num">จำนวนตำแหน่ง</th><th className="num">ใช้แล้ว</th><th className="num">เหลือ</th><th>สถานะ</th></tr></thead>
          <tbody>
            {view.map((a, i) => (
              <tr key={a.id}>
                <td>{(all ? 0 : page * PAGE) + i + 1}</td><td><b>{a.lg}</b></td><td>{a.type}</td><td>{a.district ?? '-'}</td><td>{a.province ?? '-'}</td>
                <td className="num">{nf.format(a.pool)}</td><td className="num">{nf.format(a.used)}</td><td className="num"><b>{nf.format(a.left)}</b></td>
                <td><span className={`tag ${a.left > 0 ? 'ok' : ''}`}>{a.left > 0 ? 'มีตำแหน่งเหลือ' : 'เต็มแล้ว'}</span></td>
              </tr>
            ))}
            {!view.length && <tr><td colSpan={9} className="empty">ไม่พบข้อมูล</td></tr>}
          </tbody>
        </table>
      </div>
      {!all && <Pager page={page} pages={Math.ceil(rows.length / PAGE)} setPage={setPage} total={rows.length} />}
    </div>
  );
}

function SearchPanel({ types, draft, setDraft, clear }) {
  return (
    <form className="card srch" onSubmit={(e) => e.preventDefault()}>
      <h2><Ic n="search" s={20} /> ค้นหา / ดูรายละเอียด</h2>
      <label>ประเภท อปท.
        <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
          <option value="">เลือกทั้งหมด</option>{types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label>ชื่อ อปท. / อำเภอ / จังหวัด
        <input placeholder="ค้นหา อปท. / จังหวัด" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
      </label>
      <div className="btns"><button type="button" onClick={clear}>ล้างข้อมูล</button></div>
    </form>
  );
}

function BatchTable({ rows }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const [page, setPage] = useState(0);
  const statuses = useMemo(() => [...new Set(rows.map((r) => r.batch_status).filter(Boolean))], [rows]);
  const list = useMemo(() => rows.filter((r) => (!st || r.batch_status === st) && (!q || [r.batch_code, r.batch_name, r.announcement_no, r.position].some((v) => String(v ?? '').toLowerCase().includes(q.toLowerCase())))), [rows, q, st]);
  useEffect(() => setPage(0), [q, st]);
  const view = list.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <div className="card">
      <div className="ch"><h2>ชุดบัญชีสอบ</h2></div>
      <div className="tools">
        <input placeholder="ค้นหารหัส / ชื่อ / ตำแหน่ง / เลขที่ประกาศ" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={st} onChange={(e) => setSt(e.target.value)}><option value="">ทุกสถานะ</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>รหัส</th><th>ชื่อชุดบัญชี</th><th>ตำแหน่ง</th><th>เลขที่ประกาศ</th><th>วันประกาศบัญชี</th><th>บัญชีมีอายุถึง</th><th className="num">เหลือ (วัน)</th><th>สถานะ</th></tr></thead>
          <tbody>
            {view.map((r) => {
              const left = daysLeft(r.list_valid_until);
              return (
                <tr key={r.exam_batch_id}>
                  <td>{r.batch_code}</td><td>{r.batch_name}</td><td>{r.position ?? '-'}</td><td>{r.announcement_no ?? '-'}</td>
                  <td>{fmtDate(r.list_announcement_date)}</td><td>{fmtDate(r.list_valid_until)}</td>
                  <td className="num">{left == null ? '-' : left < 0 ? 'หมดอายุ' : nf.format(left)}</td>
                  <td><span className={`tag ${left == null ? '' : left < 0 ? 'bad' : left <= 60 ? 'warn' : 'ok'}`}>{r.batch_status ?? '-'}</span></td>
                </tr>
              );
            })}
            {!view.length && <tr><td colSpan={8} className="empty">ไม่พบข้อมูล</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={Math.ceil(list.length / PAGE)} setPage={setPage} total={list.length} />
    </div>
  );
}

const MENU = [['home', 'home', 'หน้าหลัก'], ['search', 'search', 'ค้นหา อปท.'], ['exam', 'file', 'บัญชีสอบ']];

export default function App() {
  const [raw, setRaw] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('home');
  const [draft, setDraft] = useState({ type: '', q: '' });
  const [pop, setPop] = useState(null); // requested | picked | left
  useEffect(() => { loadAll().then(setRaw).catch((e) => setErr(e.message)); }, []);

  const base = useMemo(() => {
    if (!raw) return null;
    const posName = nameKey(raw.positions), provName = nameKey(raw.provinces);
    const positions = byId(raw.positions, 'position_id'), provinces = byId(raw.provinces, 'province_id');
    const types = byId(raw.local_gov_types, 'local_gov_type_id'), lgs = byId(raw.local_governments, 'local_gov_id');
    const posOf = (id) => (posName && positions.get(id)?.[posName]) ?? (id == null ? null : `ตำแหน่ง #${id}`);
    const vac = raw.lg_positions.map((r) => {
      const lg = lgs.get(r.local_gov_id);
      return {
        ...r, lgId: r.local_gov_id, lg: lg?.local_gov_name ?? `#${r.local_gov_id}`, type: types.get(lg?.local_gov_type_id)?.type_name ?? 'ไม่ระบุ',
        district: lg?.district ?? null, province: provName ? provinces.get(lg?.province_id)?.[provName] ?? null : null, position: posOf(r.position_id) ?? 'ไม่ระบุ',
      };
    });
    const batches = raw.exam_batches.map((b) => ({ ...b, position: posOf(b.position_id) })).sort((a, b) => String(b.list_valid_until ?? '').localeCompare(String(a.list_valid_until ?? '')));
    const dates = raw.lg_positions.map((r) => r.published_at).filter(Boolean).sort();
    return { vac, batches, totalLG: raw.local_governments.length, date: dates.at(-1) ?? new Date() };
  }, [raw]);

  const cur = useMemo(() => {
    if (!base) return null;
    const g = new Map();
    for (const r of base.vac) {
      const a = g.get(r.lgId) ?? { id: r.lgId, lg: r.lg, type: r.type, district: r.district, province: r.province, pool: 0, used: 0, left: 0 };
      a.pool += +r.vacant_count || 0; // อัตราว่างที่ อปท. กรอกไว้
      g.set(r.lgId, a);
    }
    // ใช้แล้ว = จำนวนที่ อปท. นี้ถูกเลือกจริง (round_picks รวมทุกรอบ) ไม่ใช้ occupied_count; เหลือ = อัตราว่าง − ใช้แล้ว
    const pickedBy = raw.callSummary?.picked_by_lg ?? {};
    for (const a of g.values()) { a.used = +pickedBy[a.id] || 0; a.left = Math.max(a.pool - a.used, 0); }
    const lgs = [...g.values()].sort((a, b) => b.pool - a.pool);
    const sum = (k) => lgs.reduce((s, a) => s + a[k], 0);
    const group = (fn) => {
      const m = new Map();
      for (const a of lgs) { const k = fn(a); const t = m.get(k) ?? { n: 0, pool: 0, used: 0, left: 0 }; t.n++; t.pool += a.pool; t.used += a.used; t.left += a.left; m.set(k, t); }
      return [...m].sort((x, y) => y[1].n - x[1].n);
    };
    const sm = raw.summary;
    const reqRows = annotateRequests(raw.callSummary?.rows ?? []);
    // ยอดขอใช้ = อัตราที่นับเพิ่มจริงจากทุกรอบ (ไม่นับซ้ำกับที่ค้างจากรอบก่อน) ถ้าไม่มีรายการรอบให้ใช้ยอดจากฐานข้อมูลแทน
    const requested = reqRows.length ? reqRows.reduce((s, r) => s + r.fresh, 0) : sm ? +sm.requested_total || 0 : null;
    const picked = sm ? +sm.picked_total || 0 : null;
    return { lgs, reqRows, requested, picked, reqLeft: sm ? Math.max(requested - picked, 0) : null, pool: sum('pool'), used: sum('used'), left: sum('left'), byType: group((a) => a.type) };
  }, [base, raw]);

  const list = useMemo(() => {
    if (!cur) return [];
    const q = draft.q.trim().toLowerCase();
    return cur.lgs.filter((a) => (!draft.type || a.type === draft.type) && (!q || [a.lg, a.district, a.province].some((v) => String(v ?? '').toLowerCase().includes(q))));
  }, [cur, draft]);

  const clear = () => setDraft({ type: '', q: '' });
  const search = <SearchPanel types={cur?.byType.map(([k]) => k) ?? []} draft={draft} setDraft={setDraft} clear={clear} />;
  const listTitle = 'รายชื่อ อปท. ที่มีตำแหน่ง';

  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><Ic n="building" s={30} /></div>
        <nav>{MENU.map(([k, i, t]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}><Ic n={i} s={18} />{t}</button>)}</nav>
      </aside>
      <div className="mainc">
        <header className="top">
          <div><h1>Central Region - Zone 3 [Computer Technical Officer]</h1>{view === 'exam' && <p>บัญชีสอบและรอบเรียกใช้</p>}</div>
          <div className="meta">
            {base && <span>ข้อมูลล่าสุด ณ วันที่ {fmtDate(base.date, true)}</span>}
          </div>
        </header>
        <p className="disc">ข้อมูลรวบรวมจากการค้นหาด้วยตนเองและการแลกเปลี่ยนข้อมูลกับเพื่อน ๆ ไม่ใช่ข้อมูลทางการ อาจมีความคลาดเคลื่อน และไม่สามารถรับรองความถูกต้องได้ 100%</p>
        <div className="wrap">
          {isDemo && <div className="banner">โหมดตัวอย่าง: กำลังแสดงข้อมูลสมมติ ตั้งค่า <code>.env</code> (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) เพื่อดูข้อมูลจริง</div>}
          {err && <div className="err">โหลดข้อมูลไม่สำเร็จ: {err}</div>}
          {!cur && !err && <div className="loading">กำลังโหลดข้อมูล…</div>}
          {cur && view === 'exam' && <BatchTable rows={base.batches} />}
          {cur && view === 'search' && <><div className="row-s">{search}</div><LgList rows={list} title={listTitle} /></>}
          {cur && view === 'home' && (
            <>
              <div className="stats">
                <Stat tone="blue" icon="chart" label="อัตรากำลังรวมของนักคอมฯ ที่หามาได้" n={cur.pool} unit="อัตรา" sub={`อัตราว่างรวมของ ${nf.format(cur.lgs.length)} อปท. ที่กรอก`} />
                <Stat tone="green" icon="file" label="อัตราที่ อปท. ขอใช้ (ทุกรอบ)" n={cur.requested} unit="อัตรา" onClick={() => setPop('requested')} pc={cur.requested == null ? null : pct(cur.requested, cur.pool)} sub={`นับเฉพาะอัตราใหม่ ไม่รวมที่ค้างจากรอบก่อน · ${p1(cur.requested ?? 0, cur.pool)} ของอัตรากำลังรวม`} />
                <Stat tone="red" icon="check" label="ถูกเลือกใช้ไปแล้ว" n={cur.picked} unit="อัตรา" onClick={() => setPop('picked')} pc={cur.picked == null ? null : pct(cur.picked, cur.requested)} sub={`คิดเป็น ${p1(cur.picked ?? 0, cur.requested)} ของอัตราที่ขอใช้`} />
                <Stat tone="violet" icon="clock" label="อัตราคงเหลือ" n={cur.reqLeft} unit="อัตรา" onClick={() => setPop('left')} pc={cur.reqLeft == null ? null : pct(cur.reqLeft, cur.requested)} sub="อัตราที่ขอใช้ − ถูกเลือกใช้ไปแล้ว" />
              </div>
              <div className="rowc">
                <CallGauge cs={raw.callSummary} />
                <RoundRequests rows={cur.reqRows} />
              </div>
              <div className="row-s">{search}</div>
              <LgList rows={list} title={listTitle} />
            </>
          )}
        </div>
      </div>
      {pop && cur && <StatModal kind={pop} cur={cur} onClose={() => setPop(null)} />}
    </div>
  );
}
