# sato

**[https://v0-sato.vercel.app/](https://v0-sato.vercel.app/)**

Platform to build functionality for LLM-powered smart home speakers

Tech for EQ (this is what the speaker will use to dynamically modify the EQ based on the audio waveform input):
1. Web Audio API - Browser's native audio processing engine (will be swapped to something more robust)
2. AudioContext - Main audio processing context
3. AudioBuffer - In-memory audio data representation
4. AudioBufferSourceNode - Audio playback source
5. BiquadFilterNode - Digital audio filters for EQ bands
6. GainNode - Volume/gain control

<img width="2095" height="1162" alt="sato_eq" src="https://github.com/user-attachments/assets/63d25b64-1aed-4e50-b5a0-6cd0d316c5cf" />

Tech for chatbot (the speaker will run this in the background):
1. Web Browser's Speech-To-Text (STT) transcription (will be swapped to something more robust)
2. ChatGPT 4o for response generation
3. ElevenLabs for Text-To-Speech (TTS) responses (will take ChatGPT responses and apply TTS)

<img width="773" height="520" alt="sato_chat" src="https://github.com/user-attachments/assets/f1795cdf-00db-4496-bd9d-56f2eb65a5c2" />

Other tech:
1. Supabase for user authentication and database

## Setup

1. Copy `.env.example` to `.env.local` and fill in the four values. All are required; the build fails if either Supabase variable is missing.
2. Run `pnpm install`, then `pnpm dev`. Use the pnpm version set by `packageManager` in `package.json`: other major versions may not apply the security overrides.

Checks: `pnpm typecheck` and `pnpm test` (Node 22.18 or later). CI runs both, then `pnpm build`.

## Authentication

Supabase sessions are stored in cookies through `@supabase/ssr`, so the server can check them. `middleware.ts` refreshes the session and redirects signed-out requests for `/eq` and `/chat`. The layouts, server actions (`app/actions.ts`) and `POST /api/eq/process` each verify the user again through `lib/auth.ts`. Any new server action or API route must do the same.

Any account in the Supabase project can use the paid OpenAI and ElevenLabs endpoints; there is no allow-list. The anon key is public, so accounts can be created through the Supabase API even though this app has no sign-up page. Before deploying, disable both public sign-ups and anonymous sign-ins in the Supabase project's authentication settings.

There is no rate limiting yet, so a signed-in user can make unlimited calls within the per-request limits in `lib/validation.ts`.
