import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve existing parents too: a new directory under a junction must not
// silently put a development or test database inside the learning store.
function physical(path) {
  if (existsSync(path)) return realpathSync.native(path);
  const parent = dirname(path);
  if (parent === path) throw Error('无法确认数据目录');
  return join(physical(parent), relative(parent, path));
}
function inside(parent, child) {
  const name = relative(parent, child);
  return !isAbsolute(name) && name !== '..' && !name.startsWith('..' + sep);
}
function overlap(a,b) {
  return inside(a,b) || inside(b,a);
}

export function runtime({ root, cwd, dev, env }) {
  const test = env.STUDY_TEST === '1';
  if (test && dev) throw Error('测试与开发入口不能混用');
  if (test && !env.STUDY_DATA?.trim()) throw Error('需要独立测试目录');
  const base = physical(root);
  const regular = physical(join(base, 'data'));
  const workspace = join(base, 'work', 'dev');
  const development = physical(workspace);
  const dir = dev ? workspace : resolve(cwd, env.STUDY_DATA || 'data');
  const actual = physical(dir);
  if (dev && relative(workspace, actual)) throw Error('开发数据目录不能重定向');
  if (((dev || test) && overlap(regular, actual)) || (!dev && overlap(development, actual)))
    throw Error('数据目录与其他运行环境重叠，请使用独立目录');
  const port = dev ? 4322 : Number(env.PORT || 4321);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || (!dev && port === 4322))
    throw Error('端口无效或为开发版保留');
  return {dev, test, dir, port};
}

let config;
export function initialize() {
  if (config) return config;
  const dev = process.argv.includes('--dev');
  if (dev) {
    for (const key of ['AI_ENDPOINT','AI_MODEL','AI_KEY','DEEPSEEK_API_KEY','VISION_MODEL']) delete process.env[key];
  } else if (!process.env.RADAR_PORTABLE && process.env.STUDY_TEST !== '1' && existsSync('.env')) process.loadEnvFile('.env');
  return config = runtime({root:fileURLToPath(new URL('../',import.meta.url)),cwd:process.cwd(),dev,env:process.env});
}
