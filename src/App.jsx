import { Router } from 'express';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const int = (v, name) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new HttpError(400, `${name} ไม่ถูกต้อง`, 'BAD_REQUEST');
    return n;
};
const TYPES = ['revoked', 'waived']; // เพิกถอน, สละสิทธิ์

// ถ้าฐานข้อมูลยังไม่มีตาราง/view ของ migration 013 ให้บอกสาเหตุชัด ๆ แทนที่จะขึ้นแค่ "เกิดข้อผิดพลาด (500)"
const dbErr = (e) => (['42P01', '42703'].includes(e?.code)
    ? new HttpError(500, 'ฐานข้อมูลยังไม่พร้อม: ให้รัน migrations/013 rank exits.sql ใน Supabase SQL Editor (ต้องรัน 009-012 ก่อน) แล้วลองใหม่', 'MIGRATION_REQUIRED')
    : e);

// บันทึก "ลำดับที่ N ในรอบนี้ ถูกเพิกถอน/สละสิทธิ์" (ตาราง round_rank_exits ไม่เก็บชื่อบุคคล)
export function createExitsRouter({ pool }) {
    const r = Router();

    async function audit(client, req, action, row, old = null) {
        await client.query(
            `insert into public.audit_logs (admin_user_id, action, table_name, record_id, old_data, new_data, ip_address, user_agent)
       values ($1,$2,'round_rank_exits',$3,$4,$5,$6,$7)`,
            [req.admin.id, action, String((row ?? old).round_rank_exit_id), old, row, req.ip ?? null, req.get('user-agent') ?? null]);
    }

    // รายการในรอบนี้ พร้อมบอกว่าลำดับนี้เคยเลือก อปท. ไหนไว้ในชุดบัญชีเดียวกัน
    r.get('/', asyncHandler(async (req, res) => {
        const { rows } = await pool.query(
            `select x.round_rank_exit_id, x.rank_no, x.exit_type, x.notes,
              (select string_agg(distinct lg.local_gov_name, ', ')
                 from public.round_picks p
                 join public.exam_rounds pr on pr.exam_round_id = p.exam_round_id
                 join public.local_governments lg on lg.local_gov_id = p.local_gov_id
                where pr.exam_batch_id = er.exam_batch_id and p.rank_no = x.rank_no) as picked_lg_name
         from public.round_rank_exits x join public.exam_rounds er on er.exam_round_id = x.exam_round_id
        where x.exam_round_id = $1 order by x.rank_no`, [int(req.query.exam_round_id, 'รอบ')]).catch((e) => { throw dbErr(e); });
        res.json(rows);
    }));

    // ลำดับเดิมในรอบเดิม = เปลี่ยนประเภท/หมายเหตุทับของเดิม
    r.post('/', asyncHandler(async (req, res) => {
        const b = req.body ?? {};
        if (!TYPES.includes(b.exit_type)) throw new HttpError(400, 'ประเภทไม่ถูกต้อง (เพิกถอน/สละสิทธิ์)', 'BAD_REQUEST');
        const vals = [int(b.exam_round_id, 'รอบ'), int(b.rank_no, 'ลำดับที่'), b.exit_type];
        const notes = typeof b.notes === 'string' && b.notes.trim() ? b.notes.trim().slice(0, 500) : null;
        const client = await pool.connect();
        try {
            await client.query('begin');
            const old = (await client.query('select * from public.round_rank_exits where exam_round_id = $1 and rank_no = $2 for update', [vals[0], vals[1]])).rows[0] ?? null;
            const row = (await client.query(
                `insert into public.round_rank_exits (exam_round_id, rank_no, exit_type, notes) values ($1,$2,$3,$4)
         on conflict (exam_round_id, rank_no)
         do update set exit_type = excluded.exit_type, notes = excluded.notes, updated_at = now()
         returning *`, [...vals, notes])).rows[0];
            await audit(client, req, old ? 'UPDATE' : 'INSERT', row, old);
            await client.query('commit');
            res.status(201).json(row);
        } catch (e) {
            await client.query('rollback').catch(() => { });
            if (e?.code === '23503') throw new HttpError(400, 'ไม่พบรอบที่เลือก', 'BAD_REQUEST');
            throw dbErr(e);
        } finally { client.release(); }
    }));

    r.delete('/:id', asyncHandler(async (req, res) => {
        const client = await pool.connect();
        try {
            await client.query('begin');
            const old = (await client.query('delete from public.round_rank_exits where round_rank_exit_id = $1 returning *', [int(req.params.id, 'รหัส')])).rows[0];
            if (!old) throw new HttpError(404, 'ไม่พบข้อมูล', 'NOT_FOUND');
            await audit(client, req, 'DELETE', null, old);
            await client.query('commit');
            res.status(204).end();
        } catch (e) { await client.query('rollback').catch(() => { }); throw dbErr(e); } finally { client.release(); }
    }));

    return r;
}
