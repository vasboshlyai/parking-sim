import { useEffect, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type ParkingSpot,
  type QueuedCar,
  type SimulationSettings,
} from './types/parking';
import './App.css';

const STORAGE_KEY = 'parking_sim_settings_v1';

type ActiveTab = 'simulation' | 'settings';
type TrafficMode = 'normal' | 'rush';

interface SimState {
  elapsedSec: number;
  nextArrivalSec: number;
  nextCarId: number;
  spots: ParkingSpot[];
  queue: QueuedCar[];
  acceptedCount: number; // принятые на парковку (сразу или из очереди)
  completedCount: number; // завершившие стоянку и оплатившие
  entryRejectedCount: number; // отказы при въезде (очередь заполнена)
  queueLeftCount: number; // уходы после истечения ожидания в очереди
  queueEnteredCount: number; // заехали именно из очереди
  totalQueueWaitForEntered: number; // суммарное ожидание заехавших из очереди
  maxActualQueueLength: number; // макс. фактическая длина очереди
  revenue: number; // полученный доход (завершённые стоянки)
  occupiedSpotSeconds: number;
  totalSpotSeconds: number;
}

function loadSettings(): SimulationSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getModeAtTime(sec: number, settings: SimulationSettings): TrafficMode {
  if (!settings.rushHourEnabled) return 'normal';
  const cycle = settings.normalDurationSec + settings.rushDurationSec;
  const posInCycle = sec % cycle;
  return posInCycle < settings.normalDurationSec ? 'normal' : 'rush';
}

function getIntervalForMode(mode: TrafficMode, settings: SimulationSettings): number {
  return mode === 'rush' ? settings.rushIntervalSec : settings.normalIntervalSec;
}

