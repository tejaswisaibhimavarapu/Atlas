import { describe, it, expect } from 'vitest'
import { generateDecisionInsights } from './decision-insights.mjs'
describe('decision insight rules',()=>{
 it('flags concentrated category distribution',()=>{const rows=[...Array(8)].map(()=>({region:'East'})).concat([{region:'West'},{region:'North'}]);const out=generateDecisionInsights(rows,{fieldProfiles:[{column:'region',type:'categorical',uniqueValues:3,missingRate:0,missing:0}]});expect(out.some(x=>x.title.includes('dominates'))).toBe(true)})
 it('flags missingness and handles empty rows',()=>{expect(generateDecisionInsights([])).toEqual([]);const out=generateDecisionInsights([{x:1},{x:2},{x:3}],{fieldProfiles:[{column:'x',type:'numeric',missingRate:.3,missing:1}]});expect(out.some(x=>x.title.includes('missingness'))).toBe(true)})
 it('returns a neutral fallback for low-signal data',()=>{const out=generateDecisionInsights([{a:'x'},{a:'y'}],{});expect(out[0].type).toBe('neutral')})
})
