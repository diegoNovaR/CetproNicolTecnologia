# PruebasDeDesarrollo — CetproNicol

Documento de sustentación del proyecto final. Explica **cómo y dónde** el código cumple cada uno de los requisitos pedidos, con la evidencia (archivo, línea y prueba ejecutada) para poder comprobarlo.

| # | Requisito | ¿Se cumple? | Evidencia principal |
|---|---|---|---|
| 1 | Arquitectura **N-capas** | Sí | 4 proyectos con dependencias en una sola dirección (sección 1) |
| 2 | **Servicios REST** | Sí | 8 controladores, 25 endpoints, Swagger (sección 2) |
| 3 | **Web Workers** | Sí | `reporte.worker.ts` + prueba con/sin Worker (sección 3) |
| 4 | **Llamadas asíncronas** | Sí | `async/await` de extremo a extremo + RxJS + SignalR (sección 4) |
| 5 | **JWT** | Sí | Login con token Bearer, roles y propiedad de datos (sección 5) |

**Tecnologías:** backend .NET 8 (ASP.NET Core Web API, EF Core 8, Npgsql) · base de datos PostgreSQL en Supabase · frontend Angular 22 (Angular Material) · SignalR · ngx-translate.
Cómo correr el proyecto: ver [README.md](../README.md).

---

## 1. Arquitectura N-capas

### 1.1 Por qué se eligió N-capas

El sistema maneja reglas de negocio con consecuencias reales (matricular, generar cuotas, aprobar pagos, calcular deuda, dar acceso a contenido). Separar en capas permite:

1. **Aislar las reglas de negocio** de la base de datos, del framework web y de la autenticación: las reglas viven en una capa que no sabe nada de HTTP ni de PostgreSQL.
2. **Cambiar una tecnología sin tocar las reglas.** Ejemplo concreto del proyecto: el hash de contraseñas (`BCrypt`), la generación de JWT y las notificaciones (`SignalR`) están detrás de interfaces (`IPasswordHasher`, `ITokenService`, `INotificador`). La capa de negocio solo conoce la interfaz.
3. **Poder probar la lógica sola**, sustituyendo repositorios por simulaciones, porque dependen de interfaces y no de EF Core.
4. **Repartir responsabilidades**: quien lee un controlador ve solo HTTP; quien lee un servicio ve solo reglas; quien lee un repositorio ve solo consultas.

### 1.2 Cómo está organizada

Solución: `cetproBack/CetproNicol.sln`, con 4 proyectos (carpeta `cetproBack/src/`):

| Capa | Proyecto | Responsabilidad | Contenido |
|---|---|---|---|
| **Presentación** | `CetproNicol.API` | Recibir peticiones HTTP, autenticar/autorizar, devolver códigos HTTP | 8 controladores, `Hubs/NotificacionesHub.cs`, `Services/NotificadorSignalR.cs`, `Program.cs` |
| **Aplicación** (lógica de negocio) | `CetproNicol.Application` | Reglas de negocio, casos de uso, contratos | 8 servicios, 19 interfaces, 23 DTOs, 3 excepciones propias |
| **Dominio** | `CetproNicol.Domain` | El modelo del negocio | 8 entidades (`Usuario`, `Area`, `Curso`, `PlanEstudio`, `Matricula`, `Pago`, `ContenidoVideo`, `Consulta`) y 5 enums |
| **Infraestructura** (datos y servicios técnicos) | `CetproNicol.Infrastructure` | Acceso a PostgreSQL, BCrypt, JWT | `CetproNicolDbContext`, 7 repositorios, `UnitOfWork`, configuraciones Fluent API, migraciones, `JwtTokenService`, `BCryptPasswordHasher` |

```
        ┌──────────────────────────────┐
HTTP →  │  API (controladores, Hub)    │   Presentación
        └──────────────┬───────────────┘
                       │ usa interfaces (IMatriculaService…)
        ┌──────────────▼───────────────┐
        │  Application (servicios,     │   Lógica de negocio
        │  DTOs, interfaces)           │
        └──────────────┬───────────────┘
                       │ usa entidades
        ┌──────────────▼───────────────┐
        │  Domain (entidades, enums)   │   Núcleo, sin dependencias
        └──────────────▲───────────────┘
                       │ implementa las interfaces de Application
        ┌──────────────┴───────────────┐
        │  Infrastructure (EF Core,    │   Datos y servicios técnicos → PostgreSQL
        │  repositorios, BCrypt, JWT)  │
        └──────────────────────────────┘
```

