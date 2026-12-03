// The hosting files must stay in step with the settings the app reads, and must never hold a secret.
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '../../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');

const render = read('render.yaml');
const settings = [...render.matchAll(/- key: (\w+)\n\s+(value|sync): (.+)/g)].map(
  ([, key, kind, value]) => ({ key, kind, value }),
);

describe('hosting files', () => {
  it('only name settings the app knows', () => {
    const known = [...read('.env.example').matchAll(/^([A-Z_]+)=/gm)].map((m) => m[1]);
    const unknown = settings.map((s) => s.key).filter((k) => !known.includes(k));
    // Node's own version is a setting of the host, not of the app.
    expect(unknown).toEqual(['NODE_VERSION']);
  });

  it('keep every secret and address out of the repository', () => {
    const fixed = settings.filter((s) => s.kind === 'value').map((s) => s.key);
    expect(fixed).toEqual(['NODE_VERSION', 'NODE_ENV', 'TRUST_PROXY', 'STORAGE_BUCKET']);
    expect(settings.filter((s) => s.kind === 'sync').every((s) => s.value === 'false')).toBe(true);
    expect(read('apps/web/netlify.toml')).not.toMatch(/KEY|SECRET|TOKEN/);
  });

  it('check the health address the API really serves, with the pinned package manager', () => {
    expect(render).toContain('healthCheckPath: /api/health');
    const { packageManager } = JSON.parse(read('package.json'));
    expect(render).toContain(`npx -y ${packageManager} install`);
  });
});
