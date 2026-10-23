// ข้อมูลตัวอย่างสำหรับดูหน้าตาโดยไม่ต้องต่อฐานข้อมูล (เปิดด้วย ?demo หรือเมื่อยังไม่ตั้ง .env)
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

const provinces = ['กรุงเทพมหานคร', 'เชียงใหม่', 'ขอนแก่น', 'นครราชสีมา', 'สงขลา', 'ชลบุรี', 'นครสวรรค์', 'อุบลราชธานี']
  .map((province_name, i) => ({ province_id: i + 1, province_name }));
const local_gov_types = [
  { local_gov_type_id: 1, type_name: 'องค์การบริหารส่วนจังหวัด' },
  { local_gov_type_id: 2, type_name: 'เทศบาล' },
  { local_gov_type_id: 3, type_name: 'องค์การบริหารส่วนตำบล' },
];
const positions = ['นักวิชาการศึกษา', 'นักบริหารงานทั่วไป', 'นักวิชาการเงินและบัญชี', 'นักทรัพยากรบุคคล', 'วิศวกรโยธา', 'นักพัฒนาชุมชน']
  .map((position_name, i) => ({ position_id: i + 1, position_name }));

const local_governments = Array.from({ length: 48 }, (_, i) => {
  const t = pick(local_gov_types);
  return {
    local_gov_id: i + 1, local_gov_code: String(1000000 + i * 37),
    local_gov_name: `${t.local_gov_type_id === 2 ? 'เทศบาลตำบล' : t.local_gov_type_id === 1 ? 'อบจ.' : 'อบต.'}ตัวอย่าง ${i + 1}`,
    local_gov_type_id: t.local_gov_type_id, province_id: pick(provinces).province_id,
  };
});
const lg_positions = local_governments.flatMap((lg) =>
  [pick(positions), pick(positions)].filter((p, i, a) => a.indexOf(p) === i).map((p) => {
    const authorized_count = 1 + Math.floor(rnd() * 5), occupied_count = Math.floor(rnd() * (authorized_count + 1));
    return { lg_position_id: 0, local_gov_id: lg.local_gov_id, position_id: p.position_id, authorized_count, occupied_count, vacant_count: authorized_count - occupied_count };
  }),
).map((r, i) => ({ ...r, lg_position_id: i + 1 }));

const statuses = ['ใช้งานอยู่', 'ใช้งานอยู่', 'ใช้งานอยู่', 'หมดอายุ', 'รอประกาศ'];
const exam_batches = Array.from({ length: 14 }, (_, i) => {
  const valid = Math.floor(rnd() * 500) - 120;
  return {
    exam_batch_id: i + 1, batch_code: `B${2566 + (i % 3)}-${String(i + 1).padStart(3, '0')}`,
    batch_name: `บัญชีสอบแข่งขัน ${pick(positions).position_name} รุ่น ${i + 1}`,
    position_id: pick(positions).position_id, announcement_no: `${i + 3}/2568`,
    exam_date: day(valid - 400), list_announcement_date: day(valid - 365), list_valid_until: day(valid), batch_status: statuses[i % statuses.length],
  };
});
const exam_rounds = exam_batches.flatMap((b) =>
  Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, k) => ({
    exam_round_id: 0, exam_batch_id: b.exam_batch_id, round_no: k + 1, round_name: `รอบเรียกใช้ที่ ${k + 1}`,
    call_date: day(-300 + Math.floor(rnd() * 330)), report_date: day(-280 + Math.floor(rnd() * 330)), round_status: pick(['เรียกแล้ว', 'รอรายงานตัว', 'เสร็จสิ้น']),
  })),
).map((r, i) => ({ ...r, exam_round_id: i + 1 }));

const summary = { requested_total: 30, picked_total: 12 }; // demo: ปรับ picked_total ให้ตรงกับ callSummary ด้านล่าง // ตัวอย่างยอดขอใช้/ถูกเลือก (ของจริงมาจาก get_public_summary)

const callSummary = {
  persons_total: 100, called_total: 18,
  rows: exam_rounds.slice(0, 4).flatMap((er, i) => local_governments.slice(i * 3, i * 3 + 3).map((lg, k) => ({
    exam_round_id: er.exam_round_id, round_no: er.round_no, round_name: er.round_name, call_date: er.call_date,
    batch_name: exam_batches.find((b) => b.exam_batch_id === er.exam_batch_id)?.batch_name, local_gov_id: lg.local_gov_id, local_gov_name: lg.local_gov_name,
    requested_count: 1 + ((i + k) % 3), picked_count: k % 2,
  }))),
};
callSummary.picked_by_lg = {};
for (const r of callSummary.rows) if (r.picked_count) callSummary.picked_by_lg[r.local_gov_id] = (callSummary.picked_by_lg[r.local_gov_id] ?? 0) + r.picked_count;
callSummary.exited_total = 3; callSummary.revoked_total = 1; callSummary.waived_total = 2;
callSummary.called_total = Object.values(callSummary.picked_by_lg).reduce((a, b) => a + b, 0);
summary.picked_total = callSummary.called_total;

export const demoData = { exam_batches, exam_rounds, lg_positions, local_governments, local_gov_types, provinces, positions, summary, callSummary };
