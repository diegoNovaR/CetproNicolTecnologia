/// <reference lib="webworker" />

import { calcularReporte } from '../../../core/services/reporte-pagos.logic';
import { RespuestaWorker, SolicitudReporte } from '../../../core/models/reporte-pagos.models';

// Web Worker: corre en un hilo aparte, así que el cálculo no congela la interfaz.
addEventListener('message', ({ data }: MessageEvent<SolicitudReporte>) => {
  try {
    let ultimo = -1;
    const reporte = calcularReporte(data.pagos, data.totalObjetivo, (porcentaje) => {
      if (porcentaje === ultimo) return;
      ultimo = porcentaje;
      postMessage({ tipo: 'progreso', porcentaje } satisfies RespuestaWorker);
    });
    postMessage({ tipo: 'resultado', reporte } satisfies RespuestaWorker);
  } catch (e) {
    postMessage({ tipo: 'error', mensaje: e instanceof Error ? e.message : 'Error desconocido' } satisfies RespuestaWorker);
  }
});
