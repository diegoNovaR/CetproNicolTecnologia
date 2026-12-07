import { PagoResumen } from '../models/matricula.models';
import { DeudorResumen, FilaAgrupada, ReportePagos } from '../models/reporte-pagos.models';

/**
 * Cálculo del reporte de recaudación. Es una función pura (sin Angular ni DOM) para poder
 * ejecutarse dentro del Web Worker y, como respaldo, en el hilo principal.
 */
export function calcularReporte(
  pagos: PagoResumen[],
  totalObjetivo: number | undefined,
  alProgreso: (porcentaje: number) => void
): ReportePagos {
  const inicio = performance.now();

  const porCurso = new Map<string, FilaAgrupada>();
  const porPeriodo = new Map<string, FilaAgrupada>();
  const porEstudiante = new Map<string, DeudorResumen>();
  let recaudado = 0;
  let porCobrar = 0;
  let total = 0;

  const acumular = (mapa: Map<string, FilaAgrupada>, clave: string, pago: PagoResumen): void => {
    let fila = mapa.get(clave);
    if (!fila) {
      fila = { clave, cantidad: 0, recaudado: 0, porCobrar: 0 };
      mapa.set(clave, fila);
    }
    fila.cantidad++;
    if (pago.estado === 'aprobado') fila.recaudado += pago.monto;
    else fila.porCobrar += pago.monto;
  };

  const base = pagos.length;
  // Prueba de carga: se recorren los pagos reales tantas veces como haga falta hasta llegar al objetivo.
  const repeticiones = base > 0 && totalObjetivo && totalObjetivo > base ? Math.ceil(totalObjetivo / base) : 1;
  const totalAProcesar = base * repeticiones;
  const paso = Math.max(1, Math.floor(totalAProcesar / 50));

  for (let r = 0; r < repeticiones; r++) {
    for (let i = 0; i < base; i++) {
      const pago = pagos[i];
      acumular(porCurso, pago.cursoNombre, pago);
      acumular(porPeriodo, pago.periodo, pago);

      if (pago.estado === 'aprobado') {
        recaudado += pago.monto;
      } else {
        porCobrar += pago.monto;
        const deudor = porEstudiante.get(pago.usuarioNombreCompleto) ?? {
          estudiante: pago.usuarioNombreCompleto,
          cuotasPendientes: 0,
          deuda: 0
        };
        deudor.cuotasPendientes++;
        deudor.deuda += pago.monto;
        porEstudiante.set(pago.usuarioNombreCompleto, deudor);
      }

      total++;
      if (total % paso === 0) alProgreso(Math.round((total / totalAProcesar) * 100));
    }
  }

  const redondear = (n: number) => Math.round(n * 100) / 100;
  const ordenar = (filas: FilaAgrupada[]) =>
    filas
      .map((f) => ({ ...f, recaudado: redondear(f.recaudado), porCobrar: redondear(f.porCobrar) }))
      .sort((a, b) => a.clave.localeCompare(b.clave));

  const topDeudores = [...porEstudiante.values()]
    .map((d) => ({ ...d, deuda: redondear(d.deuda) }))
    .sort((a, b) => b.deuda - a.deuda)
    .slice(0, 5);

  alProgreso(100);

  return {
    totalPagos: total,
    recaudado: redondear(recaudado),
    porCobrar: redondear(porCobrar),
    porCurso: ordenar([...porCurso.values()]),
    porPeriodo: ordenar([...porPeriodo.values()]),
    topDeudores,
    csv: construirCsv(pagos),
    duracionMs: Math.round(performance.now() - inicio)
  };
}

/** CSV con los pagos reales (con BOM para que Excel respete las tildes). */
function construirCsv(pagos: PagoResumen[]): string {
  const celda = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const filas = pagos.map((p) =>
    [p.usuarioNombreCompleto, p.cursoNombre, p.numeroCuota === 0 ? 'Matrícula' : `Cuota ${p.numeroCuota}`, p.periodo, p.monto, p.estado]
      .map(celda)
      .join(',')
  );
  return '﻿' + ['Estudiante,Curso,Cuota,Periodo,Monto,Estado', ...filas].join('\n');
}