### 1.3 Cómo se comprueba que realmente se cumple (no es solo carpetas)

**a) Las referencias entre proyectos van en una sola dirección** (archivos `.csproj`):

| Proyecto | Referencia a |
|---|---|
| `CetproNicol.Domain` | *(ninguno)* |
| `CetproNicol.Application` | `Domain` |
| `CetproNicol.Infrastructure` | `Application`, `Domain` |
| `CetproNicol.API` | `Application`, `Infrastructure` |

`Domain` no depende de nadie y `Application` no depende de `Infrastructure`: la lógica de negocio **no puede** usar EF Core ni BCrypt directamente aunque quisiera, porque el compilador no se lo permite.

**b) Pureza de las capas internas** (paquetes NuGet de cada `.csproj`):

- `Domain`: **cero** paquetes NuGet. Solo usa tipos base de .NET (`System.ComponentModel.DataAnnotations` para anotaciones).
- `Application`: un único paquete, `Microsoft.Extensions.Logging.Abstractions` (solo interfaces de log).
- `Infrastructure`: aquí viven EF Core, Npgsql, BCrypt y `System.IdentityModel.Tokens.Jwt`.
- `API`: `JwtBearer` y `Swashbuckle` (Swagger).

**c) Inversión de dependencias:** `Application` define las interfaces y `Infrastructure` las implementa:

| Interfaz (en `Application/Interfaces`) | Implementación |
|---|---|
| `IUsuarioRepository`, `IMatriculaRepository`, `IPagoRepository`, `IAreaRepository`, … | `Infrastructure/Repositories/*Repository.cs` |
| `IUnitOfWork` | `Infrastructure/Persistence/UnitOfWork.cs` |
| `IPasswordHasher` | `Infrastructure/Auth/BCryptPasswordHasher.cs` |
| `ITokenService` | `Infrastructure/Auth/JwtTokenService.cs` |
| `INotificador` | `API/Services/NotificadorSignalR.cs` |

**d) Los controladores solo conocen interfaces de servicio.** Ningún controlador ni servicio menciona `CetproNicol.Infrastructure` (verificado con búsqueda en `API/Controllers` y `Application`). Los controladores reciben `IAreaService`, `IMatriculaService`, `IAuthService`, etc. por inyección de dependencias.

**e) El único lugar donde se "conectan" las capas** es `API/Program.cs` (raíz de composición), líneas 78–102: `AddDbContext`, `AddScoped<IUnitOfWork, UnitOfWork>()`, `AddScoped<IMatriculaService, MatriculaService>()`, `AddScoped<ITokenService, JwtTokenService>()`, etc.

### 1.4 Patrones que apoyan las capas

- **Repository + Unit of Work:** los repositorios encapsulan las consultas; `IUnitOfWork` agrupa varias operaciones en una **transacción** (`BeginTransactionAsync / CommitTransactionAsync / RollbackTransactionAsync`).
- **DTOs:** la API nunca expone entidades; usa `CreateCursoDto`, `MatriculaDto`, `PagoResumenDto`, etc.
- **Excepciones de negocio → códigos HTTP:** `NotFoundException` → 404, `BusinessRuleException` → 400, `UnauthorizedException` → 401. El servicio lanza la excepción (no sabe de HTTP) y el controlador la traduce.
- **Fluent API de EF Core:** configuración por entidad en `Infrastructure/Persistence/Configurations/`.

### 1.5 Recorrido de una petición real: `POST /api/matriculas`

1. `MatriculasController.MatricularEstudiante` (API) valida el token, comprueba que el estudiante solo se matricule a sí mismo y llama a `IMatriculaService`.
2. `MatriculaService.MatricularEstudianteAsync` (Application) aplica las reglas: usuario existe y es estudiante, plan activo, sin matrícula duplicada. Abre una transacción con `IUnitOfWork`.
3. Crea la `Matricula` y sus `Pago` (matrícula + una cuota por mes) a través de `IMatriculaRepository` / `IPagoRepository`.
4. `Infrastructure` ejecuta las consultas en PostgreSQL con EF Core y hace `Commit`; si algo falla, `Rollback`.
5. Después del commit, `INotificador` avisa por SignalR a los administradores.
6. El controlador responde `201 Created` con un `MatriculaDto`.

