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
test('QAC keeps the five noun hits separate from the two ladder hits',()=>{
  const {verses}=JSON.parse(readFileSync(new URL('./corpus-morphology.json',import.meta.url),'utf8'));
  const refs = target=>Object.entries(verses).flatMap(([ref,words])=>
    words.flat().filter(([,pos,lemma,root])=>pos==='N'&&root==='سلم'&&lemma.normalize()===target.normalize()).map(()=>ref));
  assert.deepEqual(refs('سَلَم'),['4:90','4:91','16:28','16:87','39:29']);
  assert.deepEqual(refs('سُلَّم'),['6:35','52:38']);
});
