import type {
  BudgetItem,
  ConnectorType,
  InputChannelRow,
  MaterialCategory,
  MaterialItem,
  PortDef,
  SignalCategory,
  StageFlowProject,
} from '../types/stageflow';
import { validateAndNormalizeProjectBundle } from './projectMigrations';

export function calculateMaterialPending(neededQty: number, availableQty: number): number {
  const needed = Number.isFinite(neededQty) ? Math.max(0, neededQty) : 0;
  const available = Number.isFinite(availableQty) ? Math.max(0, availableQty) : 0;
  return Math.max(0, needed - available);
}

export interface BudgetTotals {
  subtotal: number;
  totalTax: number;
  grandTotal: number;
  byCategory: Record<string, { subtotal: number; tax: number; total: number }>;
}

export function calculateBudgetTotals(items: BudgetItem[]): BudgetTotals {
  let subtotal = 0;
  let totalTax = 0;
  const byCategory: Record<string, { subtotal: number; tax: number; total: number }> = {};

  for (const item of items) {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
    const rate = Number.isFinite(item.taxRate) ? Math.max(0, item.taxRate) : 0;
    const lineSub = qty * price;
    const lineTax = lineSub * (rate / 100);
    const lineTotal = lineSub + lineTax;

    subtotal += lineSub;
    totalTax += lineTax;

    if (!byCategory[item.category]) {
      byCategory[item.category] = { subtotal: 0, tax: 0, total: 0 };
    }
    byCategory[item.category].subtotal += lineSub;
    byCategory[item.category].tax += lineTax;
    byCategory[item.category].total += lineTotal;
  }

  return {
    subtotal: roundCurrency(subtotal),
    totalTax: roundCurrency(totalTax),
    grandTotal: roundCurrency(subtotal + totalTax),
    byCategory,
  };
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatEuroES(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export interface InputListValidationReport {
  duplicateChannels: string[];
  rowWarnings: Record<string, string[]>;
  incompleteCount: number;
  duplicateCount: number;
}

export function detectInputListIssues(rows: InputChannelRow[]): InputListValidationReport {
  const channelRows = rows.filter((r) => r.rowType !== 'section');
  const chCounts = new Map<string, number>();
  for (const row of channelRows) {
    const normalized = row.ch.trim().toLowerCase();
    if (normalized) {
      chCounts.set(normalized, (chCounts.get(normalized) ?? 0) + 1);
    }
  }

  const duplicateSet = new Set<string>();
  for (const [ch, count] of chCounts.entries()) {
    if (count > 1) duplicateSet.add(ch);
  }

  const rowWarnings: Record<string, string[]> = {};
  let incompleteCount = 0;

  for (const row of channelRows) {
    const warnings: string[] = [];
    const normCh = row.ch.trim().toLowerCase();
    if (!normCh) {
      warnings.push('Canal sin numerar');
    } else if (duplicateSet.has(normCh)) {
      warnings.push(`Canal duplicado (${row.ch.trim()})`);
    }

    if (!row.instrument.trim()) {
      warnings.push('Falta instrumento / fuente');
    }

    const hasMicOrDi = Boolean(row.micBrand.trim() || row.model.trim() || row.di.trim());
    if (!hasMicOrDi) {
      warnings.push('Sin micrófono ni caja DI asignada');
    }

    if (!row.connection.trim()) {
      warnings.push('Sin conexión / destino');
    }

    if (warnings.length > 0) {
      rowWarnings[row.id] = warnings;
      if (warnings.some((w) => !w.startsWith('Canal duplicado'))) {
        incompleteCount += 1;
      }
    }
  }

  return {
    duplicateChannels: Array.from(duplicateSet),
    rowWarnings,
    incompleteCount,
    duplicateCount: duplicateSet.size,
  };
}

export type PortCompatibilityStatus = 'compatible' | 'adapter' | 'incompatible';

export interface PortCompatibilityResult {
  compatible: boolean;
  status: PortCompatibilityStatus;
  severity: 'ok' | 'warning' | 'error';
  statusLabel: 'Compatible' | 'Requiere adaptador' | 'Incompatible';
  message: string;
}

const DIGITAL_PROTOCOLS = new Set<ConnectorType>(['Dante', 'AES50', 'AES/EBU', 'ADAT', 'USB']);
const ANALOG_BALANCED = new Set<ConnectorType>(['XLR', 'TRS']);
const ANALOG_UNBALANCED = new Set<ConnectorType>(['TS', 'RCA']);
const POWER_ONLY = new Set<ConnectorType>(['Alimentación eléctrica']);

export function checkPortCompatibility(
  sourcePort: PortDef | undefined,
  targetPort: PortDef | undefined
): PortCompatibilityResult {
  if (!sourcePort || !targetPort) {
    return {
      compatible: false,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: 'Puerto de origen o destino no encontrado en el bloque.',
    };
  }

  if (sourcePort.direction === 'in' && targetPort.direction === 'in') {
    return {
      compatible: false,
      status: 'incompatible',
      severity: 'error',
      statusLabel: 'Incompatible',
      message: `Incompatibilidad de dirección: ambos puertos (${sourcePort.name} y ${targetPort.name}) son entradas (IN).`,
    };
  }

  if (sourcePort.direction === 'out' && targetPort.direction === 'out') {
    return {
      compatible: false,
      status: 'incompatible',
      severity: 'error',
      statusLabel: 'Incompatible',
      message: `Incompatibilidad de dirección: ambos puertos (${sourcePort.name} y ${targetPort.name}) son salidas (OUT).`,
    };
  }

  const sType = sourcePort.connectorType;
  const tType = targetPort.connectorType;

  if (sType === 'Personalizado' || tType === 'Personalizado') {
    return {
      compatible: true,
      status: 'compatible',
      severity: 'ok',
      statusLabel: 'Compatible',
      message: 'Conexión personalizada.',
    };
  }

  if (POWER_ONLY.has(sType) !== POWER_ONLY.has(tType)) {
    return {
      compatible: false,
      status: 'incompatible',
      severity: 'error',
      statusLabel: 'Incompatible',
      message: `Peligro / Incompatibilidad crítica: no se puede conectar ${sType} con ${tType}.`,
    };
  }

  if ((sType === 'Speakon') !== (tType === 'Speakon')) {
    return {
      compatible: false,
      status: 'incompatible',
      severity: 'error',
      statusLabel: 'Incompatible',
      message: `Incompatibilidad de señal de potencia: Speakon no es compatible con ${sType === 'Speakon' ? tType : sType}.`,
    };
  }

  if (sType === tType) {
    return {
      compatible: true,
      status: 'compatible',
      severity: 'ok',
      statusLabel: 'Compatible',
      message: `Conexión directa ${sType}.`,
    };
  }

  // Dante <-> Ethernet is standard Gigabit transport
  if (
    (sType === 'Dante' && tType === 'Ethernet') ||
    (sType === 'Ethernet' && tType === 'Dante')
  ) {
    return {
      compatible: true,
      status: 'compatible',
      severity: 'ok',
      statusLabel: 'Compatible',
      message: 'Compatible mediante red Gigabit Ethernet (Dante).',
    };
  }

  // Network / Dante <-> Fiber requires media converter / SFP
  if (
    ((sType === 'Ethernet' || sType === 'Dante') && tType === 'Fibra óptica') ||
    (sType === 'Fibra óptica' && (tType === 'Ethernet' || tType === 'Dante'))
  ) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `${sType} → ${tType}: requiere conversor de medios / módulo SFP.`,
    };
  }

  // DMX <-> Ethernet (Art-Net / sACN node)
  if (
    (sType === 'DMX' && tType === 'Ethernet') ||
    (sType === 'Ethernet' && tType === 'DMX')
  ) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `${sType} ↔ ${tType}: requiere nodo Art-Net / sACN.`,
    };
  }

  // MIDI <-> USB
  if (
    (sType === 'MIDI' && tType === 'USB') ||
    (sType === 'USB' && tType === 'MIDI')
  ) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `${sType} ↔ ${tType}: requiere interfaz USB-MIDI.`,
    };
  }

  // Balanced analog <-> Balanced analog (XLR <-> TRS)
  if (ANALOG_BALANCED.has(sType) && ANALOG_BALANCED.has(tType)) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `Analógico balanceado (${sType} → ${tType}): requiere cable o adaptador XLR/TRS.`,
    };
  }

  // Analog balanced <-> unbalanced (needs DI / transformer / impedance consideration)
  if (
    (ANALOG_BALANCED.has(sType) && ANALOG_UNBALANCED.has(tType)) ||
    (ANALOG_UNBALANCED.has(sType) && ANALOG_BALANCED.has(tType))
  ) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `Balanceado vs no balanceado (${sType} → ${tType}): recomienda caja DI o adaptador de impedancia.`,
    };
  }

  // Unbalanced <-> unbalanced (TS <-> RCA)
  if (ANALOG_UNBALANCED.has(sType) && ANALOG_UNBALANCED.has(tType)) {
    return {
      compatible: true,
      status: 'adapter',
      severity: 'warning',
      statusLabel: 'Requiere adaptador',
      message: `Analógico no balanceado (${sType} → ${tType}): requiere adaptador RCA/Jack TS.`,
    };
  }

  // Distinct digital audio protocols without format converter -> incompatible
  if (DIGITAL_PROTOCOLS.has(sType) && DIGITAL_PROTOCOLS.has(tType)) {
    return {
      compatible: false,
      status: 'incompatible',
      severity: 'error',
      statusLabel: 'Incompatible',
      message: `Protocolos digitales incompatibles (${sType} vs ${tType}): requiere conversor de formato dedicado.`,
    };
  }

  return {
    compatible: false,
    status: 'incompatible',
    severity: 'error',
    statusLabel: 'Incompatible',
    message: `Conectores incompatibles (${sType} → ${tType}): señales eléctrica o protocolariamente distintas.`,
  };
}