---

## 2. Servicios REST

### 2.1 Cómo se cumple

La API está en `CetproNicol.API/Controllers`. Cumple los principios REST:

- **Recursos con URL claras y verbos HTTP con significado:** `GET` consulta, `POST` crea, `PUT` actualiza, `DELETE` elimina (borrado lógico).
- **Sin estado en el servidor:** cada petición trae su propio token JWT; no hay sesión guardada en el servidor.
- **Representación en JSON** con DTOs.
- **Códigos de estado correctos:** `200 OK`, `201 Created`, `400 Bad Request` (regla de negocio o validación), `401 Unauthorized` (sin token o inválido), `403 Forbidden` (sin permiso), `404 Not Found`.
- **Documentación automática con Swagger** (`/swagger`), con comentarios XML y botón *Authorize* para el token (`Program.cs` líneas 38–47).
- **CORS** habilitado solo para el frontend (`http://localhost:4200`, `Program.cs` línea 26).

### 2.2 Catálogo de endpoints

| Recurso | Verbo y ruta | Acceso |
|---|---|---|
| Auth | `POST /api/auth/registrar`, `POST /api/auth/login` | Público |
| Áreas | `GET /api/areas`, `GET /api/areas/{id}` | Público |
| | `POST`, `PUT /{id}`, `DELETE /{id}` en `/api/areas` | Admin |
| Cursos | `GET /api/cursos`, `GET /api/cursos/{id}` | Público |
| | `POST`, `PUT /{id}`, `DELETE /{id}` en `/api/cursos` | Admin |
| Planes de estudio | `GET /api/planes-estudio`, `GET /{id}` | Público |
| | `POST`, `PUT /{id}`, `DELETE /{id}` en `/api/planes-estudio` | Admin |
| Consultas | `POST /api/consultas` | Público |
| Matrículas | `POST /api/matriculas` | Autenticado (solo para sí mismo, o admin) |
| | `GET /api/matriculas` | Autenticado (estudiante: solo las suyas) |
| | `GET /api/matriculas/{id}/deuda` | Autenticado (estudiante: solo las suyas) |
| Pagos | `GET /api/pagos`, `PUT /api/pagos/{id}/aprobar` | Admin |
| Contenidos | `GET /api/contenidos/verificar-acceso` | Autenticado (estudiante: solo el suyo) |
| Dashboard | `GET /api/dashboard/admin` | Admin |

### 2.3 Consumo desde el frontend

El frontend Angular consume la API con `HttpClient` desde servicios dedicados en `cetproFront/src/app/core/services/`: `auth`, `areas`, `cursos`, `planes`, `matriculas`, `pagos`, `contenido`, `dashboard`. Todos parten de `environment.apiUrl` (`https://localhost:7260/api`).

### 2.4 Cómo probarlo

1. Abrir `https://localhost:7260/swagger`, ejecutar `POST /api/auth/login` y pegar el token en *Authorize*.
2. Probar cualquier endpoint desde Swagger, o desde la interfaz de Angular (cada pantalla llama a su servicio REST).
3. Verificación automática hecha con datos reales: la matriz de la sección 5.5 recorre 14 llamadas REST con sus códigos de estado.

---

## 3. Web Workers

### 3.1 Qué se hizo y por qué

**Dónde:** `Admin → Pagos` (`/admin/pagos`), sección **"Reporte de recaudación"**.
**Qué calcula:** agrupa todos los pagos por curso, por periodo y por estudiante (mayores deudas), obtiene el total recaudado y por cobrar, y arma el archivo CSV descargable.

Un Web Worker ejecuta código JavaScript en **otro hilo** del navegador. Si ese cálculo se hiciera en el hilo principal, con muchos pagos la pantalla se congelaría. En el Worker, la interfaz sigue respondiendo.

### 3.2 Dónde está en el código

