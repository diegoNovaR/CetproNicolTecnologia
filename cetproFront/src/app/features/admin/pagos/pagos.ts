import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PagosService } from '../../../core/services/pagos.service';
import { NotificacionesService } from '../../../core/services/notificaciones.service';
import { PagoResumen } from '../../../core/models/matricula.models';
import { ReportePagos } from '../../../core/models/reporte-pagos.models';
import { ReportePagosService } from '../../../core/services/reporte-pagos.service';
import { calcularReporte } from '../../../core/services/reporte-pagos.logic';

/** Total de pagos que se procesan en la prueba de carga. */
const TOTAL_PRUEBA_CARGA = 30_000_000;

@Component({
  selector: 'app-pagos',
  standalone: true,
  imports: [
    FormsModule,
    MatTableModule,
    MatChipsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    DecimalPipe
  ],
  templateUrl: './pagos.html',
  styleUrl: './pagos.css'
})
export class Pagos implements OnInit {
  private readonly pagosService = inject(PagosService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly notificaciones = inject(NotificacionesService);
  private readonly reporteService = inject(ReportePagosService);

  constructor() {
    this.notificaciones.nuevaMatricula$.pipe(takeUntilDestroyed()).subscribe(() => this.cargar());

    // "Latido": sigue contando mientras la interfaz responde. Si el hilo principal se bloquea, se detiene.
    const intervalo = setInterval(() => this.latido.update((n) => n + 1), 100);
    inject(DestroyRef).onDestroy(() => clearInterval(intervalo));
  }

  // --- Reporte de recaudación (Web Worker) ---
  readonly latido = signal(0);
  readonly generando = signal(false);
  readonly progreso = signal(0);
  readonly modoReporte = signal<'' | 'worker' | 'hilo-principal'>('');
  readonly reporte = signal<ReportePagos | null>(null);
  readonly totalPrueba = TOTAL_PRUEBA_CARGA;
  readonly soportaWorker = this.reporteService.soportaWorker;

  readonly columnas = ['estudiante', 'curso', 'cuota', 'periodo', 'monto', 'estado', 'acciones'];
  readonly cargando = signal(true);
  readonly aprobandoId = signal<string | null>(null);
  readonly pagos = signal<PagoResumen[]>([]);
  readonly filtroEstado = signal<'' | 'pendiente' | 'aprobado'>('pendiente');

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.pagosService.getAll(this.filtroEstado() || undefined).subscribe({
      next: (data) => {
        this.pagos.set(data);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false)
    });
  }

  onFiltroChange(estado: '' | 'pendiente' | 'aprobado'): void {
    this.filtroEstado.set(estado);
    this.cargar();
  }

  aprobar(pago: PagoResumen): void {
    this.aprobandoId.set(pago.id);

    this.pagosService.aprobar(pago.id).subscribe({
      next: () => {
        this.aprobandoId.set(null);
        this.snackBar.open(
          `Pago aprobado. El pago y la matrícula de ${pago.usuarioNombreCompleto} cambiaron de estado.`,
          'Cerrar',
          { duration: 4000 }
        );
        this.cargar();
      },
      error: (err) => {
        this.aprobandoId.set(null);
        this.snackBar.open(err?.error?.message ?? 'Error al aprobar el pago', 'Cerrar', { duration: 3000 });
      }
    });
  }

  /** Reporte con los pagos reales (sin filtro de estado). El cálculo corre en un Web Worker. */
  generarReporte(totalObjetivo?: number): void {
    this.iniciarReporte('worker');

    this.pagosService.getAll().subscribe({
      next: (todos) => {
        this.reporteService.generar(todos, totalObjetivo).subscribe({
          next: (evento) => {
            if (evento.tipo === 'progreso') this.progreso.set(evento.porcentaje);
            else this.terminarReporte(evento.reporte);
          },
          error: (e: Error) => this.falloReporte(e.message)
        });
      },
      error: () => this.falloReporte('No se pudieron cargar los pagos')
    });
  }

  /** Mismo cálculo, pero en el hilo principal: sirve para comparar, la interfaz se congela. */
  generarEnHiloPrincipal(totalObjetivo: number): void {
    this.iniciarReporte('hilo-principal');

    this.pagosService.getAll().subscribe({
      next: (todos) => {
        // Se cede un instante al navegador para que pinte el estado "generando" antes de bloquearlo.
        setTimeout(() => this.terminarReporte(calcularReporte(todos, totalObjetivo, () => {})), 50);
      },
      error: () => this.falloReporte('No se pudieron cargar los pagos')
    });
  }

  descargarCsv(): void {
    const reporte = this.reporte();
    if (!reporte) return;
    const url = URL.createObjectURL(new Blob([reporte.csv], { type: 'text/csv;charset=utf-8' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'reporte-pagos.csv';
    enlace.click();
    URL.revokeObjectURL(url);
  }

  private iniciarReporte(modo: 'worker' | 'hilo-principal'): void {
    this.generando.set(true);
    this.progreso.set(0);
    this.modoReporte.set(modo);
    this.reporte.set(null);
  }

  private terminarReporte(reporte: ReportePagos): void {
    this.reporte.set(reporte);
    this.generando.set(false);
  }

  private falloReporte(mensaje: string): void {
    this.generando.set(false);
    this.snackBar.open(mensaje, 'Cerrar', { duration: 4000 });
  }
}
