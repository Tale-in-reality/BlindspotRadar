import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtime } from '../src/runtime.js';

function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'radar-dev-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  mkdirSync(join(root, 'work'));
  return { root, run: (env = {}, dev = false) => runtime({ root, cwd: root, dev, env }) };
}

test('开发版不继承原端口、数据库或测试身份；旧入口仍指向原库', t => {
  const {root, run} = fixture(t);
  assert.deepEqual(run(), {port:4321, dir:join(root,'data'), dev:false, test:false});
  assert.deepEqual(run({PORT:'9999', STUDY_DATA:'data'}, true),
    {port:4322, dir:join(root,'work','dev'), dev:true, test:false});
  assert.throws(() => run({STUDY_TEST:'1'}, true), /混用/);
  assert.throws(() => run({PORT:'4322'}), /端口/);
  assert.throws(() => run({STUDY_DATA:'work/dev'}), /重叠/);
});

test('测试服务必须显式使用与两套持久库无交集的目录', t => {
  const {root, run} = fixture(t);
  const start = dir => run({STUDY_TEST:'1', STUDY_DATA:dir});
  for (const dir of [undefined, ' ', '.', 'work', 'work/dev', 'work/dev/nested', 'work/../data', 'data/copy'])
    assert.throws(() => start(dir), /目录/);
  assert.equal(start('work/dev-test').dir, join(root,'work','dev-test'));
});

test('开发或测试目录经目录联接指向原库时拒绝启动，包括新建子目录', t => {
  const {root, run} = fixture(t);
  symlinkSync(join(root,'data'), join(root,'work','dev'), 'junction');
  assert.throws(() => run({},true), /重定向/);
  assert.throws(() => run({STUDY_TEST:'1',STUDY_DATA:'work/dev/new'}), /重叠/);
});