| Archivo | Rol |
|---|---|
| `cetproFront/src/app/features/admin/pagos/reporte.worker.ts` | **El Worker.** Escucha `message`, calcula y responde con `postMessage` (`progreso`, `resultado` o `error`). Líneas 7–17. |
| `cetproFront/src/app/core/services/reporte-pagos.service.ts` | Crea el Worker con `new Worker(new URL('…reporte.worker', import.meta.url), { type: 'module' })` (línea 23), le envía los datos con `worker.postMessage` (línea 37) y lo libera con `worker.terminate()` (línea 40). Expone el resultado como `Observable`. |
| `cetproFront/src/app/core/services/reporte-pagos.logic.ts` | `calcularReporte()`: función **pura** (sin Angular ni DOM) que usa el Worker y, de respaldo, el hilo principal. |
| `cetproFront/src/app/core/models/reporte-pagos.models.ts` | Tipos de los mensajes (`SolicitudReporte`, `RespuestaWorker`, `ReportePagos`). |
| `cetproFront/src/app/features/admin/pagos/pagos.ts` / `pagos.html` | Interfaz: botones, barra de progreso, tablas, descarga del CSV. |
| `cetproFront/angular.json` (`webWorkerTsConfig`) y `cetproFront/tsconfig.worker.json` | Configuración que Angular necesita para compilar el Worker en su propio paquete (generada con `ng generate web-worker`). |

### 3.3 Flujo de comunicación

```
Hilo principal (Angular)                         Web Worker (hilo aparte)
──────────────────────                           ────────────────────────
1. GET /api/pagos (HttpClient, asíncrono)
2. worker.postMessage({ pagos, totalObjetivo }) ───────────►  3. calcularReporte(...)
                                                             4. postMessage({tipo:'progreso', 0..100})
5. actualiza la barra de progreso            ◄───────────────
                                                             6. postMessage({tipo:'resultado', reporte})
7. muestra tablas y habilita "Descargar CSV" ◄───────────────
8. worker.terminate()
```

Si el navegador no soporta Workers, `ReportePagosService` cae al hilo principal (`soportaWorker`), así que la función sigue operando.

### 3.4 Prueba que demuestra el beneficio

La pantalla incluye tres botones y un contador **"Interfaz viva"** que avanza cada 100 ms mientras el hilo principal está libre:

| Botón | Qué hace |
|---|---|
| **Generar reporte** | Reporte con los pagos reales, calculado en el Worker. |
| **Prueba de carga en Worker (30 000 000 pagos)** | El Worker repite los pagos hasta 30 millones. |
| **Misma prueba SIN Worker** | El mismo cálculo en el hilo principal, para comparar. |

**Resultados medidos en el navegador** (misma carga de 30 millones; se midió el mayor "salto" entre dos tics de un temporizador de 20 ms):

| Modo | Máxima pausa de la interfaz | Contador "Interfaz viva" |
|---|---|---|
| Con Web Worker | **≈ 22 ms** (imperceptible) | Sigue avanzando (16–17 tics) |
| Sin Web Worker | **≈ 1 200 ms** (pantalla congelada) | Se detiene (3–5 tics) |

**Verificación del cálculo con los datos reales** (25 pagos; los montos dependen de cuántos pagos estén aprobados en ese momento): en la prueba, recaudado S/ 800 y por cobrar S/ 2 500 (suman S/ 3 300, el total de todos los planes); la deuda de Ana Torres es S/ 1 160 (5 cuotas de Contabilidad = 750 + 4 de Excel = 410), igual que calculado a mano. El CSV se genera con cabecera y una fila por pago, con tildes correctas.

### 3.5 Cómo probarlo

1. Iniciar sesión como admin e ir a **Pagos**.
2. Pulsar **Generar reporte** → aparecen las tres tablas y el tiempo ("Web Worker").
3. Pulsar **Descargar CSV** → se baja `reporte-pagos.csv`.
4. Pulsar **Prueba de carga en Worker**: el contador "Interfaz viva" sigue subiendo.
5. Pulsar **Misma prueba SIN Worker**: el contador se detiene cerca de 1 segundo.
6. (Opcional) DevTools → *Sources* → *Threads*: se ve el hilo `reporte.worker`.

---

## 4. Uso de llamadas asíncronas

Las llamadas asíncronas evitan bloquear un hilo mientras se espera algo lento (base de datos, red, otro hilo). Se usan en **todas** las capas.

### 4.1 Backend (C#: `async` / `await` / `Task`)

