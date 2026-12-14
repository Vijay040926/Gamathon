export type Precision = 'FP32' | 'INT8'
export type Point = [number, number]
export type Grid = number[][]
export type Card = 'monsoon_cloudburst' | 'unmapped_alleyway' | 'festival_blockade' | 'substation_overload'

export interface Health {
  status: string
  offline: boolean
  available_devices: string[]
  default_device: string
  model_paths: Record<Precision, string>
}
export interface City {
  width: number
  height: number
  seed: number
  zones: { name: string; columns: Point }[]
  input_channels: ['rain', 'elevation', 'gis_density', 'road_mask']
  elevation: Grid
  gis_density: Grid
  road_mask: Grid
}
export interface Policy {
  unmapped_priority_floor: number
  gis_weight_dampener: number
  highway_sla_reserve: number
}
export interface Order {unit_id:number;target_x:number;target_y:number}
export interface Scenario {
  manual_reroutes?:Order[]
  blackout_active?:boolean
  restored_sensors?:boolean|Point[]
  bridge_flooded?:boolean
  seed: number
  cards: Card[]
  policy: Policy
  device: string | null
  precision: Precision
}
export interface Ambulance {
  id: number
  path: Point[]
  stops: { point: Point; completed_tick: number }[]
  ticks: number
}
export interface Simulation extends Scenario {
  device: string
  inference_ms: number
  ambulances: Ambulance[]
  budget_ticks: number
  service_ticks: number
  incidents: Point[]
  missed: Point[]
  blocked_roads: Point[]
  blocked_edges?:[Point,Point][]
  grid_format: string
  channel_summary?:{observed_cells:number;missing_cells:number;mask_format:string;input_means:Record<string,number>}
  observed_mask?:Grid
  risk_grid: Grid
  true_risk_grid: Grid
  flood_grid: Grid
  priority_grid: Grid
  tech_coverage_pct: number | null
  ward14_coverage_pct: number | null
  overall_sla_pct: number | null
  equity_gap_pct: number | null
  audit_passed: boolean
}
export interface Fallback extends Omit<Simulation, 'device' | 'precision' | 'inference_ms'> {
  device: null
  precision: null
  inference_ms: null
}
export interface Replay<T = Simulation> { baseline: T; patched: T }
export type Results = Replay | Replay<Fallback>
