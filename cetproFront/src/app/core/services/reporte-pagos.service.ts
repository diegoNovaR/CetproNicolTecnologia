import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PagoResumen } from '../models/matricula.models';
import { ReportePagos, RespuestaWorker } from '../models/reporte-pagos.models';
import { calcularReporte } from './reporte-pagos.logic';

export type EventoReporte = { tipo: 'progreso'; porcentaje: number } | { tipo: 'resultado'; reporte: ReportePagos };

/** Calcula el reporte de pagos en un Web Worker; si el navegador no soporta workers, cae al hilo principal. */
@Injectable({ providedIn: 'root' })
export class ReportePagosService {
  readonly soportaWorker = typeof Worker !== 'undefined';

  generar(pagos: PagoResumen[], totalObjetivo?: number): Observable<EventoReporte> {
    return new Observable<EventoReporte>((observer) => {
      if (!this.soportaWorker) {
        const reporte = calcularReporte(pagos, totalObjetivo, () => {});
        observer.next({ tipo: 'resultado', reporte });
        observer.complete();
        return;
      }

      const worker = new Worker(new URL('../../features/admin/pagos/reporte.worker', import.meta.url), { type: 'module' });

      worker.onmessage = ({ data }: MessageEvent<RespuestaWorker>) => {
        if (data.tipo === 'error') {
          observer.error(new Error(data.mensaje));
        } else if (data.tipo === 'progreso') {
          observer.next(data);
        } else {
          observer.next(data);
          observer.complete();
        }
      };
      worker.onerror = (e) => observer.error(new Error(e.message || 'Falló el Web Worker'));

      worker.postMessage({ pagos, totalObjetivo });

      // Al desuscribirse (o terminar) se libera el hilo.
      return () => worker.terminate();
    });
  }
}
