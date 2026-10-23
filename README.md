# Frontend: แดชบอร์ดบัญชีสอบท้องถิ่น

หน้าเว็บสาธารณะ (อ่านอย่างเดียว) อ่านข้อมูลจาก Supabase ตรงด้วย publishable/anon key
ความปลอดภัยอยู่ที่ฐานข้อมูล: RLS + column grant (เห็นเฉพาะแถวที่เผยแพร่ และไม่เห็น `notes` / `published_by`)
และฟังก์ชัน `get_public_summary()` / `get_public_call_summary()` ที่คืนเฉพาะตัวเลขรวม

**ต้องรัน SQL ใน Supabase ก่อน** (ไฟล์อยู่ใน repo backend ไม่ได้อยู่ใน repo นี้) เรียงตามเลข: `004` … `013`
ถ้ายังไม่รัน 011–013 การ์ดขอใช้/ถูกเลือก เกจ และตารางรอบจะขึ้น "-" หรือว่าง ส่วนอื่นยังทำงานปกติ

## รัน (Windows PowerShell)
```powershell
npm install
copy .env.example .env    # กรอก VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY
npm run dev               # http://127.0.0.1:5174
```
ยังไม่ตั้ง .env หรือเปิด `/?demo` = โหมดข้อมูลตัวอย่าง

## Deploy ขึ้น GitHub Pages
1. Repo > Settings > Pages > Source: **GitHub Actions**
2. Settings > Secrets and variables > Actions > เพิ่ม `VITE_SUPABASE_URL` และ `VITE_SUPABASE_ANON_KEY` (ใช้ anon key เท่านั้น)
3. push เข้า `main` แล้ว workflow `.github/workflows/deploy.yml` จะ build และเผยแพร่ให้เอง
