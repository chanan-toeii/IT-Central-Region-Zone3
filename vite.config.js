import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
// base './' ทำให้ deploy บน GitHub Pages (โฟลเดอร์ย่อย /ชื่อ-repo/) ได้โดยไม่ต้องตั้งค่าเพิ่ม
export default defineConfig({ base: './', plugins: [react()], server: { host: '127.0.0.1', port: 5174, strictPort: true } });