function randomStay(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function createInitialSimState(settings: SimulationSettings): SimState {
  const spots: ParkingSpot[] = Array.from({ length: settings.spotsCount }, (_, idx) => ({
    id: idx + 1,
    carId: null,
    remainingSeconds: 0,
    totalStaySeconds: 0,
  }));

  // Первая машина приезжает в момент запуска (t = 0)
  let nextCarId = 1;
  let acceptedCount = 0;
  let entryRejectedCount = 0;
  const queue: QueuedCar[] = [];

  if (spots.length > 0) {
    const stay = randomStay(settings.minStaySec, settings.maxStaySec);
    spots[0] = {
      id: 1,
      carId: nextCarId++,
      remainingSeconds: stay,
      totalStaySeconds: stay,
    };
    acceptedCount = 1;
  } else if (settings.maxQueueLength > 0) {
    queue.push({ id: nextCarId++, waitedSeconds: 0 });
  } else {
    entryRejectedCount = 1;
  }

  const initialMode = getModeAtTime(0, settings);
  const nextArrivalSec = getIntervalForMode(initialMode, settings);

  return {
    elapsedSec: 0,
    nextArrivalSec,
    nextCarId,
    spots,
    queue,
    acceptedCount,
    completedCount: 0,
    entryRejectedCount,
    queueLeftCount: 0,
    queueEnteredCount: 0,
    totalQueueWaitForEntered: 0,
    maxActualQueueLength: queue.length,
    revenue: 0,
    occupiedSpotSeconds: 0,
    totalSpotSeconds: 0,
  };
}

function validateSettings(draft: SimulationSettings): string | null {
  const positiveInts: [number, string][] = [
    [draft.spotsCount, 'Количество мест'],
    [draft.minStaySec, 'Минимальное время стоянки'],
    [draft.maxStaySec, 'Максимальное время стоянки'],
    [draft.maxWaitSec, 'Максимальное время ожидания'],
    [draft.normalDurationSec, 'Длительность обычного режима'],
    [draft.normalIntervalSec, 'Интервал приезда в обычном режиме'],
    [draft.rushDurationSec, 'Длительность часа пик'],
    [draft.rushIntervalSec, 'Интервал приезда в час пик'],
    [draft.simulationDurationSec, 'Продолжительность моделирования'],
  ];

  for (const [val, label] of positiveInts) {
    if (!Number.isInteger(val) || val < 1) {
      return `Поле «${label}» должно быть целым числом больше 0.`;
    }
  }

  if (!Number.isInteger(draft.maxQueueLength) || draft.maxQueueLength < 0) {
    return 'Максимальная длина очереди должна быть целым неотрицательным числом (0 отключает очередь).';
  }

  const nonNegativeMoney: [number, string][] = [
    [draft.buildCostPerSpot, 'Стоимость создания места'],
    [draft.maintenanceCostPerSec, 'Стоимость содержания места'],
    [draft.ratePerSec, 'Тариф за секунду стоянки'],
  ];

  for (const [val, label] of nonNegativeMoney) {
    if (!Number.isFinite(val) || val < 0) {
      return `Поле «${label}» не может быть отрицательным.`;
    }
  }

  if (draft.minStaySec > draft.maxStaySec) {
    return 'Минимальное время стоянки не должно превышать максимальное.';
  }

  return null;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulation');
  const [settings, setSettings] = useState<SimulationSettings>(loadSettings);
  const [draft, setDraft] = useState<SimulationSettings>(loadSettings);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  const [sim, setSim] = useState<SimState>(() => createInitialSimState(loadSettings()));
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const isFinished = sim.elapsedSec >= settings.simulationDurationSec;

  useEffect(() => {
    if (!isRunning || isFinished) return;

    const timerId = window.setInterval(() => {
      setSim((prev) => {
        if (prev.elapsedSec >= settings.simulationDurationSec) {
          return prev;
        }

        const t = prev.elapsedSec + 1;
        const spots = prev.spots.map((s) => ({ ...s }));
        let queue = prev.queue.map((q) => ({ ...q }));

        let {
          nextCarId,
          nextArrivalSec,
          acceptedCount,
          completedCount,
          entryRejectedCount,
          queueLeftCount,
          queueEnteredCount,
          totalQueueWaitForEntered,
          maxActualQueueLength,
          revenue,
          occupiedSpotSeconds,
          totalSpotSeconds,
        } = prev;

        // 1. Обработка выездов и начисление посекундной оплаты
        for (let i = 0; i < spots.length; i++) {
          if (spots[i].carId !== null) {
            spots[i].remainingSeconds -= 1;
            if (spots[i].remainingSeconds <= 0) {
              revenue += spots[i].totalStaySeconds * settings.ratePerSec;
              completedCount += 1;
              spots[i].carId = null;
              spots[i].remainingSeconds = 0;
              spots[i].totalStaySeconds = 0;
            }
          }
        }

        // 2. Заезд из очереди (первой заезжает машина, которая дольше всех ждёт)
        for (let i = 0; i < spots.length; i++) {
          if (spots[i].carId === null && queue.length > 0) {
            const nextInQueue = queue.shift()!;
            const stay = randomStay(settings.minStaySec, settings.maxStaySec);
            spots[i].carId = nextInQueue.id;
            spots[i].remainingSeconds = stay;
            spots[i].totalStaySeconds = stay;

            acceptedCount += 1;
            queueEnteredCount += 1;
            totalQueueWaitForEntered += nextInQueue.waitedSeconds;
          }
        }

        // 3. Обновление ожидания оставшихся в очереди и уход при истечении maxWaitSec
        const remainingQueue: QueuedCar[] = [];
        for (const car of queue) {
          const newWait = car.waitedSeconds + 1;
          if (newWait >= settings.maxWaitSec) {
            queueLeftCount += 1;
          } else {
            remainingQueue.push({ ...car, waitedSeconds: newWait });
          }
        }
        queue = remainingQueue;

        // 4. Приезд новой машины по расписанию текущего режима
        if (t >= nextArrivalSec) {
          const arrivingCarId = nextCarId++;
          const freeSpotIdx = spots.findIndex((s) => s.carId === null);

          if (freeSpotIdx !== -1) {
            const stay = randomStay(settings.minStaySec, settings.maxStaySec);
            spots[freeSpotIdx].carId = arrivingCarId;
            spots[freeSpotIdx].remainingSeconds = stay;
            spots[freeSpotIdx].totalStaySeconds = stay;
            acceptedCount += 1;
          } else if (queue.length < settings.maxQueueLength) {
            queue.push({ id: arrivingCarId, waitedSeconds: 0 });
          } else {
            entryRejectedCount += 1;
          }

          // Интервал до следующего приезда определяется режимом в момент этого приезда
          const currentMode = getModeAtTime(t, settings);
          nextArrivalSec = t + getIntervalForMode(currentMode, settings);
        }

        if (queue.length > maxActualQueueLength) {
          maxActualQueueLength = queue.length;
        }

        const currentlyOccupied = spots.filter((s) => s.carId !== null).length;
        occupiedSpotSeconds += currentlyOccupied;
        totalSpotSeconds += spots.length;

        return {
          elapsedSec: t,
          nextArrivalSec,
          nextCarId,
          spots,
          queue,
          acceptedCount,
          completedCount,
          entryRejectedCount,
          queueLeftCount,
          queueEnteredCount,
          totalQueueWaitForEntered,
          maxActualQueueLength,
          revenue,
          occupiedSpotSeconds,
          totalSpotSeconds,
        };
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [isRunning, isFinished, settings]);

  // Автоматическая остановка по достижении продолжительности моделирования
  useEffect(() => {
    if (isFinished && isRunning) {
      setIsRunning(false);
    }
  }, [isFinished, isRunning]);

  const handleRestartSimulation = () => {
    setIsRunning(false);
    setSim(createInitialSimState(settings));
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const errorMsg = validateSettings(draft);
    if (errorMsg) {
      setFormError(errorMsg);
      setSaveSuccess(false);
      return;
    }

    setFormError(null);
    setSaveSuccess(true);
    setSettings(draft);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    setIsRunning(false);
    setSim(createInitialSimState(draft));
  };

  const handleResetSettings = () => {
    setDraft(DEFAULT_SETTINGS);
    setSettings(DEFAULT_SETTINGS);
    setFormError(null);
    setSaveSuccess(true);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
    setIsRunning(false);
    setSim(createInitialSimState(DEFAULT_SETTINGS));
  };

  const updateNumField = (field: keyof SimulationSettings, rawValue: string) => {
    setSaveSuccess(false);
    const parsed = rawValue === '' ? 0 : Number(rawValue);
    setDraft((prev) => ({ ...prev, [field]: parsed }));
  };

  const currentMode = getModeAtTime(sim.elapsedSec, settings);
  const carsOnParkingNow = sim.spots.filter((s) => s.carId !== null).length;

  const pendingUnpaidAmount = sim.spots.reduce((sum, spot) => {
    if (spot.carId === null) return sum;
    const elapsedOnSpot = spot.totalStaySeconds - spot.remainingSeconds;
    return sum + elapsedOnSpot * settings.ratePerSec;
  }, 0);

  const buildCosts = settings.buildCostPerSpot * settings.spotsCount;
  const maintenanceCosts = settings.maintenanceCostPerSec * settings.spotsCount * sim.elapsedSec;
  const totalExpenses = buildCosts + maintenanceCosts;
  const netProfit = sim.revenue - totalExpenses;

  const occupancyRate =
    sim.totalSpotSeconds > 0
      ? ((sim.occupiedSpotSeconds / sim.totalSpotSeconds) * 100).toFixed(1)
      : '0.0';

  const avgQueueWait =
    sim.queueEnteredCount > 0
      ? (sim.totalQueueWaitForEntered / sim.queueEnteredCount).toFixed(1)
      : '0.0';

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Симулятор парковочного сервиса</h1>
          <p className="subtitle">
            Очередь на въезд • Часы пик • Посекундный тариф {settings.ratePerSec} ₽/сек
          </p>
        </div>
        <div className="tabs">
          <button
            type="button"
            className={activeTab === 'simulation' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => setActiveTab('simulation')}
          >
            Парковка и результаты
          </button>
          <button
            type="button"
            className={activeTab === 'settings' ? 'tab-btn active' : 'tab-btn'}
            onClick={() => setActiveTab('settings')}
          >
            Настройки
          </button>
        </div>
      </header>

      {activeTab === 'simulation' ? (
        <>
          <section className="status-banner">
            <div className="controls-bar">
              <button
                type="button"
                className={isRunning ? 'btn btn-warn' : 'btn btn-primary'}
                onClick={() => setIsRunning((prev) => !prev)}
                disabled={isFinished}
              >
                {isRunning ? 'Пауза' : sim.elapsedSec === 0 ? 'Запустить' : 'Продолжить'}
              </button>

              <button type="button" className="btn btn-secondary" onClick={handleRestartSimulation}>
                Новая симуляция
              </button>
            </div>

            <div className="badges-row">
              <span className={`mode-badge ${currentMode === 'rush' ? 'mode-rush' : 'mode-normal'}`}>
                Режим:{' '}
                {!settings.rushHourEnabled
                  ? `Постоянный (интервал ${settings.normalIntervalSec} сек.)`
                  : currentMode === 'rush'
                    ? `Час пик (интервал ${settings.rushIntervalSec} сек.)`
                    : `Обычный (интервал ${settings.normalIntervalSec} сек.)`}
              </span>

              <span className="timer-badge">
                Время: {sim.elapsedSec} / {settings.simulationDurationSec} сек.
                {isFinished && ' (Завершено)'}
              </span>
            </div>
          </section>

          <section className="metrics-grid">
            <div className="card">
              <h3>Трафик и очередь</h3>
              <div className="metric-row">
                <span>Принято машин на парковку:</span>
                <strong>{sim.acceptedCount}</strong>
              </div>
              <div className="metric-row">
                <span>Завершили стоянку (оплатили):</span>
                <strong className="text-green">{sim.completedCount}</strong>
              </div>
              <div className="metric-row">
                <span>Отказы при въезде (очередь полна):</span>
                <strong className="text-red">{sim.entryRejectedCount}</strong>
              </div>
              <div className="metric-row">
                <span>Ушли из очереди (истекло ожидание):</span>
                <strong className="text-amber">{sim.queueLeftCount}</strong>
              </div>
              <div className="metric-row">
                <span>Среднее ожидание заехавших из очереди:</span>
                <strong>{avgQueueWait} сек.</strong>
              </div>
              <div className="metric-row">
                <span>Макс. фактическая длина очереди:</span>
                <strong>
                  {sim.maxActualQueueLength} / {settings.maxQueueLength}
                </strong>
              </div>
              <div className="metric-row">
                <span>Загруженность парковки:</span>
                <strong>{occupancyRate}%</strong>
              </div>
              <div className="metric-row">
                <span>Сейчас на парковке / в очереди:</span>
                <strong>
                  {carsOnParkingNow} авто / {sim.queue.length} авто
                </strong>
              </div>
            </div>

            <div className="card">
              <h3>Финансовые показатели</h3>
              <div className="metric-row">
                <span>Полученный доход (завершённые):</span>
                <strong className="text-green">+{sim.revenue.toLocaleString('ru-RU')} ₽</strong>
              </div>
              <div className="metric-row">
                <span>Накоплено на парковке (ещё не оплачено):</span>
                <strong className="text-amber">
                  {pendingUnpaidAmount.toLocaleString('ru-RU')} ₽
                </strong>
              </div>
              <div className="metric-row">
                <span>
                  Создание мест ({settings.buildCostPerSpot} ₽ × {settings.spotsCount}):
                </span>
                <span>−{buildCosts.toLocaleString('ru-RU')} ₽</span>
              </div>
              <div className="metric-row">
                <span>
                  Содержание ({settings.maintenanceCostPerSec} ₽ × {settings.spotsCount} ×{' '}
                  {sim.elapsedSec}с):
                </span>
                <span>−{maintenanceCosts.toLocaleString('ru-RU')} ₽</span>
              </div>
              <div className="metric-row">
                <span>Общие затраты:</span>
                <span>−{totalExpenses.toLocaleString('ru-RU')} ₽</span>
              </div>
              <div className="metric-row total-row">
                <span>Чистая прибыль (Доход − Затраты):</span>
                <strong className={netProfit >= 0 ? 'text-green' : 'text-red'}>
                  {netProfit >= 0 ? '+' : ''}
                  {netProfit.toLocaleString('ru-RU')} ₽
                </strong>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>
              Очередь на въезд ({sim.queue.length} / {settings.maxQueueLength})
            </h2>
            {settings.maxQueueLength === 0 ? (
              <p className="empty-text">Очередь отключена в настройках (длина = 0).</p>
            ) : sim.queue.length === 0 ? (
              <p className="empty-text">Очередь пуста — свободный въезд.</p>
            ) : (
              <div className="queue-list">
                {sim.queue.map((car, index) => (
                  <div key={car.id} className="queue-chip">
                    <span className="queue-pos">#{index + 1}</span>
                    <span>Авто №{car.id}</span>
                    <span className="queue-wait">
                      ждёт {car.waitedSeconds} / {settings.maxWaitSec} сек.
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Парковочные места ({sim.spots.length})</h2>
            <div className="spots-grid">
              {sim.spots.map((spot) => {
                const isOccupied = spot.carId !== null;
                const elapsedOnSpot = isOccupied
                  ? spot.totalStaySeconds - spot.remainingSeconds
                  : 0;
                return (
                  <div
                    key={spot.id}
                    className={`spot-box ${isOccupied ? 'spot-occupied' : 'spot-free'}`}
                  >
                    <div className="spot-title">
                      Место №{spot.id} {isOccupied && `(Авто №${spot.carId})`}
                    </div>
                    <div className="spot-status">
                      {isOccupied
                        ? `Занято (осталось ${spot.remainingSeconds} сек., начислено ${
                            elapsedOnSpot * settings.ratePerSec
                          } ₽)`
                        : 'Свободно'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          <h2>Настройки моделирования</h2>
          <p className="subtitle" style={{ marginBottom: '16px' }}>
            Изменения сохраняются в браузере и применяются при запуске новой симуляции.
          </p>

          {formError && <div className="alert-error">{formError}</div>}
          {saveSuccess && (
            <div className="alert-success">
 Настройки сохранены и применены! Перейдите на вкладку «Парковка и результаты» для
              запуска.
            </div>
          )}

          <form onSubmit={handleSaveSettings}>
            <div className="form-grid">
              {[
                { key: 'spotsCount', label: 'Количество мест (шт.)' },
                { key: 'simulationDurationSec', label: 'Продолжительность моделирования (сек.)' },
                { key: 'minStaySec', label: 'Мин. время стоянки (сек.)' },
                { key: 'maxStaySec', label: 'Макс. время стоянки (сек.)' },
                { key: 'buildCostPerSpot', label: 'Стоимость создания места (₽)' },
                { key: 'maintenanceCostPerSec', label: 'Содержание места (₽/сек)' },
                { key: 'ratePerSec', label: 'Тариф стоянки (₽/сек)' },
                { key: 'maxQueueLength', label: 'Макс. длина очереди (0 = выкл)' },
                { key: 'maxWaitSec', label: 'Макс. ожидание в очереди (сек.)' },
                { key: 'normalIntervalSec', label: 'Интервал приезда (обычный, сек.)' },
              ].map((item) => (
                <label key={item.key} className="field">
                  <span>{item.label}</span>
                  <input
                    type="number"
                    value={draft[item.key as keyof SimulationSettings] as number}
                    onChange={(e) =>
                      updateNumField(item.key as keyof SimulationSettings, e.target.value)
                    }
                  />
                </label>
              ))}
            </div>

            <div className="rush-box">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={draft.rushHourEnabled}
                  onChange={(e) => {
                    setSaveSuccess(false);
                    setDraft((prev) => ({ ...prev, rushHourEnabled: e.target.checked }));
                  }}
                />
                <span>Включить чередование с часами пик</span>
              </label>

              {draft.rushHourEnabled && (
                <div className="form-grid" style={{ marginTop: '12px' }}>
                  {[
                    { key: 'normalDurationSec', label: 'Длительность обычного режима (сек.)' },
                    { key: 'rushDurationSec', label: 'Длительность часа пик (сек.)' },
                    { key: 'rushIntervalSec', label: 'Интервал приезда в час пик (сек.)' },
                  ].map((item) => (
                    <label key={item.key} className="field">
                      <span>{item.label}</span>
                      <input
                        type="number"
                        value={draft[item.key as keyof SimulationSettings] as number}
                        onChange={(e) =>
                          updateNumField(item.key as keyof SimulationSettings, e.target.value)
                        }
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="controls-bar" style={{ marginTop: '20px', marginBottom: 0 }}>
              <button type="submit" className="btn btn-primary">
                Сохранить и применить
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleResetSettings}>
                Сбросить к исходным
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}

export default App;