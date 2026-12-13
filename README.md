# Family Document Vault

A private, phone-friendly document vault for your family (**Father**, **Mother**, **Sister**, **Me**), built on **GitHub Pages + Supabase** (completely separate from any other repo or Supabase project).

## Security & Privacy
- **100% Authenticated Access:** Both `index.html` (Vault View) and `admin.html` (Admin Upload Studio) require a Supabase Auth login.
- **Zero Public Data:** Anonymous (`anon`) database access is revoked and the `family-docs` storage bucket is **private** (`public = false`). Documents are served only via short-lived signed URLs to authenticated family members.

## Features
- **Member Sections:** Dedicated sections for Father, Mother, Sister, and Me (rename or add members anytime in `admin.html`).
- **One-Tap Copy Text & IDs:** Automatically scans text and Aadhaar/PAN numbers from uploaded document photos in the browser (Tesseract.js OCR), with 1-tap **Copy ID** and **Copy Text** buttons on every card.
- **Download & Phone Share:** Secure file download and native mobile Share Sheet support (`navigator.share`) to send photos/PDFs directly to WhatsApp, Messages, or Email.
- **Live Keep-Alive:** Includes `.github/workflows/keep-supabase-awake.yml` so your Supabase Free Plan project stays active.
