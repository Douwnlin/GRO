// Food photos and recipes, read by Cloudflare's Workers AI. Only for someone who already has a sync account here.
// The picture is passed to the model and not stored.
import { liveAuth, reply } from './core.js';

// Llama vision models are left out: Meta's licence does not cover users in the EU.
const MODELS = ['@cf/qwen/qwen3.8-27b', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
export const PER_DAY = 100;   // photos a day for the whole server, so strangers cannot run up your usage
const MAX_IMAGE = 3 * 1024 * 1024;

export const textOf = out => (out && ((out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content) || out.response)) || '';

// store: the account's own store (to check the token); count: () => Promise<boolean>, false once today's photos are used up.
export async function vision(request, store, ai, count) {
  if (request.method !== 'POST') return reply({ error: 'method' }, 405);
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!(await liveAuth(token, store))) return reply({ error: 'unauthorized' }, 401);
  if (!ai) return reply({ error: 'no ai' }, 501);
  let b; try { b = await request.json(); } catch (e) { return reply({ error: 'bad request' }, 400); }
  if (!b || (b.image !== undefined && (typeof b.image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.image) || b.image.length > MAX_IMAGE)) || typeof b.prompt !== 'string' || !b.prompt || b.prompt.length > 8000) return reply({ error: 'bad request' }, 400);
  if (!(await count())) return reply({ error: 'daily limit' }, 429);
  const content = b.image ? [{ type: 'text', text: b.prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b.image } }] : b.prompt;
  const input = { messages: [{ role: 'user', content }], max_tokens: 4000, temperature: 0.2 };
  for (const model of MODELS) {
    try { const text = textOf(await ai.run(model, input)); if (text) return reply({ text }); }
    catch (e) { console.log('vision', model, String((e && e.message) || e)); }
  }
  return reply({ error: 'ai failed' }, 502);
}
