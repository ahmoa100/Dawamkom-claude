# Returning applicant autofill (2026-12-14)

Base: ahmoa100/Dawamkom commit 379d93b (branch codex/manager-design-preview), plus the Arabic invite text (arabic-default-invite.patch), which is what is live as Lightsail v500.

- returning-applicant.patch: the change, on top of 379d93b.
- files/: the changed files, full copies (based on 379d93b; none of them overlap the invite patch).

New optional server settings:
- DAWAMAK_WHATSAPP_TOKEN, DAWAMAK_WHATSAPP_PHONE_ID: WhatsApp Cloud API. Without them the code goes by email (if mail is set up).
- DAWAMAK_WHATSAPP_TEMPLATE (default otp_code_ar), DAWAMAK_WHATSAPP_TEMPLATE_LANGUAGE (default ar), DAWAMAK_WHATSAPP_API_VERSION (default v23.0).
- DAWAMAK_APPLICANT_CODES_PER_DAY (default 300): site-wide daily cap.