export function inferSignalCategory(connector: ConnectorType): SignalCategory {
  switch (connector) {
    case 'XLR':
      return 'audio-mic';
    case 'TRS':
    case 'TS':
    case 'RCA':
      return 'audio-line';
    case 'Speakon':
      return 'audio-speaker';
    case 'Dante':
    case 'AES50':
    case 'AES/EBU':
    case 'ADAT':
      return 'digital-audio';
    case 'Ethernet':
    case 'Fibra óptica':
      return 'network';
    case 'DMX':
    case 'MIDI':
    case 'USB':
      return 'control';
    case 'Alimentación eléctrica':
      return 'power';
    default:
      return 'custom';
  }
}

export function calculateAutoMaterialNeeds(project: StageFlowProject): MaterialItem[] {
  const needsMap = new Map<string, { category: MaterialCategory; name: string; model: string; qty: number; source: string }>();

  const addNeed = (category: MaterialCategory, name: string, model: string, qty: number, source: string) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const key = `${category}::${cleanName.toLowerCase()}::${model.trim().toLowerCase()}`;
    const existing = needsMap.get(key);
    if (existing) {
      existing.qty += qty;
    } else {
      needsMap.set(key, { category, name: cleanName, model: model.trim(), qty, source });
    }
  };

  for (const row of project.inputList) {
    if (row.rowType === 'section') continue;
    const micLabel = [row.micBrand, row.model].filter((s) => s.trim()).join(' ');
    if (micLabel) {
      addNeed('Microfonía', micLabel, row.micType || '', 1, 'Input List');
    }
    if (row.di.trim() && row.di.trim().toLowerCase() !== 'no' && row.di.trim() !== '-') {
      addNeed('DI', `Caja DI (${row.di.trim()})`, '', 1, 'Input List');
    }
    if (row.stand.trim() && row.stand.trim().toLowerCase() !== 'no' && row.stand.trim() !== '-') {
      addNeed('Pies de micrófono', row.stand.trim(), '', 1, 'Input List');
    }
    if (row.connection.trim()) {
      addNeed('Cables', `Cable señal (${row.connection.trim()})`, '', 1, 'Input List');
    }
  }

  for (const shape of project.stagePlot.shapes) {
    if (shape.kind === 'equipment' || shape.kind === 'block') {
      if (shape.symbol === 'wedge') {
        addNeed('Monitores', shape.name || 'Monitor de suelo', '', 1, 'Stage Plot');
      } else if (shape.symbol === 'pa') {
        addNeed('Altavoces', shape.name || 'Sistema PA', '', 1, 'Stage Plot');
      } else if (shape.symbol === 'sub') {
        addNeed('Subgraves', shape.name || 'Subgrave', '', 1, 'Stage Plot');
      } else if (shape.symbol === 'stagebox') {
        addNeed('Mesas', shape.name || 'Stagebox', '', 1, 'Stage Plot');
      } else if (shape.symbol === 'power') {
        addNeed('Electricidad', shape.name || 'Toma / Cuadro eléctrico', '', 1, 'Stage Plot');
      }
    }
  }

  for (const conn of project.stagePlot.connections) {
    addNeed('Cables', `Cable Stage Plot (${conn.cableType || 'XLR'})`, '', 1, 'Stage Plot');
  }

  for (const diag of project.diagrams) {
    for (const edge of diag.edges) {
      const len = edge.data?.lengthMeters ? `${edge.data.lengthMeters}m` : '';
      addNeed('Cables', `Cable ${edge.data?.cableType || 'XLR'}`, len, 1, `Diagrama: ${diag.name}`);
    }
  }

  const results: MaterialItem[] = [];
  let idx = 1;
  for (const entry of needsMap.values()) {
    results.push({
      id: `auto-mat-${idx++}-${entry.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
      category: entry.category,
      name: entry.name,
      model: entry.model,
      neededQty: entry.qty,
      availableQty: 0,
      supplier: '',
      unitPrice: 0,
      ownership: 'own',
      status: 'Pendiente',
      notes: `Calculado desde ${entry.source}`,
      autoSourceTag: entry.source,
    });
  }
  return results;
}

export function nextAvailableChannel(rows: InputChannelRow[]): string {
  let max = 0;
  for (const row of rows) {
    if (row.rowType === 'section') continue;
    const parsed = parseInt(row.ch, 10);
    if (!Number.isNaN(parsed) && parsed > max) {
      max = parsed;
    }
  }
  return String(max + 1);
}

export function validateProjectBundle(raw: unknown): { valid: boolean; error?: string; project?: StageFlowProject } {
  return validateAndNormalizeProjectBundle(raw);
}
