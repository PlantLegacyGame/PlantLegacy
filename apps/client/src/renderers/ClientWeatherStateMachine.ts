/**
 * Client-side Weather Visual State Machine
 *
 * Manages explicit weather visual transitions with interpolation states.
 * Replaces implicit boolean flags (isRaining, lightningActive) with
 * explicit state machine that handles smooth transitions.
 */

import * as THREE from 'three';

export type ClientWeatherState =
  | 'clear'
  | 'rain'
  | 'snow'
  | 'thunderstorm_telegraph'
  | 'thunderstorm_active'
  | 'thunderstorm_aftermath'
  | 'transitioning';

export interface WeatherVisualTargets {
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  soilMoisture: number;
  isRaining: boolean;
  /** Snow is falling: flakes instead of streaks, and they settle white. */
  isSnowing: boolean;
  // No lightning field: a strike is read from `getLightningIntensity()`. A copy
  // kept here was initialised to 0 and never written, so every reader of it saw
  // clear skies.
}

export interface ClientWeatherConfig {
  clear: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  rain: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  snow: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  thunderstorm_telegraph: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  thunderstorm_active: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  thunderstorm_aftermath: {
    zenithColor: string;
    horizonColor: string;
    fogNear: number;
    fogFar: number;
    soilMoisture: number;
  };
  transitionDuration: number; // ms for visual transitions
  lightning: {
    /** How long a strike takes to fade; the server schedules the strikes. */
    flashDuration: number; // seconds
    maxIntensity: number;
  };
}

export class ClientWeatherStateMachine {
  private config: ClientWeatherConfig;
  private state: ClientWeatherState = 'clear';
  private transitionProgress = 0; // 0 to 1
  private transitionDuration = 0;
  private lightningIntensity = 0;
  private timeOfDay = 0;
  private sunElev = 0;
  private dayFactor = 0;

  // Current visual targets (interpolated during transitions)
  private currentTargets: WeatherVisualTargets = {
    zenithColor: new THREE.Color(),
    horizonColor: new THREE.Color(),
    fogNear: 0,
    fogFar: 0,
    soilMoisture: 0,
    isRaining: false,
    isSnowing: false,
  };

  // Target visual values for current state
  private targetTargets: WeatherVisualTargets = {
    zenithColor: new THREE.Color(),
    horizonColor: new THREE.Color(),
    fogNear: 0,
    fogFar: 0,
    soilMoisture: 0,
    isRaining: false,
    isSnowing: false,
  };

  constructor(config: ClientWeatherConfig) {
    this.config = config;
    this.transitionDuration = config.transitionDuration;
    this.initializeTargets();
  }

  private initializeTargets(): void {
    this.setTargetsForState('clear');
    this.currentTargets = { ...this.targetTargets };
  }

  private setTargetsForState(state: ClientWeatherState): void {
    const cfg = this.config[state as keyof ClientWeatherConfig] as
      | ClientWeatherConfig['clear']
      | ClientWeatherConfig['rain']
      | ClientWeatherConfig['snow']
      | ClientWeatherConfig['thunderstorm_telegraph']
      | ClientWeatherConfig['thunderstorm_active']
      | ClientWeatherConfig['thunderstorm_aftermath'];

    if (!cfg) return;

    this.targetTargets.zenithColor.set(cfg.zenithColor);
    this.targetTargets.horizonColor.set(cfg.horizonColor);
    this.targetTargets.fogNear = cfg.fogNear;
    this.targetTargets.fogFar = cfg.fogFar;
    this.targetTargets.soilMoisture = cfg.soilMoisture;
    this.targetTargets.isRaining = state === 'rain' || state === 'thunderstorm_active';
    this.targetTargets.isSnowing = state === 'snow';
  }

  /**
   * Request a weather state change. Begins transition if different from current.
   */
  requestStateChange(newState: ClientWeatherState): boolean {
    // The same state is already the destination, whether the transition into it
    // finished or is still running. Restarting the fade on a repeat request made
    // a weather broadcast (about once a second) reset it forever: progress never
    // passed the 0.5 mark where isRaining flips, so a storm never drew rain.
    if (newState === this.state) return false;

    this.state = newState;
    this.transitionProgress = 0;
    // Set new targets
    this.setTargetsForState(newState);

    return true;
  }

  /**
   * Water in the air over the eye, 0 dry to 1 saturated.
   *
   * Filled by the overcast sky and spent by falling rain: the state follows this
   * number instead of a duration, so a shower is the cloud's own doing.
   */
  private cloudWater = 0;
  /**
   * Whether the current rain was started by the cloud-water column.
   *
   * Only the rain this machine called for may be called off by it: a state the
   * server asked for is the server's, and drying the column must not cancel a
   * storm a broadcast is still asking for.
   */
  private rainFromCloud = false;

