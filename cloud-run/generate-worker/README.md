# Aether Generate Worker (Cloud Run)

This service runs long-running Gemini generations on Cloud Run and (optionally) pushes progress into Supabase
`generation_sessions`, then returns the final output to the caller (`generate-app-job`).

## Environment

- `AETHER_WORKER_TOKEN`: shared secret required to call `POST /generate`
- `GCP_PROJECT_ID` (or `GOOGLE_CLOUD_PROJECT`): GCP project for Vertex AI
- `VERTEX_LOCATION`: Vertex region (example: `us-central1`)
- `SUPABASE_URL`: Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key (used for progress updates only)

Optional:
- `AETHER_VERTEX_MODEL_PRO`: Vertex model id to use for `gemini-3.1-pro-preview`
- `AETHER_VERTEX_MODEL_FLASH`: Vertex model id to use for `gemini-3-flash-preview`
- `AETHER_GEMINI_MAX_OUTPUT_TOKENS_PRO`: overrides Pro output cap
- `AETHER_GEMINI_MAX_OUTPUT_TOKENS_FLASH`: overrides Flash output cap

## Endpoints

- `GET /health`: returns `{ ok: true }`
- `POST /generate`: starts a generation and returns the final JSON output

