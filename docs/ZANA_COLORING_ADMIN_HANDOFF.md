# ZANA Coloring Book Code List - Claude Cowork Handoff

## Scope

Do only this small task in the existing ERP project:

- Keep the Excel file `docs/ZANA_Coloring_Unlock_Codes.xlsx` available for authorized admin staff.
- Admin opens the file, selects a book, copies the ready-made link, and sends it to the customer manually through chat.
- Do not build automatic messaging.
- Do not build token generation, one-time codes, redemption tracking, customer assignment, API routes, new database tables, migrations, or Supabase Storage.
- Do not modify the public coloring application or its current static codes.

## Production Website

`https://coloringbook.zanadynasty.com/`

## Operating Note

The current codes are reusable static codes. They unlock the selected book on the customer's current browser/device. Clearing browser data or changing devices may require entering the code again.

## Optional ERP Placement

If the owner later asks for it, add only a simple admin-only download link to the existing Excel file. Reuse current authentication and permissions. Do not automate sending.
