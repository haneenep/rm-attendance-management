# Attendance Management (Next.js)
npm install && npm run dev  → http://localhost:3000
Structure: lib/attendance.ts (processing), lib/pdf.ts (PDF), app/page.tsx (UI), app/globals.css (styles).
CSV import supports both daily attendance reports and transaction exports with Employee ID, First Name, Department, Date, and Time columns. Transaction punches are grouped by employee and date; the earliest and latest times are used as clock in and clock out.
During import, users can select additional non-Friday leave dates for head-office departments. Those dates are saved with the import; missing punches display as leave, and punches are overtime excluded from the regular excess/shortage balance.
In the Time Card report, use **Mark present** on an absent or leave-status day to record an overnight-work correction. Head-office Fridays are excluded because they are weekly days off. Add a reason (for example, "Overnight stock check"); the corrected Present status, reason, and 10:00 credited work hours appear in the report and its PDF/Excel exports. Corrections are saved with the imported time card in browser storage and can be undone. The 10:00 credit is included in Days Worked and the work-hour balance, without adding clock-in or clock-out times.
Data is stored in browser localStorage (see persist() in app/page.tsx) — swap for API routes + Prisma/PostgreSQL for multi-user storage.
# attendance-management
# rm-attendance-management
# rm-attendance-management
