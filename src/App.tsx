import { useEffect, useState } from 'react';
import './App.css';

interface ParkingSpot {
  id: number;
  remainingSeconds: number; // 0 — свободно, > 0 — занято
}

const INITIAL_SPOTS = 3;
const BUILD_COST_PER_SPOT = 100; // разовая стоимость создания доп. места (₽)
const MAINTENANCE_COST_PER_SEC = 20; // содержание 1 места в секунду (₽)
const REVENUE_PER_CAR = 300; // доход с 1 обслуженной машины (₽)

function createSpots(count: number): ParkingSpot[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    remainingSeconds: 0,
  }));
}

export function App() {
  const [spots, setSpots] = useState<ParkingSpot[]>(() => createSpots(INITIAL_SPOTS));
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Метрики трафика
  const [servedCount, setServedCount] = useState<number>(0);
  const [rejectedCount, setRejectedCount] = useState<number>(0);
  const [occupiedSpotSeconds, setOccupiedSpotSeconds] = useState<number>(0);
  const [totalSpotSeconds, setTotalSpotSeconds] = useState<number>(0);

  // Накопленные расходы на содержание и разовое строительство доп. мест
  const [maintenanceCost, setMaintenanceCost] = useState<number>(0);
  const [constructionCost, setConstructionCost] = useState<number>(0);

  useEffect(() => {
    if (!isRunning) return;

    const timerId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);

      setSpots((prevSpots) => {
        // 1. Уменьшаем таймер на 1 секунду у занятых мест
        const updated = prevSpots.map((spot) => ({
          ...spot,
          remainingSeconds: Math.max(0, spot.remainingSeconds - 1),
        }));

        // 2. Каждую секунду приезжает новая машина — ищем первое свободное место
        const freeIndex = updated.findIndex((spot) => spot.remainingSeconds === 0);

        if (freeIndex !== -1) {
          const stayDuration = Math.floor(Math.random() * 6) + 5; // 5..10 секунд
          updated[freeIndex] = {
            ...updated[freeIndex],
            remainingSeconds: stayDuration,
          };
          setServedCount((prev) => prev + 1);
        } else {
          setRejectedCount((prev) => prev + 1);
        }

        // 3. Считаем загруженность и затраты на содержание за текущую секунду
        const currentlyOccupied = updated.filter((s) => s.remainingSeconds > 0).length;
        setOccupiedSpotSeconds((prev) => prev + currentlyOccupied);
        setTotalSpotSeconds((prev) => prev + updated.length);
        setMaintenanceCost((prev) => prev + updated.length * MAINTENANCE_COST_PER_SEC);

        return updated;
      });
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isRunning]);

  const handleAddSpot = () => {
    setSpots((prev) => [
      ...prev,
      { id: prev.length + 1, remainingSeconds: 0 },
    ]);
    setConstructionCost((prev) => prev + BUILD_COST_PER_SPOT);
  };

  const handleRemoveSpot = () => {
    if (spots.length <= 1) return;
    setSpots((prev) => prev.slice(0, -1));
  };

  const handleReset = () => {
    setIsRunning(false);
    setSpots(createSpots(INITIAL_SPOTS));
    setElapsedSeconds(0);
    setServedCount(0);
    setRejectedCount(0);
    setOccupiedSpotSeconds(0);
    setTotalSpotSeconds(0);
    setMaintenanceCost(0);
    setConstructionCost(0);
  };

  // Финансовые и эксплуатационные расчёты
  const revenue = servedCount * REVENUE_PER_CAR;
  const totalExpenses = maintenanceCost + constructionCost;
  const netProfit = revenue - totalExpenses;
  const occupancyRate =
    totalSpotSeconds > 0 ? ((occupiedSpotSeconds / totalSpotSeconds) * 100).toFixed(1) : '0.0';

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Симулятор парковочного сервиса</h1>
          <p className="subtitle">
            Поток: 1 авто/сек • Стоянка: 5–10 сек • Доход: 300 ₽/авто • Содержание: 20 ₽/сек за место
          </p>
        </div>
        <div className="timer-badge">Время работы: {elapsedSeconds} сек.</div>
      </header>

      <section className="controls-bar">
        <button
          type="button"
          className={isRunning ? 'btn btn-warn' : 'btn btn-primary'}
          onClick={() => setIsRunning((prev) => !prev)}
        >
          {isRunning ? 'Пауза' : 'Старт симуляции'}
        </button>

        <button type="button" className="btn btn-success" onClick={handleAddSpot}>
          + Добавить место (+100 ₽)
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleRemoveSpot}
          disabled={spots.length <= 1}
        >
          − Убрать место
        </button>

        <button type="button" className="btn btn-danger" onClick={handleReset}>
          Сбросить (3 места)
        </button>
      </section>

      <section className="metrics-grid">
        <div className="card">
          <h3>Трафик и загрузка</h3>
          <div className="metric-row">
            <span>Всего мест на парковке:</span>
            <strong>{spots.length} шт.</strong>
          </div>
          <div className="metric-row">
            <span>Обслужено машин:</span>
            <strong className="text-green">{servedCount}</strong>
          </div>
          <div className="metric-row">
            <span>Количество отказов:</span>
            <strong className="text-red">{rejectedCount}</strong>
          </div>
          <div className="metric-row">
            <span>Загруженность парковки:</span>
            <strong>{occupancyRate}%</strong>
          </div>
        </div>

        <div className="card">
          <h3>Финансовые показатели</h3>
          <div className="metric-row">
            <span>Выручка (300 ₽ × {servedCount}):</span>
            <strong className="text-green">+{revenue.toLocaleString('ru-RU')} ₽</strong>
          </div>
          <div className="metric-row">
            <span>Содержание мест (20 ₽/сек):</span>
            <span>−{maintenanceCost.toLocaleString('ru-RU')} ₽</span>
          </div>
          <div className="metric-row">
            <span>Строительство доп. мест:</span>
            <span>−{constructionCost.toLocaleString('ru-RU')} ₽</span>
          </div>
          <div className="metric-row total-row">
            <span>Чистая прибыль:</span>
            <strong className={netProfit >= 0 ? 'text-green' : 'text-red'}>
              {netProfit >= 0 ? '+' : ''}
              {netProfit.toLocaleString('ru-RU')} ₽
            </strong>
          </div>
        </div>
      </section>

      <section className="card spots-section">
        <h2>Состояние парковочных мест ({spots.length})</h2>
        <div className="spots-grid">
          {spots.map((spot) => {
            const isOccupied = spot.remainingSeconds > 0;
            return (
              <div
                key={spot.id}
                className={`spot-box ${isOccupied ? 'spot-occupied' : 'spot-free'}`}
              >
                <div className="spot-title">Место №{spot.id}</div>
                <div className="spot-status">
                  {isOccupied ? `Занято (осталось ${spot.remainingSeconds} сек.)` : 'Свободно'}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card analysis-box">
        <h2>Экономический вывод: оптимальное количество мест</h2>
        <p>
          При интенсивности потока <strong>1 машина/сек</strong> и среднем времени стоянки{' '}
          <strong>7,5 сек</strong> (среднее между 5 и 10 сек) по формуле Литтла системе требуется{' '}
          <strong>7–8 парковочных мест</strong>:
        </p>
        <ul>
          <li>
            <strong>При 3 местах:</strong> парковка обслуживает только ~0,4 машины/сек (выручка ~120
            ₽/сек − содержание 60 ₽/сек = <strong>+60 ₽/сек</strong>), теряя 60% клиентов из-за
            отказов.
          </li>
          <li>
            <strong>При 7–8 местах:</strong> отказы сводятся к минимуму, обслуживается ~0,9–0,98
            машины/сек (выручка ~285 ₽/сек − содержание 160 ₽/сек = <strong>+125 ₽/сек</strong>),
            а разовая постройка 5 доп. мест (500 ₽) окупается за ~8 секунд работы.
          </li>
          <li>
            <strong>Свыше 10 мест:</strong> новые места почти всегда простаивают, а каждое лишнее
            место уменьшает чистую прибыль на 20 ₽/сек.
          </li>
        </ul>
      </section>
    </div>
  );
}

export default App;
