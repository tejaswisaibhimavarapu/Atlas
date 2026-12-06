const number = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/[,$%]/g, '')); return Number.isFinite(n) ? n : null }
const median = (arr) => { const a = [...arr].sort((x,y)=>x-y); return a.length ? (a.length%2?a[a.length>>1]:(a[a.length/2-1]+a[a.length/2])/2) : 0 }
/** Generate explainable, deterministic analyst findings from the current filtered rows. */
export function generateDecisionInsights(rows = [], context = {}) {
  if (!Array.isArray(rows) || !rows.length) return []
  const findings = []
  const stats = context.numericStats ?? []
  const profiles = context.fieldProfiles ?? []
  const metric = stats.find(s => /revenue|sales|profit|amount|value|cost|quantity|volume/i.test(s.column)) ?? stats.find(s=>!/(id|code|zip|phone)/i.test(s.column))
  if (metric) {
    const vals = rows.map(r=>number(r[metric.column])).filter(v=>v!==null)
    if (vals.length >= 5) {
      const med=median(vals), mad=median(vals.map(v=>Math.abs(v-med)))
      const robust = mad ? vals.filter(v=>Math.abs(v-med)>3*1.4826*mad) : []
      if (robust.length) findings.push({type:'review',title:`${robust.length} unusual values in ${metric.column}`,detail:`${robust.length} values are more than 3 robust standard deviations from the median (${med.toLocaleString(undefined,{maximumFractionDigits:2})}). This flags records for review, not errors.`,evidence:`${robust.length} of ${vals.length} valid values`,action:'Inspect the flagged records and confirm whether they are valid business events.'})
    }
  }
  const categorical = profiles.filter(p=>p.type==='categorical' && p.uniqueValues>1 && p.uniqueValues<=50 && !/(id|uuid|email|phone|postal|zip)/i.test(p.column)).slice(0,4)
  for (const field of categorical) {
    const counts=new Map(); for(const r of rows){const v=String(r[field.column]??'').trim();if(v)counts.set(v,(counts.get(v)||0)+1)}
    const entries=[...counts.entries()].sort((a,b)=>b[1]-a[1]); if(entries.length<2)continue
    const share=entries[0][1]/rows.length
    if(share>=.45) findings.push({type:'opportunity',title:`${entries[0][0]} dominates ${field.column}`,detail:`The largest category represents ${(share*100).toFixed(1)}% of the current rows (${entries[0][1].toLocaleString()} records).`,evidence:`Top 1 of ${entries.length} categories · ${share.toFixed(2)} share`,action:`Compare ${entries[0][0]} with the next-largest categories to determine whether concentration is expected.`})
    else if(entries[0][1] > entries[entries.length-1][1]*3 && entries.length>=3) findings.push({type:'signal',title:`Uneven distribution across ${field.column}`,detail:`${entries[0][0]} is ${Math.round(entries[0][1]/Math.max(entries[entries.length-1][1],1))}× as frequent as the least frequent category (${entries[entries.length-1][0]}).`,evidence:`${entries[0][1]} vs ${entries[entries.length-1][1]} records`,action:'Check whether this imbalance reflects the business mix or sampling/coverage bias.'})
  }
  const missing=profiles.filter(p=>p.missingRate>=.15).sort((a,b)=>b.missingRate-a.missingRate).slice(0,3)
  for(const f of missing) findings.push({type:'review',title:`${f.column} has substantial missingness`,detail:`${(f.missingRate*100).toFixed(1)}% of rows are blank or missing in this field.`,evidence:`${f.missing.toLocaleString()} missing of ${rows.length.toLocaleString()} rows`,action:'Determine whether missingness is systematic before imputing or excluding records.'})
  const correlations=context.correlations??[]; const strongest=[...correlations].sort((a,b)=>Math.abs(b.correlation)-Math.abs(a.correlation))[0]
  if(strongest && Math.abs(strongest.correlation)>=.7) findings.push({type:'signal',title:`Strong association: ${strongest.x} and ${strongest.y}`,detail:`Pearson correlation is ${strongest.correlation.toFixed(2)} across ${strongest.pairedRows} paired rows.`,evidence:`${strongest.strength} correlation`,action:'Investigate the relationship and potential confounders; correlation alone does not establish causation.'})
  if(!findings.length) findings.push({type:'neutral',title:'No high-priority automatic signals detected',detail:'The rule-based checks did not find findings above their thresholds in the current filtered dataset.',evidence:`${rows.length.toLocaleString()} rows analyzed`,action:'Explore distributions and segment comparisons in the chart builder; these rules do not cover every analytical question.'})
  return findings.slice(0,8)
}
