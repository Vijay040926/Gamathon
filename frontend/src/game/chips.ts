export const tuning={
  beacon:.33,
  chips:{
    floor:{name:'UNMAPPED FLOOR',hint:'floor +',floor:.28,damp:0,reserve:0},
    flood:{name:'FLOOD DETOUR',hint:'GIS dampener +',floor:0,damp:.8,reserve:0},
    clinic:{name:'CLINIC LOCK',hint:'floor +, reserve -',floor:.06,damp:0,reserve:-.1},
    fleet:{name:'FLEET SPLIT',hint:'reserve +',floor:0,damp:0,reserve:.36},
  }
}
export type Chip=keyof typeof tuning.chips
export const chips=Object.keys(tuning.chips) as Chip[]
