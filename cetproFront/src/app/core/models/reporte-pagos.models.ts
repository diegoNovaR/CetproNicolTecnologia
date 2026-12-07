import { PagoResumen } from './matricula.models';

/** Mensaje que la página envía al Web Worker. */
export interface SolicitudReporte {
  pagos: PagoResumen[];
  /** Si es > 1, el worker replica los pagos hasta alcanzar ese total (prueba de carga). */
  totalObjetivo?: number;
}

export interface FilaAgrupada {
  clave: string;
  cantidad: number;
  recaudado: number;
  porCobrar: number;
}

export interface DeudorResumen {
  estudiante: string;
  cuotasPendientes: number;
  deuda: number;
}

export interface ReportePagos {
  totalPagos: number;
  recaudado: number;
  porCobrar: number;
  porCurso: FilaAgrupada[];
  porPeriodo: FilaAgrupada[];
  topDeudores: DeudorResumen[];
  /** Contenido listo para descargar (solo con los pagos reales, no con los replicados). */
  csv: string;
  /** Milisegundos que tardó el cálculo dentro del worker (o del hilo principal en el respaldo). */
  duracionMs: number;
}

/** Mensajes que el worker devuelve a la página. */
export type RespuestaWorker =
  | { tipo: 'progreso'; porcentaje: number }
  | { tipo: 'resultado'; reporte: ReportePagos }
  | { tipo: 'error'; mensaje: string };
