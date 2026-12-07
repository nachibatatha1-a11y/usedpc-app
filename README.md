# Used PC Store — เว็บแอป (HTML + CSS + JS + Supabase)
เว็บแอปหน้าเดียว (SPA) ไม่ใช้ PHP โฮสต์บน GitHub Pages ได้

หน้าร้าน `#/` · ใบจอง `#/slip/<รหัส>` · หลังบ้าน `#/admin`

## ตั้งค่า Supabase (ทำครั้งเดียว)
1. SQL Editor → วาง `database/setup.sql` → Run (ใช้ฐานข้อมูลเดิมได้ ข้อมูลไม่หาย)
2. Authentication → ปิด "Allow new users to sign up"
3. Authentication → Users → Add user (อีเมล+รหัสผ่านแอดมิน) แล้วรัน
       insert into admin_users select id from auth.users where email = 'อีเมลแอดมิน';
4. แก้ `config.js` ให้ตรงโปรเจกต์ (ใส่เฉพาะ publishable key ห้ามใส่ secret key)

## ขึ้น GitHub Pages
push ทุกไฟล์ (รวมโฟลเดอร์ `assets` และ `database`) ขึ้น branch `main`
→ Settings → Pages → Deploy from a branch → main / root
