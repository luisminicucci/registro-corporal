import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store.jsx';
import { addDays, dayKey, dayLabel, timeLabel, toLocalInput } from '../lib.js';
import { Icon, PageHead } from '../ui.jsx';
import { PROTOCOLOS, horasMin, useFasts } from './Fast.jsx';

// Historial de ayunos: cargar uno pasado, corregir inicio/fin/objetivo, o borrarlo.

function defaults(dia) {
  // Por defecto: la noche anterior 21:00 hasta las 13:00 del día elegido (16 h).
  const d = dia || dayKey();
  return { start: addDays(d, -1) + 'T21:00', end: d + 'T13:00', target: 16 };
}

function FastEditor({ initial, onSave, onCancel, onDelete, busy }) {
  const [f, setF] = useState(initial);
  const s = new Date(f.start).getTime(), e = new Date(f.end).getTime();
  const ms = e - s;
  const err = !f.start || !f.end ? 'Completá inicio y fin.'
    : ms <= 0 ? 'El fin tiene que ser después del inicio.'
    : e > Date.now() + 60000 ? 'El fin no puede ser en el futuro. Si todavía estás ayunando, empezalo desde Hoy.'
    : ms > 7 * 864e5 ? 'Más de 7 días: revisá las fechas.' : '';
  return (
    <div className="stack12 fastedit">
      <div className="grid2">
        <label className="field">Empezó<input type="datetime-local" value={f.start} onChange={(ev) => setF({ ...f, start: ev.target.value })} /></label>
        <label className="field">Terminó<input type="datetime-local" value={f.end} onChange={(ev) => setF({ ...f, end: ev.target.value })} /></label>
      </div>
      <div className="stack8">
        <span className="field">Objetivo</span>
        <div className="fastchips">
          <button type="button" className={'pill small' + (f.target === 0 ? ' on' : '')} onClick={() => setF({ ...f, target: 0 })}>Libre</button>
          {PROTOCOLOS.map((h) => <button key={h} type="button" className={'pill small' + (f.target === h ? ' on' : '')} onClick={() => setF({ ...f, target: h })}>{h}:{24 - h > 0 ? 24 - h : 0}</button>)}
        </div>
      </div>
      {err ? <span className="note small">{err}</span>
        : <span className="small">Duración: <b>{horasMin(ms)}</b>{f.target ? (ms >= f.target * 3600e3 ? ' · ✓ cumplido' : ` · objetivo ${f.target} h`) : ' · libre'}</span>}
      <div className="row gap8 wrap">
        <button type="button" className="btn small primary" disabled={busy || !!err} onClick={() => onSave(f)}>Guardar</button>
        <button type="button" className="btn small link" onClick={onCancel}>Cancelar</button>
        {onDelete && <button type="button" className="btn small link danger" disabled={busy} onClick={onDelete} style={{ marginLeft: 'auto' }}><Icon name="trash" size={16} />Borrar</button>}
      </div>
    </div>
  );
}

export default function Fasts() {
  const { addMetric, updateMetric, deleteMetric, setError } = useStore();
  const fasts = useFasts();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const dia = params.get('dia');
  const [editing, setEditing] = useState(() => (dia && !fasts.some((x) => x.end && dayKey(x.end) === dia) ? 'nuevo' : null)); // 'nuevo' | id
  const [busy, setBusy] = useState(false);

  async function run(fn) {
    setBusy(true);
    try { await fn(); setEditing(null); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const iso = (v) => new Date(v).toISOString();
  const done = fasts.filter((x) => x.end);
  const active = fasts.find((x) => !x.end);

  return (
    <div className="page formpage">
      <div className="formhead">
        <button type="button" className="iconbtn" aria-label="Volver" onClick={() => nav(-1)}><Icon name="close" /></button>
        <span className="formtitle">Ayunos</span>
        <span style={{ width: 44 }} />
      </div>

      <section className="card stack12">
        {editing === 'nuevo' ? (
          <>
            <span className="cardtitle row gap6"><Icon name="clock" size={18} className="fast-ic" />Cargar un ayuno pasado</span>
            <FastEditor initial={defaults(dia)} busy={busy} onCancel={() => setEditing(null)}
              onSave={(f) => run(() => addMetric('ayuno', f.target, { unit: 'h', measured_at: iso(f.start), source: 'manual', meta: { end: iso(f.end) } }))} />
          </>
        ) : (
          <button type="button" className="btn primary" onClick={() => setEditing('nuevo')}><Icon name="plus" size={18} />Cargar un ayuno de otro día</button>
        )}
        {active && <span className="muted small">Tenés un ayuno en curso desde {dayLabel(dayKey(active.start)).toLowerCase()} {timeLabel(active.start)}. Se maneja desde Hoy.</span>}
      </section>

      <section className="card flush">
        <div className="cardhead"><span className="cardtitle">Historial</span></div>
        {done.length === 0 && <p className="empty muted small">Todavía no hay ayunos terminados.</p>}
        {done.slice(0, 120).map((x) => (
          editing === x.id ? (
            <div key={x.id} className="exprow static col-stretch">
              <FastEditor busy={busy} initial={{ start: toLocalInput(new Date(x.start)), end: toLocalInput(new Date(x.end)), target: x.target }}
                onCancel={() => setEditing(null)}
                onSave={(f) => run(() => updateMetric(x.id, { value: f.target, measured_at: iso(f.start), meta: { ...x.meta, end: iso(f.end) } }))}
                onDelete={() => window.confirm('¿Borrar este ayuno?') && run(() => deleteMetric(x.id))} />
            </div>
          ) : (
            <button key={x.id} type="button" className="exprow fastrow" onClick={() => setEditing(x.id)}>
              <span className="col grow">
                <span>{dayLabel(dayKey(x.end), true)}</span>
                <span className="muted small">{dayKey(x.start) === dayKey(x.end) ? '' : dayLabel(dayKey(x.start)).toLowerCase() + ' '}{timeLabel(x.start)} → {timeLabel(x.end)} · {x.libre ? 'libre' : `objetivo ${x.target} h`}</span>
              </span>
              <span className={'amount' + (!x.libre && x.ms >= x.target * 3600e3 ? ' accent' : '')}>{horasMin(x.ms)}{!x.libre && x.ms >= x.target * 3600e3 ? ' ✓' : ''}</span>
              <Icon name="edit" size={16} className="muted" />
            </button>
          )
        ))}
      </section>
    </div>
  );
}

