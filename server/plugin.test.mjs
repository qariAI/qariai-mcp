import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const plugin = new URL('../plugin/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('plugin.json', plugin), 'utf8'));
const ui = manifest.extensions?.['com.openai']?.interface;

test('plugin.json meets the OpenAI listing limits', () => {
  assert.equal(manifest.name, 'qariai-quranic-arabic');
  assert.equal(Object.hasOwn(manifest.extensions, 'com.openai.interface'), false, 'must not be a dotted key');
  assert.equal(typeof manifest.extensions?.['com.openai']?.interface, 'object', 'extensions["com.openai"].interface is missing');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(ui.displayName.length <= 30);
  assert.ok(ui.shortDescription.length <= 30, `short description is ${ui.shortDescription.length}`);
  assert.ok(ui.longDescription.length <= 4000);
  assert.ok(ui.defaultPrompt.length >= 1 && ui.defaultPrompt.length <= 3);
  for (const prompt of ui.defaultPrompt) assert.ok([...prompt].length <= 128, prompt);
  for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
    assert.ok(ui[key].length <= 1024);
    assert.ok(ui[key].startsWith('https://qariai.app/arabic-roots/'), key);
  }
  assert.deepEqual(ui.capabilities, ['Read']);
  for (const key of ['displayName', 'shortDescription', 'longDescription', 'category']) assert.ok(ui[key], key);
  assert.equal(ui.developerName, 'Qaf Studio');
  assert.match(ui.brandColor, /^#[0-9A-Fa-f]{6}$/);
  for (const key of ['logo', 'composerIcon']) {
    assert.ok(ui[key].startsWith('./assets/'), key);
    assert.ok(existsSync(new URL(ui[key], plugin)), ui[key]);
  }
});

function pngSize(file) {
  const b = readFileSync(file);
  assert.equal(b.subarray(1, 4).toString(), 'PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}

test('listing images have the required sizes', () => {
  const logo = pngSize(new URL('assets/logo.png', plugin));
  assert.deepEqual([logo.w, logo.h], [512, 512]);
  const icon = pngSize(new URL('assets/icon.png', plugin));
  assert.deepEqual([icon.w, icon.h], [256, 256]);
  assert.ok(icon.bytes < 10 * 1024, `icon is ${icon.bytes} bytes`);
});

test('submission ZIP has manifest, mcp.json, skills and assets at the top level', () => {
  const zip = new URL('../qariai-plugin-submission.zip', import.meta.url);
  assert.ok(statSync(zip).size > 0);
  const names = execFileSync('python3', ['-c',
    'import sys,zipfile;print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))', zip.pathname])
    .toString().trim().split('\n');
  for (const required of ['plugin.json', 'mcp.json', 'skills/quranic-arabic/SKILL.md',
    'assets/logo.png', 'assets/icon.png']) {
    assert.ok(names.includes(required), required);
  }
  assert.equal(names.some((n) => n.startsWith('plugin/')), false);
  const inZip = JSON.parse(execFileSync('python3', ['-c',
    'import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read("plugin.json").decode())', zip.pathname]));
  assert.deepEqual(inZip, manifest);
});

test('skill describes the drill data fields incl. final_message, in source and ZIP', () => {
  const rel = 'skills/quranic-arabic/SKILL.md';
  const src = readFileSync(new URL(rel, plugin), 'utf8');
  for (const field of ['final_message', 'score_so_far', 'questions_total', 'scope_note']) assert.ok(src.includes(field), field);
  assert.doesNotMatch(src, /Render final_message|Ask one returned question|give the score and recap/i);
  assert.ok(src.includes('https://play.google.com/store/apps/details?id=app.qari.ai'));
  const zip = new URL('../qariai-plugin-submission.zip', import.meta.url);
  const inZip = execFileSync('python3', ['-c',
    'import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]).decode())', zip.pathname, rel]).toString();
  assert.equal(inZip, src, 'ZIP SKILL.md is stale; run scripts/build-zip.py');
});
