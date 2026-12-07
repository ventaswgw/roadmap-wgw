import { SignatureDayChecklist, SignatureOperation } from '../types/roadmap';

export interface SignatureChecklistItemDef {
  id: string;
  label: string;
  choiceField?: 'requiresCert' | 'certResponsible' | 'sealingWithWgw';
}

export interface SignatureChecklistSectionDef {
  id: string;
  number: number;
  title: string;
  items: SignatureChecklistItemDef[];
}

export const SIGNATURE_CHECKLIST_SECTIONS: SignatureChecklistSectionDef[] = [
  {
    id: 'sec-1',
    number: 1,
    title: 'DATOS Y DOCUMENTACIÓN DEL COMPRADOR',
    items: [
      { id: 's1_1', label: 'Datos personales del comprador correctos.' },
      { id: 's1_2', label: 'DNI verificado y vigente.' },
      { id: 's1_3', label: 'Estado civil y régimen patrimonial confirmados.' },
      { id: 's1_4', label: 'Datos del cónyuge, si corresponde.' },
      { id: 's1_5', label: 'Documentación original disponible.' },
      { id: 's1_6', label: 'Cantidad de copias necesarias.' },
      { id: 's1_7', label: 'Poderes o autorizaciones especiales disponibles, si corresponde.' },
    ],
  },
  {
    id: 'sec-2',
    number: 2,
    title: 'FIRMANTES Y ASISTENCIA',
    items: [
      { id: 's2_1', label: 'Cantidad total de firmantes confirmada.' },
      { id: 's2_2', label: 'Identidad de todos los firmantes verificada.' },
      { id: 's2_3', label: 'Identificación de titulares, cotitulares, cónyuges o apoderados.' },
      { id: 's2_4', label: 'Asistencia confirmada de cada firmante.' },
      { id: 's2_5', label: 'Poder correspondiente disponible y revisado, si corresponde.' },
    ],
  },
  {
    id: 'sec-3',
    number: 3,
    title: 'COORDINACIÓN DE LA FIRMA',
    items: [
      { id: 's3_1', label: 'Día de firma confirmado.' },
      { id: 's3_2', label: 'Horario confirmado.' },
      { id: 's3_3', label: 'Lugar de firma confirmado.' },
      { id: 's3_4', label: 'Asistencia del comprador confirmada.' },
      { id: 's3_5', label: 'Persona responsable de recibir al cliente confirmada.' },
    ],
  },
  {
    id: 'sec-4',
    number: 4,
    title: 'CERTIFICACIÓN Y SELLADO',
    items: [
      {
        id: 's4_1',
        label: '¿Se requiere certificación de firmas?',
        choiceField: 'requiresCert',
      },
      {
        id: 's4_2',
        label: '¿Quién se encarga de certificar?',
        choiceField: 'certResponsible',
      },
      { id: 's4_3', label: 'Lugar donde se realizará la certificación confirmado.' },
      { id: 's4_4', label: 'Fecha y horario de certificación confirmados.' },
      {
        id: 's4_5',
        label: '¿Se realizará el sellado con WGW?',
        choiceField: 'sealingWithWgw',
      },
      { id: 's4_6', label: 'Responsable del sellado identificado.' },
    ],
  },
  {
    id: 'sec-5',
    number: 5,
    title: 'DOCUMENTACIÓN CONTRACTUAL',
    items: [
      { id: 's5_1', label: 'Documento definitivo revisado y aprobado.' },
      { id: 's5_2', label: 'Datos del proyecto y unidad correctos.' },
      { id: 's5_3', label: 'Condiciones económicas verificadas.' },
      { id: 's5_4', label: 'Anexos correspondientes preparados.' },
      { id: 's5_5', label: 'Cantidad de ejemplares originales confirmada.' },
      {
        id: 's5_6',
        label: 'Distribución de ejemplares definida (comprador / WGW / escribanía).',
      },
      { id: 's5_7', label: 'Cantidad de copias necesarias confirmada.' },
      { id: 's5_8', label: 'Croquis de planos preparado.' },
      { id: 's5_9', label: 'Documentación impresa y ordenada.' },
    ],
  },
  {
    id: 'sec-6',
    number: 6,
    title: 'ASPECTOS ECONÓMICOS',
    items: [
      { id: 's6_1', label: 'Anticipo o pago inicial confirmado.' },
      { id: 's6_2', label: 'Medio de pago acordado.' },
      { id: 's6_3', label: 'Comprobante de pago disponible, si corresponde.' },
      { id: 's6_4', label: 'Saldo y financiación coincidentes con el documento.' },
      { id: 's6_5', label: 'Instrucciones de pago comunicadas al cliente.' },
    ],
  },
  {
    id: 'sec-7',
    number: 7,
    title: 'PREPARACIÓN DE LA REUNIÓN',
    items: [
      { id: 's7_1', label: 'Sala o espacio de firma preparado.' },
      { id: 's7_2', label: 'Lapiceras disponibles.' },
      { id: 's7_3', label: 'Documentación organizada para la firma.' },
      { id: 's7_4', label: 'Croquis de planos impreso.' },
      { id: 's7_5', label: 'Regalito para el cliente preparado.' },
      { id: 's7_6', label: 'Café, agua u otra atención para recibirlo.' },
    ],
  },
  {
    id: 'sec-8',
    number: 8,
    title: 'SEGUIMIENTO POSTERIOR A LA FIRMA',
    items: [
      { id: 's8_1', label: 'Responsable de recibir la documentación firmada asignado.' },
      { id: 's8_2', label: 'Documentación firmada por todas las partes.' },
      { id: 's8_3', label: 'Escaneo y archivo digital de la documentación.' },
      { id: 's8_4', label: 'Distribución y resguardo de ejemplares originales.' },
      { id: 's8_5', label: 'Actualización del registro de operaciones comerciales.' },
      { id: 's8_6', label: 'Comunicación de bienvenida al cliente.' },
      { id: 's8_7', label: 'Traspaso de información al área de Postventa.' },
    ],
  },
];

