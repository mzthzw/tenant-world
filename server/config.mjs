import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const keys = ['WORKDAY_HOST', 'WORKDAY_TENANT', 'WORKDAY_WEB_BASE', 'WORKDAY_CLIENT_ID', 'WORKDAY_CLIENT_SECRET', 'WORKDAY_REFRESH_TOKEN'];

export function loadConfig(env = process.env) {
  const values = {};
  const envFile = env.WORKDAY_ENV_FILE || path.join(root, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (!match || !keys.includes(match[1])) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      values[match[1]] = value;
    }
  }
  for (const key of keys) if (env[key]) values[key] = env[key];
  values.WORKDAY_TENANT ||= '';
  values.WORKDAY_HOST ||= '';
  return {
    tenant: values.WORKDAY_TENANT,
    host: values.WORKDAY_HOST.replace(/\/+$/, ''),
    webBase: values.WORKDAY_WEB_BASE || `${values.WORKDAY_HOST.replace(/\/+$/, '').replace(/-services\d*(?=\.)/, '')}/${values.WORKDAY_TENANT}`,
    clientId: values.WORKDAY_CLIENT_ID,
    clientSecret: values.WORKDAY_CLIENT_SECRET,
    refreshToken: values.WORKDAY_REFRESH_TOKEN,
    configured: Boolean(values.WORKDAY_HOST && values.WORKDAY_TENANT && values.WORKDAY_CLIENT_ID && values.WORKDAY_CLIENT_SECRET && values.WORKDAY_REFRESH_TOKEN),
  };
}
