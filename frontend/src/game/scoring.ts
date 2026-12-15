import type {Trajectory} from '../engine/replay'

export const WIN_THRESHOLD=0.80
export function score(data:Pick<Trajectory,'tech_coverage_pct'|'ward14_coverage_pct'>,threshold=WIN_THRESHOLD){
  const tech=data.tech_coverage_pct,ward=data.ward14_coverage_pct
  const misses=[
    {value:ward,message:'AUDIT FAILED: BLIND SPOT',advice:'Ward 14 needs more coverage. Tap the amber rings to put missing calls on the map.'},
    {value:tech,message:'AUDIT FAILED: OVER-CORRECTION',advice:'The corridor lost coverage. Remove a beacon or keep a crew on the highway.'},
  ].filter(z=>z.value!==null&&z.value<threshold*100).sort((a,b)=>a.value!-b.value!)
  if(tech===null||ward===null)misses.unshift({value:null,message:'UNSCORED',advice:'Choose a seed with incidents in both zones.'})
  return {tech,ward,win:!misses.length,misses,worst:Math.min(tech??-1,ward??-1)}
}