| Dónde | Evidencia |
|---|---|
| **Controladores** | Las 25 acciones son `async Task<IActionResult>` y reciben un `CancellationToken` (se cancela si el cliente cierra la conexión). |
| **Servicios** (`Application/Services`) | Todos los casos de uso son asíncronos: `MatricularEstudianteAsync`, `AprobarPagoAsync`, `CalcularDeudaEstudianteAsync`, `GetMatriculasAsync`, `GetPagosAsync`, `LoginAsync`, `RegistrarAsync`, … |
| **Contratos** (`Application/Interfaces`) | Las interfaces de repositorio devuelven `Task<…>`: `GetByIdAsync`, `GetAllConDetalleAsync`, `AddAsync`, `ExisteMatriculaActivaParaCursoAsync`, … |
| **Repositorios** (`Infrastructure/Repositories`) | Consultas EF Core asíncronas: `ToListAsync`, `FirstOrDefaultAsync`, `AnyAsync`. |
| **Transacciones** | `IUnitOfWork` es asíncrono: `BeginTransactionAsync`, `CommitTransactionAsync`, `RollbackTransactionAsync`, `SaveChangesAsync` (`Infrastructure/Persistence/UnitOfWork.cs`). |
| **Notificación posterior al commit** | `MatriculaService.NotificarSinFallarAsync` (línea 38): tras confirmar la transacción se notifica por SignalR; si la notificación falla, se registra el error pero **no** se revierte la matrícula. |

Ejemplo (`MatriculaService.cs`, líneas 70–127): `await BeginTransactionAsync` → operaciones → `await CommitTransactionAsync` → `await NotificarSinFallarAsync`; en `catch`, `await RollbackTransactionAsync`.

### 4.2 Frontend (Angular: `Observable`s de RxJS y WebSockets)

| Caso | Archivo | Qué hace de forma asíncrona |
|---|---|---|
| Llamadas REST | `core/services/*.service.ts` | `HttpClient` devuelve `Observable`s; la pantalla se suscribe y se actualiza cuando llega la respuesta (con *signals*, sin congelar la página). |
| **Verificación de DNI (RENIEC)** | `features/estudiante/solicitar/solicitar.ts` (líneas 86–98) + `core/services/reniec.service.ts` | `valueChanges` → `debounceTime(500)` → `distinctUntilChanged()` → `filter(8 dígitos)` → llamada HTTP a la API externa de RENIEC. Evita una petición por cada tecla. |
| **Vista de países** | `features/paises/paises.ts` (líneas 52–72) + `core/services/paises.service.ts` | `Subject` → `switchMap` (cancela la petición anterior si se cambia de región) → `catchError` (muestra el error y se recupera). Consume la API externa `countries.dev`. |
| **Tiempo real (SignalR)** | `core/services/notificaciones.service.ts` (líneas 35–61) | Conexión WebSocket con el hub `/hubs/notificaciones`, con JWT y reconexión automática. Recibe `NuevaMatricula` y `PagoAprobado` sin recargar. |
| **Web Worker** | `core/services/reporte-pagos.service.ts` | Comunicación asíncrona por mensajes (`postMessage` / `onmessage`) con el hilo del Worker. |
| **Errores globales** | `core/interceptors/auth.interceptor.ts` | `catchError` sobre cada petición: ante 401 cierra sesión, ante 403 avisa. |

### 4.3 Cómo se comprueba

- **Países:** al cambiar de región se ve el indicador de carga, se llena el combo de países cuando llega la respuesta, y si se cambia rápido de región (Asia → Oceanía) queda la lista de la última. Si se simula la caída de la API, aparece el mensaje de error y el combo se deshabilita.
- **Tiempo real:** con el admin en *Matrículas* y un estudiante solicitando una matrícula, el admin recibe el aviso sin recargar (la insignia "En vivo" del encabezado indica que el WebSocket está conectado).
- **RENIEC:** al escribir 8 dígitos se dispara una sola consulta tras 500 ms.
- **Servidor:** el reporte y todas las pantallas cargan datos reales de PostgreSQL con llamadas `await` de extremo a extremo.

---

## 5. JWT (JSON Web Token)

### 5.1 Qué es y cómo funciona aquí

El usuario inicia sesión con email y contraseña y el servidor le devuelve un **token firmado**. En cada petición posterior, el cliente envía `Authorization: Bearer <token>`. El servidor **verifica la firma** y lee del propio token quién es y qué rol tiene, sin guardar sesiones.

### 5.2 Generación del token (login y registro)

