export interface SimulationSettings {
  spotsCount: number; // количество мест (по умолч. 3)
  minStaySec: number; // мин. время стоянки (по умолч. 5)
  maxStaySec: number; // макс. время стоянки (по умолч. 10)
  buildCostPerSpot: number; // создание 1 места (по умолч. 100)
  maintenanceCostPerSec: number; // содержание 1 места в сек (по умолч. 20)
  ratePerSec: number; // тариф за секунду стоянки (по умолч. 40)
  maxQueueLength: number; // макс. длина очереди (по умолч. 5, 0 = выкл)
  maxWaitSec: number; // макс. ожидание в очереди (по умолч. 10)
  rushHourEnabled: boolean; // включены ли часы пик
  normalDurationSec: number; // длительность обычного режима (по умолч. 60)
  normalIntervalSec: number; // интервал приезда в обычном режиме (по умолч. 3)
  rushDurationSec: number; // длительность часа пик (по умолч. 30)
  rushIntervalSec: number; // интервал приезда в час пик (по умолч. 1)
  simulationDurationSec: number; // продолжительность моделирования (по умолч. 180)
}

export const DEFAULT_SETTINGS: SimulationSettings = {
  spotsCount: 3,
  minStaySec: 5,
  maxStaySec: 10,
  buildCostPerSpot: 100,
  maintenanceCostPerSec: 20,
  ratePerSec: 40,
  maxQueueLength: 5,
  maxWaitSec: 10,
  rushHourEnabled: true,
  normalDurationSec: 60,
  normalIntervalSec: 3,
  rushDurationSec: 30,
  rushIntervalSec: 1,
  simulationDurationSec: 180,
};

export interface ParkingSpot {
  id: number;
  carId: number | null;
  remainingSeconds: number;
  totalStaySeconds: number;
}

export interface QueuedCar {
  id: number;
  waitedSeconds: number;
}
