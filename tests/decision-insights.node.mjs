import test from 'node:test';import assert from 'node:assert/strict';import {generateDecisionInsights} from '../src/lib/decision-insights.mjs'
test('detects a category concentration',()=>{const rows=Array.from({length:9},()=>({segment:'A'})).concat([{segment:'B'}]);const f=generateDecisionInsights(rows,{fieldProfiles:[{column:'segment',type:'categorical',uniqueValues:2,missingRate:0,missing:0}]});assert.ok(f.some(x=>x.title.includes('dominates')))});
test('detects fields with substantial missingness',()=>{const f=generateDecisionInsights([{v:1},{v:2}],{fieldProfiles:[{column:'v',type:'numeric',missingRate:.2,missing:1}]});assert.ok(f.some(x=>x.title.includes('missingness')))});
test('provides neutral finding when no threshold met',()=>{assert.equal(generateDecisionInsights([{a:'x'}],{})[0].type,'neutral')});
test('empty input produces no findings',()=>{assert.deepEqual(generateDecisionInsights([],{}),[])});
