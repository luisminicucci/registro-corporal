import { useMemo, useState } from 'react';
import { mealKey, useStore } from '../store.jsx';
import { dayKey, dayLabel, fmt, mealLabel, sumItems, timeLabel } from '../lib.js';
import { Icon } from '../ui.jsx';

const VENTANA = 20 * 60000; // 20 minutos

// Detecta registros repetidos: misma comida (mismos alimentos y calorías) o misma medición con 20 min de diferencia o menos,
// y ayunos que se superponen. Se queda con el primero que se cargó y propone borrar los demás.
export function findDuplicates(meals, metrics) {
  const out = [];
  const byKey = new Map();
  for (const m of [...meals].sort((a, b) => new Date(a.created_at || a.eaten_at) - new Date(b.created_at || b.eaten_at))) {
    if (!m.items?.length) continue;
    const k = mealKey(m.items);
    const t = new Date(m.eaten_at).getTime();
    const prev = (byKey.get(k) || []).find((x) => Math.abs(x.t - t) <= VENTANA);
    if (prev) out.push({ tipo: 'comida', id: m.id, keep: prev.id, at: m.eaten_at, label: `${mealLabel(m.meal_type)}: ${m.items.map((i) => i.name).join(', ')}`, detalle: `${fmt(sumItems(m.items).kcal)} kcal` });
    else byKey.set(k, [...(byKey.get(k) || []), { id: m.id, t }]);
  }
  const unidades = { peso: 'kg', cintura: 'cm', agua: 'ml', actividad: 'kcal' };
  const seen = new Map();
  const sorted = [...metrics].sort((a, b) => new Date(a.created_at || a.measured_at) - new Date(b.created_at || b.measured_at));
  for (const x of sorted) {
    if (x.kind === 'ayuno') continue;
    // El agua se repite a propósito (dos vasos seguidos): solo contamos como duplicado si es el mismo minuto.
    const win = x.kind === 'agua' ? 60000 : VENTANA;
    const k = x.kind + '|' + Number(x.value) + '|' + (x.meta?.nombre || '');
    const t = new Date(x.measured_at).getTime();
    const prev = (seen.get(k) || []).find((p) => Math.abs(p.t - t) <= win);
    if (prev) out.push({ tipo: x.kind, id: x.id, keep: prev.id, at: x.measured_at, metric: true, label: x.kind === 'actividad' ? `Actividad: ${x.meta?.nombre || ''}` : x.kind[0].toUpperCase() + x.kind.slice(1), detalle: `${fmt(x.value, x.kind === 'peso' ? 1 : 0)} ${unidades[x.kind] || x.unit || ''}` });
    else seen.set(k, [...(seen.get(k) || []), { id: x.id, t }]);
  }
  const fasts = sorted.filter((x) => x.kind === 'ayuno').map((x) => ({ ...x, s: new Date(x.measured_at).getTime(), e: x.meta?.end ? new Date(x.meta.end).getTime() : Date.now() }));
  const kept = [];
  for (const f of fasts) {
    const prev = kept.find((p) => f.s < p.e && p.s < f.e);
    if (prev) out.push({ tipo: 'ayuno', id: f.id, keep: prev.id, at: f.measured_at, metric: true, label: 'Ayuno superpuesto', detalle: `${timeLabel(f.measured_at)} → ${f.meta?.end ? timeLabel(f.meta.end) : 'en curso'}` });
    else kept.push(f);
  }
  return out.sort((a, b) => new Date(b.at) - new Date(a.at));
}

export default function Duplicates() {
  const { meals, metrics, deleteMeal, deleteMetric, loadAll, setError } = useStore();
  const dups = useMemo(() => findDuplicates(meals, metrics), [meals, metrics]);
  const [sel, setSel] = useState(null); // null = todos
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const marcados = dups.filter((d) => !sel || sel.has(d.id));

  async function borrar() {
    if (!window.confirm(`¿Borrar ${marcados.length} registro${marcados.length === 1 ? '' : 's'} repetido${marcados.length === 1 ? '' : 's'}? Se queda el original de cada uno.`)) return;
    setBusy(true); setMsg('');
    try {
      for (const d of marcados) await (d.metric ? deleteMetric(d.id) : deleteMeal(d.id));
      await loadAll();
      setSel(null);
      setMsg(`Listo, borré ${marcados.length}.`);
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const toggle = (id) => setSel((s) => { const n = new Set(s || dups.map((d) => d.id)); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <section className="card stack12">
      <span className="cardtitle row gap6"><Icon name="list" size={18} />Registros repetidos</span>
      {dups.length === 0 ? <span className="muted small">{msg || 'No encontré registros repetidos.'}</span> : (
        <>
          <span className="muted small">Encontré {dups.length} que parecen cargados dos veces (por ejemplo, uno en la PC y otro en el celu). Destildá los que sí querés conservar.</span>
          <div className="stack8">
            {dups.map((d) => (
              <label key={d.id} className="check duprow">
                <input type="checkbox" checked={!sel || sel.has(d.id)} onChange={() => toggle(d.id)} />
                <span className="col grow"><span>{d.label}</span><span className="muted small">{dayLabel(dayKey(d.at))} {timeLabel(d.at)} · {d.detalle}</span></span>
              </label>
            ))}
          </div>
          <button type="button" className="btn danger" disabled={busy || !marcados.length} onClick={borrar}>{busy ? 'Borrando…' : `Borrar ${marcados.length} repetido${marcados.length === 1 ? '' : 's'}`}</button>
        </>
      )}
    </section>
  );
}
