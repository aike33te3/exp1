import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Plus, Table2, Trash2 } from 'lucide-react';
import { createUid } from '../data/templates';
import type { ScheduleEvent, SchedulePhase, StageFlowProject, TaskStatus, UILanguage } from '../types/stageflow';

const PHASES: SchedulePhase[] = ['Montaje', 'Pruebas de sonido', 'Apertura', 'Actuación', 'Desmontaje', 'Otro'];

function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
}

interface ScheduleViewProps {
  project: StageFlowProject;
  lang: UILanguage;
  onUpdateProject: (next: StageFlowProject) => void;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({ project, lang, onUpdateProject }) => {
  const [viewMode, setViewMode] = useState<'table' | 'timeline' | 'calendar'>('table');
  const ca = lang === 'ca';
  const events = project.schedule;

  const setEvents = (next: ScheduleEvent[]) => {
    onUpdateProject({ ...project, schedule: next });
  };

  const addEvent = () => {
    const newEv: ScheduleEvent = {
      id: createUid('ev'),
      date: project.metadata.date || new Date().toISOString().slice(0, 10),
      startTime: '16:00',
      endTime: '17:30',
      phase: 'Montaje',
      title: 'Nueva actividad técnica',
      responsible: '',
      crew: '',
      status: 'Pendiente',
      incidents: '',
      notes: '',
    };
    setEvents([...events, newEv]);
  };

  const updateEvent = <K extends keyof ScheduleEvent>(id: string, key: K, val: ScheduleEvent[K]) => {
    setEvents(events.map((ev) => (ev.id === id ? { ...ev, [key]: val } : ev)));
  };

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)),
    [events]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, ScheduleEvent[]>();
    for (const ev of sortedEvents) {
      const d = ev.date || 'Sin fecha';
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(ev);
    }
    return Array.from(map.entries());
  }, [sortedEvents]);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-neutral-100 dark:bg-[#141619]">
      <div className="border-b border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={addEvent}
            className="flex items-center gap-1 rounded bg-amber-600 hover:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" /> {ca ? 'Afegir franja horària' : 'Añadir franja / tarea'}
          </button>
          <span className="text-xs text-neutral-500 tabular-nums">{events.length} actividades</span>
        </div>

        <div className="flex items-center rounded border border-neutral-300 dark:border-neutral-700 overflow-hidden text-xs">
          {[
            { id: 'table', label: 'Tabla', icon: <Table2 className="w-3.5 h-3.5" /> },
            { id: 'timeline', label: 'Cronograma', icon: <Clock className="w-3.5 h-3.5" /> },
            { id: 'calendar', label: 'Calendario', icon: <Calendar className="w-3.5 h-3.5" /> },
          ].map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setViewMode(v.id as 'table' | 'timeline' | 'calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 font-medium ${
                viewMode === v.id ? 'bg-amber-600 text-white' : 'text-neutral-500 hover:text-neutral-200'
              }`}
            >
              {v.icon}
              <span>{v.label}</span>
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'table' && (
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-neutral-200 dark:bg-[#1e2229] text-neutral-700 dark:text-neutral-300 border-b border-neutral-300 dark:border-neutral-700 text-left">
              <tr>
                <th className="px-2.5 py-2 w-32">Fecha</th>
                <th className="px-2.5 py-2 w-24">Inicio</th>
                <th className="px-2.5 py-2 w-24">Fin</th>
                <th className="px-2.5 py-2 w-36">Fase</th>
                <th className="px-2.5 py-2">Tarea / Actividad</th>
                <th className="px-2.5 py-2">Responsable</th>
                <th className="px-2.5 py-2">Personal</th>
                <th className="px-2.5 py-2 w-32">Estado</th>
                <th className="px-2.5 py-2">Incidencias / Notas</th>
                <th className="px-2.5 py-2 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {sortedEvents.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-neutral-500">
                    No hay actividades programadas. Añade montaje, pruebas de sonido, apertura, actuación y desmontaje.
                  </td>
                </tr>
              ) : (
                sortedEvents.map((ev) => (
                  <tr key={ev.id} className="border-b border-neutral-200 dark:border-[#232730] hover:bg-neutral-200/40 dark:hover:bg-[#1d2128]">
                    <td className="px-2 py-1">
                      <input
                        type="date"
                        value={ev.date}
                        onChange={(e) => updateEvent(ev.id, 'date', e.target.value)}
                        className="w-full bg-transparent font-mono px-1 py-1"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="time"
                        value={ev.startTime}
                        onChange={(e) => updateEvent(ev.id, 'startTime', e.target.value)}
                        className="w-full bg-transparent font-mono px-1 py-1"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="time"
                        value={ev.endTime}
                        onChange={(e) => updateEvent(ev.id, 'endTime', e.target.value)}
                        className="w-full bg-transparent font-mono px-1 py-1"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <select
                        value={ev.phase}
                        onChange={(e) => updateEvent(ev.id, 'phase', e.target.value as SchedulePhase)}
                        className="w-full rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        {PHASES.map((p) => (
                          <option key={p} value={p} className="bg-[#1a1d23]">{p}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={ev.title}
                        onChange={(e) => updateEvent(ev.id, 'title', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={ev.responsible}
                        onChange={(e) => updateEvent(ev.id, 'responsible', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={ev.crew}
                        onChange={(e) => updateEvent(ev.id, 'crew', e.target.value)}
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1">
                      <select
                        value={ev.status}
                        onChange={(e) => updateEvent(ev.id, 'status', e.target.value as TaskStatus)}
                        className="w-full rounded border border-neutral-700/60 bg-transparent px-1.5 py-1"
                      >
                        <option value="Pendiente" className="bg-[#1a1d23]">Pendiente</option>
                        <option value="En curso" className="bg-[#1a1d23]">En curso</option>
                        <option value="Completado" className="bg-[#1a1d23]">Completado</option>
                        <option value="Incidencia" className="bg-[#1a1d23]">Incidencia</option>
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        type="text"
                        value={ev.incidents}
                        onChange={(e) => updateEvent(ev.id, 'incidents', e.target.value)}
                        placeholder="Incidencias..."
                        className="w-full bg-transparent px-1 py-1 focus:outline-none focus:bg-amber-500/10"
                      />
                    </td>
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => setEvents(events.filter((e) => e.id !== ev.id))}
                        className="p-1 text-red-400 hover:bg-red-500/15 rounded"
                        aria-label="Eliminar actividad"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {viewMode === 'timeline' && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          <div className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-neutral-500 font-mono">
              <span>08:00</span><span>12:00</span><span>16:00</span><span>20:00</span><span>24:00</span>
            </div>
            {sortedEvents.map((ev) => {
              const startMin = Math.max(480, timeToMinutes(ev.startTime));
              const endMin = Math.max(startMin + 30, timeToMinutes(ev.endTime));
              const leftPct = Math.min(92, ((startMin - 480) / 960) * 100);
              const widthPct = Math.max(6, Math.min(100 - leftPct, ((endMin - startMin) / 960) * 100));
              return (
                <div key={ev.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {ev.phase} · {ev.title}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                      {ev.startTime}–{ev.endTime} ({ev.responsible || 'Sin asignar'})
                    </span>
                  </div>
                  <div className="h-6 w-full rounded bg-neutral-200 dark:bg-[#141619] relative overflow-hidden">
                    <div
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      className={`absolute top-1 bottom-1 rounded px-2 flex items-center text-[10px] font-medium text-white truncate ${
                        ev.status === 'Incidencia'
                          ? 'bg-red-600'
                          : ev.status === 'Completado'
                          ? 'bg-teal-600'
                          : 'bg-amber-600'
                      }`}
                    >
                      {ev.title}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'calendar' && (
        <div className="flex-1 overflow-auto p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 content-start">
          {groupedByDate.map(([dateKey, dayEvents]) => (
            <div
              key={dateKey}
              className="rounded-lg border border-neutral-200 dark:border-[#2a2f38] bg-white dark:bg-[#1a1d23] p-4 space-y-2.5"
            >
              <div className="text-sm font-semibold font-mono text-amber-400 border-b border-neutral-200 dark:border-neutral-800 pb-2">
                {dateKey}
              </div>
              {dayEvents.map((ev) => (
                <div key={ev.id} className="rounded border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141619] p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-teal-400 tabular-nums">{ev.startTime}–{ev.endTime}</span>
                    <span className="text-[11px] text-neutral-500">{ev.phase}</span>
                  </div>
                  <div className="font-semibold text-neutral-900 dark:text-neutral-100">{ev.title}</div>
                  {ev.responsible && <div className="text-[11px] text-neutral-400">Resp: {ev.responsible}</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
