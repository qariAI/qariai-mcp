import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(new URL('./roots.json',import.meta.url),'utf8'));
test('no finite verb labels on nominal entries',()=>{
  for(const r of data) for(const w of r.words) if(w.partOfSpeech!=='verb'){
    assert.equal(w.form,null,w.word);
    assert.ok(!['فَعَلَ','فَاعَلَ','فَعَّلَ','تَفَعَّلَ','تَفَاعَلَ'].includes(w.pattern),w.word);
  }
});
test('salam is distinct from sullam',()=>{
  const item=data.find(x=>x.root==='سلم').words.find(x=>x.word==='سَلَم');
  assert.deepEqual([item.gloss,item.pattern,item.partOfSpeech],['submission, advance payment','فَعَل','noun']);
});
