import { loadEnv } from 'vite';

const mode = process.argv[2] || 'development';
const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
const url = env.VITE_SUPABASE_URL?.trim() || '';
const key = env.VITE_SUPABASE_ANON_KEY?.trim() || '';

function isPublicKey(value) {
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(value)) return true;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = Buffer.from(payload, 'base64').toString('utf8');
    return JSON.parse(decoded).role === 'anon';
  } catch {
    return false;
  }
}

if (url) {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' ||
      !parsed.hostname.endsWith('.supabase.co') ||
      parsed.hostname.includes('sample-project') ||
      parsed.hostname.includes('YOUR_PROJECT_ID')
    ) {
      throw new Error();
    }
  } catch {
    console.error('VITE_SUPABASE_URL precisa ser a Project URL HTTPS real do Supabase, não um exemplo.');
    process.exit(1);
  }
}

if (key && !isPublicKey(key)) {
  console.error(
    'VITE_SUPABASE_ANON_KEY não parece uma chave pública anon/publishable. Não use a senha do banco nem service_role.',
  );
  process.exit(1);
}

if (mode === 'production' && (!url || !key)) {
  console.error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY antes do build de produção.');
  process.exit(1);
}