  /**
   * Update the state machine with delta time.
   * Returns current visual targets (interpolated during transitions).
   */
  /**
   * One frame of visuals.
   *
   * `dtMs` is **milliseconds**: the cross-fade and the strike decay are both
   * timed in ms (`weather_transition_ms`, `lightning_flash_duration_ms`). The
   * render loop works in seconds, so its caller multiplies by 1000.
   */
  update(dtMs: number, timeOfDay: number, sunIntensity: number): WeatherVisualTargets {
    this.timeOfDay = timeOfDay;

    // Cloud water, not a clock.
    //
    // Rain used to arrive when the state's fade crossed its halfway mark, which
    // is a timer wearing a weather's clothes: a shower began on schedule whether
    // or not there was cloud to fall out of, and stopped while the sky was still
    // heavy. Water is the honest quantity. The overcast fraction fills the
    // column and falling rain spends it, so rain begins when the column is full
    // and ends when it has rained itself out. The deck reads the same sky, so it
    // is thick exactly when there is water to fall - that is what makes it read
    // as a rain cloud rather than rain with no cloud behind it.
    const overcast = THREE.MathUtils.clamp(1 - sunIntensity, 0, 1);
    const fillPerSecond = overcast * 0.02;
    const drainPerSecond = this.currentTargets.isRaining ? 0.045 : 0.004;
    this.cloudWater = THREE.MathUtils.clamp(
      this.cloudWater + (Math.max(0, dtMs) / 1000) * (fillPerSecond - drainPerSecond),
      0,
      1,
    );
    // Only between clear and rain. Snow and a storm are the server's call, and
    // taking them over here would fight the broadcast every second.
    if (this.cloudWater > 0.7 && this.state === 'clear') {
      this.requestStateChange('rain');
      this.rainFromCloud = true;
    } else if (this.cloudWater < 0.25 && this.state === 'rain' && this.rainFromCloud) {
      this.requestStateChange('clear');
      this.rainFromCloud = false;
    }

    // Calculate sun elevation and day factor
    const sunAngle = timeOfDay * Math.PI * 2 - Math.PI / 2;
    this.sunElev = Math.sin(sunAngle);
    this.dayFactor = THREE.MathUtils.smoothstep(this.sunElev, -0.05, 0.35);

    // Handle transition interpolation. Progress is advanced by the frame's own
    // delta, not read off the wall clock: a paused or slowed game clock must not
    // keep fading the sky, and the fade has to be reproducible in a test.
    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(
        1,
        this.transitionProgress + Math.max(0, dtMs) / Math.max(1, this.transitionDuration),
      );

      // Smooth interpolation using ease-in-out
      const t = THREE.MathUtils.smoothstep(this.transitionProgress, 0, 1);

      this.lerpTargets(this.currentTargets, this.targetTargets, t);
    } else {
      this.currentTargets = { ...this.targetTargets };
    }

    // Update lightning
    this.updateLightning(dtMs);

    return { ...this.currentTargets };
  }

  private lerpTargets(
    current: WeatherVisualTargets,
    target: WeatherVisualTargets,
    t: number,
  ): void {
    current.zenithColor.lerp(target.zenithColor, t);
    current.horizonColor.lerp(target.horizonColor, t);
    current.fogNear = THREE.MathUtils.lerp(current.fogNear, target.fogNear, t);
    current.fogFar = THREE.MathUtils.lerp(current.fogFar, target.fogFar, t);
    current.soilMoisture = THREE.MathUtils.lerp(current.soilMoisture, target.soilMoisture, t);
    current.isRaining = t > 0.5 ? target.isRaining : current.isRaining;
    current.isSnowing = t > 0.5 ? target.isSnowing : current.isSnowing;
  }

  /**
   * Draw one strike. The server owns the bolt: it damages plants and sends the
   * position, and this only paints the light. The client used to roll its own
   * strikes on a 3.5-9 s timer while the server rolled damage on its own, so a
   * flash and a hit were two unrelated events.
   */
  triggerLightning(): void {
    this.lightningIntensity = Math.max(0, this.config.lightning.maxIntensity);
  }

  private updateLightning(dtMs: number): void {
    if (this.lightningIntensity <= 0) return;
    const flashDuration = Math.max(0.016, this.config.lightning.flashDuration);
    this.lightningIntensity = Math.max(0, this.lightningIntensity - dtMs / 1000 / flashDuration);
  }

  /**
   * Get current visual targets for rendering
   */
  getCurrentTargets(): WeatherVisualTargets {
    return { ...this.currentTargets };
  }

  /**
   * Get current weather state
   */
  getState(): ClientWeatherState {
    return this.state;
  }

  /**
   * Check if currently in a transition
   */
  isTransitioning(): boolean {
    return this.transitionProgress < 1;
  }

  /**
   * Check if currently raining (for particle systems)
   */
  isRaining(): boolean {
    return this.currentTargets.isRaining;
  }

  /**
   * Check if currently snowing (for particle systems)
   */
  isSnowing(): boolean {
    return this.currentTargets.isSnowing;
  }

  /**
   * Get current lightning intensity (0-1)
   */
  getLightningIntensity(): number {
    return this.lightningIntensity;
  }

  /**
   * Get sun elevation (-1 to 1)
   */
  getSunElevation(): number {
    return this.sunElev;
  }

  /**
   * Get day factor (0 = night, 1 = day)
   */
  getDayFactor(): number {
    return this.dayFactor;
  }

  /**
   * Get sun direction vector
   */
  getSunDirection(out: THREE.Vector3): void {
    const sunAngle = this.timeOfDay * Math.PI * 2 - Math.PI / 2;
    out.set(Math.cos(sunAngle) * 0.8, this.sunElev, Math.sin(sunAngle) * 0.4).normalize();
  }

  /**
   * Get moon direction vector
   */
  getMoonDirection(out: THREE.Vector3): void {
    const sunAngle = this.timeOfDay * Math.PI * 2 - Math.PI / 2;
    out.set(-Math.cos(sunAngle) * 0.8, -this.sunElev, -Math.sin(sunAngle) * 0.4).normalize();
  }
}

export function createClientWeatherStateMachine(
  config: ClientWeatherConfig,
): ClientWeatherStateMachine {
  return new ClientWeatherStateMachine(config);
}
