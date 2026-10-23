import { createClient } from '@supabase/supabase-js';
import { demoData } from './demo.js';

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const forceDemo = new URLSearchParams(location.search).has('demo');
export const isDemo = forceDemo || !URL_ || !KEY || URL_.includes('YOUR-PROJECT-REF');
const supabase = isDemo ? null : createClient(URL_, KEY, { auth: { persistSession: false } });

// ตารางที่เปิดแบบ column grant (migration 004) ต้องระบุคอลัมน์เอง ใช้ select('*') ไม่ได้ (permission denied)
const COLS = {
  exam_batches: 'exam_batch_id,batch_code,batch_name,position_id,announcement_no,exam_date,list_announcement_date,list_valid_until,batch_status,published_at',
  exam_rounds: 'exam_round_id,exam_batch_id,round_no,round_name,announcement_no,call_date,report_date,round_status,published_at',
  lg_positions: 'lg_position_id,local_gov_id,position_id,authorized_count,occupied_count,vacant_count,published_at',
  local_governments: 'local_gov_id,local_gov_code,local_gov_name,local_gov_type_id,province_id,district,subdistrict,address,phone,email',
};
// คอลัมน์ที่เพิ่มด้วย migration 005 (ถ้ายังไม่ได้รัน จะถอยกลับไปใช้ชุดคอลัมน์เดิม)
const EXTRA = { lg_positions: ',department_name' };

// ดึงทุกแถวเป็นหน้าละ 1000 (ขีดจำกัดของ Supabase) -- RLS เป็นตัวกรองให้เหลือเฉพาะข้อมูลเผยแพร่
async function fetchAll(table, cols = COLS[table] ?? '*') {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(cols).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

const TABLES = ['exam_batches', 'exam_rounds', 'lg_positions', 'local_governments', 'local_gov_types', 'provinces', 'positions'];

export async function loadAll() {
  if (isDemo) return demoData;
  const results = await Promise.all(
    TABLES.map((t) =>
      (EXTRA[t] ? fetchAll(t, COLS[t] + EXTRA[t]).catch(() => fetchAll(t)) : fetchAll(t)).catch((e) => {
        // provinces/positions เป็นตารางเสริม ไม่มีก็ไม่ให้ทั้งหน้าพัง
        if (['provinces', 'positions'].includes(t)) return [];
        throw e;
      }),
    ),
  );
  const data = Object.fromEntries(TABLES.map((t, i) => [t, results[i]]));
  // ยอดรวมขอใช้/ถูกเลือก (migration 011) ถ้ายังไม่ได้รัน ให้เป็น null แล้วการ์ดแสดง "-" แทนที่จะทำให้ทั้งหน้าพัง
  data.summary = await supabase.rpc('get_public_summary').then(({ data: d, error }) => (error ? null : Array.isArray(d) ? d[0] : d)).catch(() => null);
  // ยอดคนทั้งหมด/ที่เรียกแล้ว + อปท. ที่ขอใช้ในแต่ละรอบ (migration 012) ไม่มีฟังก์ชันก็เป็น null
  data.callSummary = await supabase.rpc('get_public_call_summary').then(({ data: d, error }) => (error ? null : d)).catch(() => null);
  return data;
}