| Pieza | Archivo | Detalle |
|---|---|---|
| Endpoints | `API/Controllers/AuthController.cs` | `POST /api/auth/login` y `POST /api/auth/registrar` (públicos). |
| Lógica | `Application/Services/AuthService.cs` | `LoginAsync`: busca el usuario, verifica la contraseña y, si no coincide, lanza `UnauthorizedException("Credenciales inválidas.")` (401). `RegistrarAsync`: rechaza emails duplicados. |
| Contraseñas | `Infrastructure/Auth/BCryptPasswordHasher.cs` | Las contraseñas se guardan con **BCrypt** (hash con sal), nunca en texto plano. |
| Token | `Infrastructure/Auth/JwtTokenService.cs` | Firma con **HMAC-SHA256**. Claims: `sub`, `NameIdentifier` (id del usuario), `Email`, `Role` y `Jti` (id único). Expira a los `ExpiracionMinutos` configurados (`JwtSettings`). |

### 5.3 Validación en cada petición

`API/Program.cs`, líneas 104–146: `AddAuthentication(JwtBearer)` con `ValidateIssuer`, `ValidateAudience`, `ValidateLifetime` y `ValidateIssuerSigningKey` en `true`, y `app.UseAuthentication()` + `app.UseAuthorization()` en el pipeline (líneas 155–156). Un token falso, alterado o vencido es rechazado con **401**.

Los WebSockets del navegador no pueden enviar el encabezado `Authorization`, así que para SignalR el token viaja en `?access_token=` y el evento `OnMessageReceived` (línea 128) lo lee solo para rutas `/hubs`.

### 5.4 Autorización: roles y propiedad de los datos

- **Por rol:** `[Authorize(Roles = "admin")]` en las escrituras de áreas/cursos/planes, en el dashboard, en `GET /api/pagos` y en `PUT /api/pagos/{id}/aprobar` (ej.: `MatriculasController.cs` líneas 74 y 109).
- **Autenticado:** `[Authorize]` a nivel de clase en `MatriculasController` y `ContenidosController`.
- **Por propiedad de los datos:** el id del usuario se toma del claim del token, **no de lo que envíe el cliente**. Un estudiante solo puede matricularse a sí mismo, ver sus matrículas, consultar la deuda de sus matrículas y verificar su propio acceso; el administrador puede todo.

### 5.5 Pruebas ejecutadas contra la API real (datos de Supabase)

| Prueba | Esperado | Obtenido |
|---|---|---|
| Sin token: `GET /api/matriculas` | 401 | 401 |
| Sin token: `PUT /api/pagos/{id}/aprobar` | 401 | 401 |
| Estudiante: aprobar un pago | 403 | 403 |
| Estudiante: `GET /api/pagos` | 403 | 403 |
| Estudiante: `GET /api/dashboard/admin` | 403 | 403 |
| Estudiante: `POST /api/areas` | 403 | 403 |
| Estudiante: deuda de la matrícula de **otro** | 403 | 403 |
| Estudiante: verificar acceso de **otro** | 403 | 403 |
| Estudiante: verificar **su** acceso | 200 | 200 |
| Estudiante: matricular a **otro** | 403 | 403 |
| Estudiante: `GET /api/matriculas?usuarioId=<otro>` | Solo devuelve las suyas | Solo las de Ana (2) |
| Admin: `GET /api/pagos` | 200 | 200 |
| Admin: deuda de cualquier matrícula | 200 | 200 |
| Público: `GET /api/areas` | 200 | 200 |

14 de 14 con el resultado esperado.

### 5.6 Lado frontend

| Pieza | Archivo | Qué hace |
|---|---|---|
| Sesión | `core/services/auth.service.ts` | Guarda el token y el usuario al hacer login/registro; `logout()` los borra. El rol se lee del propio token decodificado (`jwt.util.ts`), y se comprueba que no esté vencido. |
| Envío del token | `core/interceptors/auth.interceptor.ts` | Agrega `Authorization: Bearer <token>` **solo** a peticiones hacia nuestra API (no a RENIEC ni a la API de países). |
| Manejo de errores | mismo archivo | **401** (token vencido o rechazado): cierra la sesión, avisa y vuelve al login. **403**: avisa que no hay permiso. Un 401 de `/auth/*` (credenciales malas) lo muestra el propio formulario. |
| Protección de rutas | `core/guards/auth.guard.ts` + `app.routes.ts` | Sin token válido → `/login`. Rol equivocado → vuelve a su propia zona (`/admin` o `/estudiante`). |

