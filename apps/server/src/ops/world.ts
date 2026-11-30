import { type ConfigFile, readBoolean, readInteger, readNumber } from '@plant-legacy/shared/config';

export interface WorldConfig {
  /** Seeds every simulation random stream (see `rngFor`). */
  seed: number;
  maxPlayersPerWorld: number;
  reconnectWindowMin: number;
  persistenceEnabled: boolean;
  /** Seconds between periodic plant snapshot writes. */
  plantSaveIntervalSec: number;
  /** Real days per season before the calamity. */
  seasonLengthDays: number;
  detailedPlantBudget: number;
  cellSize: number;
  interestRingRadius: number;
  perClientEntityCap: number;
  snapshotIntervalTicks: number;
  eventLogCompactionThreshold: number;
  /** Season rings kept per plant; the oldest is dropped when a new one opens. */
  seasonRingsMax: number;
  nearTickRateHz: number;
  dormantStepIntervalSec: number;
  tickBudgetActiveShare: number;
  tickBudgetWarnThresholdMs: number;
  interestDetailDistances: { L0: number; L1: number; L2: number };
  maxFrameTimeMs: number;
}

export function loadWorldConfig(configs: Map<string, ConfigFile>): WorldConfig {
  const interestDetailDistances = configs.get('world')?.values?.interest_detail_distances?.value as
    | { L0: number; L1: number; L2: number }
    | undefined;
  return {
    seed: readInteger(configs, 'world', 'seed'),
    maxPlayersPerWorld: readNumber(configs, 'world', 'max_players_per_world'),
    reconnectWindowMin: readNumber(configs, 'world', 'reconnect_window_min'),
    persistenceEnabled: readBoolean(configs, 'world', 'persistence_enabled'),
    plantSaveIntervalSec: readNumber(configs, 'world', 'plant_save_interval_s'),
    seasonLengthDays: readNumber(configs, 'world', 'season_length_days'),
    detailedPlantBudget: readNumber(configs, 'world', 'detailed_plant_budget'),
    cellSize: readNumber(configs, 'world', 'cell_size'),
    interestRingRadius: readNumber(configs, 'world', 'interest_ring_radius'),
    perClientEntityCap: readNumber(configs, 'world', 'per_client_entity_cap'),
    snapshotIntervalTicks: readNumber(configs, 'world', 'snapshot_interval_ticks'),
    eventLogCompactionThreshold: readNumber(configs, 'world', 'event_log_compaction_threshold'),
    seasonRingsMax: readNumber(configs, 'world', 'season_rings_max'),
    nearTickRateHz: readNumber(configs, 'world', 'near_tick_rate_hz'),
    dormantStepIntervalSec: readNumber(configs, 'world', 'dormant_step_interval_sec'),
    tickBudgetActiveShare: readNumber(configs, 'world', 'tick_budget_active_share'),
    tickBudgetWarnThresholdMs: readNumber(configs, 'world', 'tick_budget_warn_threshold_ms'),
    interestDetailDistances: interestDetailDistances ?? { L0: 50, L1: 150, L2: 500 },
    maxFrameTimeMs: readNumber(configs, 'world', 'max_frame_time_ms'),
  };
}
