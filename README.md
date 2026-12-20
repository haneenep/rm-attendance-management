# Attendance Management (Next.js)
npm install && npm run dev  → http://localhost:3000
Structure: lib/attendance.ts (processing), lib/pdf.ts (PDF), app/page.tsx (UI), app/globals.css (styles).
CSV import supports both daily attendance reports and transaction exports with Employee ID, First Name, Department, Date, and Time columns. Transaction punches are grouped by employee and date; the earliest and latest times are used as clock in and clock out.
During import, users can select additional non-Friday leave dates for head-office departments. Those dates are saved with the import; missing punches display as leave, and punches are overtime excluded from the regular excess/shortage balance.
Data is stored in browser localStorage (see persist() in app/page.tsx) — swap for API routes + Prisma/PostgreSQL for multi-user storage.
# attendance-management
# rm-attendance-management
# rm-attendance-management