Pruebas hechas en el navegador: estudiante que entra a `/admin` vuelve a su zona conservando la sesión; token con la firma alterada → la API responde 401, se cierra la sesión y aparece el aviso traducido; contraseña incorrecta → se queda en el login con "Credenciales inválidas".
Nota: el guard del frontend solo mejora la experiencia; **la seguridad real está en la API** (sección 5.5).

---

## 6. Otras funcionalidades (resumen)

| Funcionalidad | Dónde | Descripción breve |
|---|---|---|
| **Funciones stateful** (modifican datos con transacción) | `MatriculaService.MatricularEstudianteAsync`, `AprobarPagoAsync` | Matricular genera la matrícula y sus cuotas; aprobar un pago activa la matrícula si es el primero. |
| **Funciones stateless** (solo consultan/calculan) | `MatriculaService.CalcularDeudaEstudianteAsync`, `ContenidoService.VerificarAccesoContenidoAsync` | Deuda pendiente por matrícula y verificación de acceso al contenido (matrícula activa y pagos al día). |
| **CRUD con borrado lógico** | `AreaService`, `CursoService`, `PlanEstudioService` | Áreas, cursos y planes; solo el admin escribe. |
| **Tiempo real (SignalR)** | `Hubs/NotificacionesHub.cs`, `NotificadorSignalR.cs`, `notificaciones.service.ts` | El admin ve las nuevas matrículas al instante y el estudiante ve sus pagos aprobados sin recargar. |
| **Internacionalización** | `assets/i18n/{es,en}.json`, `ngx-translate` | Español e inglés con selector de idioma, persistido en el navegador. |
| **Consulta de DNI (RENIEC)** | `reniec.service.ts`, `solicitar.ts` | Verificación desde el frontend con *debounce*; si falla (p. ej. CORS), el usuario completa los datos a mano. |
| **Países y lenguas** | `features/paises/`, `paises.service.ts` | Dos combos (región y país) y tabla de idiomas con su nombre nativo, desde la API `countries.dev`. |
| **Dashboard de administración** | `DashboardController`, `DashboardService` | Totales de usuarios, matrículas y montos recaudados/pendientes. |
| **Persistencia** | `Infrastructure/Persistence` | EF Core + PostgreSQL (Supabase), migraciones, usuario admin semilla y script de datos de prueba (`cetproBack/scripts/cargar_datos.py`). |
| **Frontend por módulos** | `features/auth`, `features/admin`, `features/estudiante` | Carga diferida de rutas (*lazy loading*) y vistas distintas por rol. |

---

## 7. Cómo reproducir las pruebas

1. **Backend:** `cd cetproBack/src/CetproNicol.API && dotnet run --launch-profile https` → `https://localhost:7260/swagger`.
   Si Windows bloquea las DLL (Smart App Control), usar `cetproBack/scripts/wsl-levantar-backend.sh` (ver README).
2. **Frontend:** `cd cetproFront && npx ng serve --port 4200` → `http://localhost:4200`.
3. **Cuentas de prueba:** admin `admin@cetpronicol.com` / `Admin123!`; estudiante `ana.torres@example.com` / `Estudiante123!`.
4. **Datos de demostración** (una sola vez): `python cetproBack/scripts/cargar_datos.py` (2 áreas, 3 cursos, 4 planes, 4 estudiantes, 5 matrículas, 25 pagos).
5. Seguir los pasos de las secciones 2.4, 3.5, 4.3 y 5.5.

## 8. Limitaciones conocidas (para ser transparentes)

- **Supabase gratuito** pausa el proyecto tras unos días sin uso; hay que restaurarlo desde su panel antes de demostrar.
- **RENIEC:** el token está sin configurar (`reniecToken`) y la API puede bloquear la llamada por CORS desde el navegador; en ese caso la pantalla cae a llenado manual.
- **No se probó con la interfaz** el recorrido completo del formulario "Solicitar matrícula"; sus endpoints sí se probaron contra la API.
- El paquete inicial de Angular supera en unos 22 kB el presupuesto de 700 kB (solo es una advertencia de compilación).