export const ALL_CHECKLIST_ITEM_IDS: string[] = SIGNATURE_CHECKLIST_SECTIONS.flatMap((s) =>
  s.items.map((it) => it.id)
);

export const TOTAL_SIGNATURE_CHECKLIST_ITEMS = ALL_CHECKLIST_ITEM_IDS.length;

export function createInitialSignatureDayChecklist(
  op: SignatureOperation
): SignatureDayChecklist {
  const existing = op.dayChecklist;
  const checkedItems: Record<string, boolean> = {};
  for (const id of ALL_CHECKLIST_ITEM_IDS) {
    checkedItems[id] = Boolean(existing?.checkedItems?.[id]);
  }
  return {
    broker: existing?.broker ?? op.commercialResponsible ?? null,
    signTime: existing?.signTime ?? null,
    signLocation: existing?.signLocation ?? null,
    wgwResponsible: existing?.wgwResponsible ?? 'Lu',
    requiresCert: existing?.requiresCert ?? '',
    certResponsible: existing?.certResponsible ?? '',
    sealingWithWgw: existing?.sealingWithWgw ?? '',
    checkedItems,
    observations: existing?.observations ?? '',
    finalStatus: existing?.finalStatus ?? 'Pendiente',
    reviewDate: existing?.reviewDate ?? null,
    updatedBy: existing?.updatedBy ?? null,
    updatedAt: existing?.updatedAt ?? null,
  };
}

export function getSignatureChecklistStats(op: SignatureOperation): {
  checkedCount: number;
  totalCount: number;
  preSignCheckedCount: number;
  preSignTotalCount: number;
  finalStatus: 'Pendiente' | 'Completo';
} {
  const checkedMap = op.dayChecklist?.checkedItems ?? {};
  let checkedCount = 0;
  let preSignCheckedCount = 0;
  let preSignTotalCount = 0;

  for (const sec of SIGNATURE_CHECKLIST_SECTIONS) {
    for (const item of sec.items) {
      const done = Boolean(checkedMap[item.id]);
      if (done) checkedCount += 1;
      if (sec.number <= 7) {
        preSignTotalCount += 1;
        if (done) preSignCheckedCount += 1;
      }
    }
  }

  return {
    checkedCount,
    totalCount: TOTAL_SIGNATURE_CHECKLIST_ITEMS,
    preSignCheckedCount,
    preSignTotalCount,
    finalStatus: op.dayChecklist?.finalStatus ?? 'Pendiente',
  };
}
