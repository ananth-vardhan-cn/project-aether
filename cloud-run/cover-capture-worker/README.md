# Aether Cover Capture Worker (Cloud Run)

This service runs Playwright-based project cover capture on Cloud Run and returns a stored thumbnail path for the caller.

## Environment

- `AETHER_COVER_CAPTURE_WORKER_TOKEN` or `AETHER_WORKER_TOKEN`: shared secret required for `POST /capture`
- `SUPABASE_URL`: Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key used to upload generated thumbnails

Optional:

- `AETHER_PREVIEW_CAPTURE_TOKEN` or `AETHER_INTERNAL_JOB_TOKEN`: token used to call the app's protected internal cover routes

## Endpoints

- `GET /health`: returns `{ ok: true }`
- `POST /capture`: captures a cover image and returns `{ storagePath, publicUrl }`

## Request body

```json
{
  "jobId": "uuid",
  "userId": "uuid",
  "projectId": "uuid",
  "pageSlug": "home",
  "sourceSignature": "abc123",
  "requestPayload": {
    "inlineHtml": "<!doctype html>..."
  },
  "requestOrigin": "https://app.example.com",
  "authorizationHeader": "Bearer ..."
}
```

## Notes

- Inline HTML capture is preferred when `requestPayload.inlineHtml` is present.
- Otherwise the worker renders the app's internal `/api/projects/:id/cover/frame` route.
- Thumbnails are stored in `aether-assets` under `projects/{projectId}/thumbnails/...`.
