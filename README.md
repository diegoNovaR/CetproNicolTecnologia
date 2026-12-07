# CetproNicolTecnologia
## Código Supabase: iMryYfJelP5TmyOc
## Código Supabase (proyecto actual, `hscnqtnufylnwqlsfpvd`): GEO9kAQfNWoOE1DG

## Cómo correr el proyecto

**Requisitos:** .NET 8 SDK, Node.js 18+ y Angular CLI (`npx` es suficiente, no hace falta instalarlo global).

**1. Backend (API .NET)**
```bash
cd cetproBack/src/CetproNicol.API
dotnet run --launch-profile https
```
Queda en `https://localhost:7260` (Swagger en `https://localhost:7260/swagger`). La primera vez que el navegador llame a esa URL puede advertir por el certificado de desarrollo; entra una vez a Swagger y acepta la excepción antes de usar el frontend.

**2. Frontend (Angular)**
```bash
cd cetproFront
npm install   # solo la primera vez
npx ng serve --port 4200
```
Queda en `http://localhost:4200`.

**3. Probarlo**
Usuario admin semilla: `admin@cetpronicol.com` / `Admin123!`. También puedes registrar un estudiante nuevo desde `/registro`. El connection string de Supabase usa el puerto 5432 (session pooler); si necesitas correr una migración nueva, usa ese puerto y no el 6543 (transaction pooler, no soporta bien las migraciones de EF Core).

## Base de datos (Supabase) y datos de prueba

- **Conexión:** `cetproBack/src/CetproNicol.API/appsettings.json` → proyecto Supabase `hscnqtnufylnwqlsfpvd`, session pooler puerto 5432.
- **Crear las tablas:** `dotnet ef database update --project src/CetproNicol.Infrastructure --startup-project src/CetproNicol.API` (desde `cetproBack`). La migración `SeedAdminUser` crea el admin.
- **Cargar datos de demostración** (con el backend corriendo): `python cetproBack/scripts/cargar_datos.py`. Lo hace a través de la propia API, así que además prueba los endpoints. Crea lo mínimo necesario: 2 áreas, 3 cursos, 4 planes, 4 estudiantes, 5 matrículas (25 pagos, 6 aprobados) y 1 consulta. Solo hay que correrlo una vez (si se repite, fallará por emails duplicados).
- **Usuarios de prueba:**

| Rol | Email | Contraseña |
|---|---|---|
| admin | `admin@cetpronicol.com` | `Admin123!` |
| estudiante | `ana.torres@example.com` (también `luis.perez`, `maria.gomez`, `carlos.ruiz`) | `Estudiante123!` |

- **Supabase en plan gratuito:** pausa los proyectos tras unos días sin uso. Si la API responde 500 con `tenant/user ... not found`, el proyecto está pausado: hay que restaurarlo desde el dashboard de Supabase antes de demostrar.

**Si Windows bloquea las DLL del backend** (Smart App Control, error "Una directiva de Control de aplicaciones bloqueó este archivo"): el backend se puede compilar y correr dentro de WSL (Ubuntu), que no tiene esa restricción.

- **Una sola vez:** instalar .NET 8 en Ubuntu sin `sudo` (`dotnet-install.sh --channel 8.0` → `~/.dotnet`) y exportar el certificado de desarrollo de Windows para que el navegador confíe en el HTTPS: `dotnet dev-certs https -ep C:\Users\<usuario>\.cetpro\devcert.pfx -p cetpro-dev`.
- **Cada vez que se quiera levantar el backend:**
  ```bash
  wsl -d Ubuntu -- bash "/mnt/d/Universidad/Semestre8/Tecnologías/BackendCetproNicol/CetproNicolTecnologia/cetproBack/scripts/wsl-levantar-backend.sh"
  ```
  El script ([`cetproBack/scripts/wsl-levantar-backend.sh`](cetproBack/scripts/wsl-levantar-backend.sh)) copia `cetproBack` a Ubuntu (sin `bin`/`obj`), usa ese certificado y ejecuta `dotnet run --launch-profile https`. Queda en `https://localhost:7260`, accesible desde Windows. Para apagarlo: `wsl -d Ubuntu -- pkill -x dotnet`.
- **Migraciones desde Ubuntu:** en la copia (`~/cetpro/cetproBack`), con `DOTNET_ROOT=~/.dotnet`, `dotnet ef database update --project src/CetproNicol.Infrastructure --startup-project src/CetproNicol.API`.
- **Frontend:** `cd cetproFront && npx ng serve --port 4200` (Node en Windows no tiene el bloqueo).

## Autenticación JWT en los servicios

- **Login / registro:** `POST /api/auth/login` y `POST /api/auth/registrar` (públicos) devuelven un token JWT (HS256, claims: id, email, rol). Contraseñas con BCrypt. En Swagger, botón **Authorize** → pegar el token.
- **Cliente:** el frontend guarda el token y el interceptor envía `Authorization: Bearer <token>` solo a nuestra API.
- **Reglas por endpoint** (`[Authorize]` en los controladores):

| Endpoint | Sin token | Estudiante | Admin |
|---|---|---|---|
| `GET /api/areas`, `/cursos`, `/planes` y `POST /api/consultas` | 200 (públicos) | 200 | 200 |
| `POST/PUT/DELETE` de áreas, cursos y planes | 401 | 403 | 200 |
| `GET /api/dashboard` | 401 | 403 | 200 |
| `PUT /api/pagos/{id}/aprobar` y `GET /api/pagos` | 401 | 403 | 200 |
| `POST /api/matriculas` | 401 | solo para sí mismo (otro → 403) | cualquiera |
| `GET /api/matriculas` | 401 | solo las propias (se ignora el filtro) | todas |
| `GET /api/matriculas/{id}/deuda` | 401 | solo de sus matrículas (ajena → 403) | cualquiera |
| `GET /api/contenidos/verificar-acceso` | 401 | solo con su `usuarioId` (otro → 403) | cualquiera |

**Lado frontend (Angular):**
- `AuthService` (`core/services/auth.service.ts`): `login()` / `registrar()` guardan el token y el usuario en `localStorage`; `logout()` los borra y corta la conexión SignalR.
- `authInterceptor` (`core/interceptors/auth.interceptor.ts`): agrega `Authorization: Bearer <token>` solo a las peticiones a nuestra API y maneja las respuestas de error:
  - **401** (token vencido, alterado o rechazado) en cualquier endpoint que no sea `/auth/*`: cierra la sesión, avisa "Tu sesión expiró..." y vuelve a `/login`. Un 401 de `/auth/login` (credenciales malas) **no** hace esto: lo muestra el propio formulario.
  - **403** (sesión válida pero sin permiso): avisa "No tienes permiso..." y deja al usuario donde está.
- `authGuard` (`core/guards/auth.guard.ts`): sin token válido o vencido → `/login`. Con rol equivocado (estudiante en `/admin` o admin en `/estudiante`) → lo devuelve a su propia zona sin cerrar sesión.
- Los textos de los avisos están en `AUTH.SESSION_EXPIRED` y `AUTH.FORBIDDEN` (`assets/i18n/{es,en}.json`).
- Nota: el guard solo mejora la experiencia; la seguridad real es la de la API (tabla de arriba), porque el guard del frontend se puede saltar.

**Pruebas hechas en el navegador:** estudiante entrando a `/admin` → vuelve a `/estudiante`; token con la firma alterada → 401 de la API, sesión cerrada y aviso en el login; contraseña incorrecta → se queda en el login con "Credenciales inválidas" sin aviso de sesión; admin entra a Dashboard, Pagos, Matrículas y Áreas (200); estudiante ve sus cursos (`/api/matriculas?usuarioId=...` → 200).

El id del usuario se toma del claim `NameIdentifier` del token (`MatriculasController`, `ContenidosController`), no de lo que envíe el cliente. Estas reglas se verificaron contra la API en ejecución (401 sin token, 403 con token de estudiante en rutas de admin o datos ajenos, 200 con admin).

## Web Workers (reporte de recaudación)

En **Admin → Pagos** (`/admin/pagos`), sección "Reporte de recaudación". Agrupa todos los pagos por curso, periodo y estudiante (mayores deudas), calcula recaudado / por cobrar y arma un CSV descargable. Ese cálculo corre en un **Web Worker**, es decir, en un hilo aparte del de la interfaz.

- **Worker:** `cetproFront/src/app/features/admin/pagos/reporte.worker.ts` (recibe los pagos con `postMessage`, devuelve progreso y resultado).
- **Lógica del cálculo:** `core/services/reporte-pagos.logic.ts`, función pura que usa el worker y, de respaldo, el hilo principal si el navegador no soporta workers.
- **Servicio:** `core/services/reporte-pagos.service.ts` crea el `Worker`, lo expone como `Observable` y lo termina al acabar.
- **Configuración:** `ng generate web-worker` agregó `webWorkerTsConfig` en `angular.json` y `tsconfig.worker.json`.
- **Asíncrono:** primero se piden los pagos a la API (`HttpClient`, sin filtro) y luego se envían al worker.

**Cómo probarlo** (con backend y frontend corriendo y sesión de admin):
1. Entra a `/admin/pagos` y pulsa **Generar reporte**: aparecen tres tablas (por curso, por periodo, mayores deudas), el total recaudado / por cobrar y cuánto tardó el cálculo ("Web Worker").
2. Pulsa **Descargar CSV**: se baja `reporte-pagos.csv` con todos los pagos (se abre bien en Excel, con tildes).
3. Pulsa **Prueba de carga en Worker (30,000,000 pagos)**: el worker repite los pagos hasta 30 millones. Se ve la barra de progreso y el contador **"Interfaz viva"** sigue subiendo: la pantalla no se congela.
4. Pulsa **Misma prueba SIN Worker**: es el mismo cálculo en el hilo principal. Esta vez el contador **se detiene ~1 segundo** y la pantalla no responde hasta terminar. Esa es la diferencia que justifica el Worker.
5. Con DevTools → Sources → Threads se ve el hilo `reporte.worker` durante la prueba del paso 3.

**Resultado medido** (misma prueba de 30 millones): con Worker la página se bloqueó como máximo 22 ms (el contador siguió avanzando); sin Worker se bloqueó 1 177 ms.

## Dónde están las funciones stateless / stateful / i18n

**Stateful (modifican datos, con transacción):**
- `MatriculaService.MatricularEstudianteAsync` (`cetproBack/src/CetproNicol.Application/Services/MatriculaService.cs`) — `POST /api/matriculas`, UI en `SolicitarComponent`.
- `MatriculaService.AprobarPagoAsync` (mismo archivo) — `PUT /api/pagos/{id}/aprobar`, UI en `PagosComponent` (admin).

**Stateless (solo consulta/cálculo):**
- `MatriculaService.CalcularDeudaEstudianteAsync` — `GET /api/matriculas/{id}/deuda`, UI en el diálogo "Ver deuda" de `MisCursosComponent`.
- `ContenidoService.VerificarAccesoContenidoAsync` (`ContenidoService.cs`) — `GET /api/contenidos/verificar-acceso`, UI en el chip "Verificar acceso" de `MisCursosComponent`.

**i18n (ngx-translate):**
- Archivos de traducción: `cetproFront/src/assets/i18n/{es,en}.json`.
- Configuración: `cetproFront/src/app/app.config.ts` (`provideTranslateService`).
- Selector de idioma: `shared/header/header.ts`.
- Textos traducidos: `Header`, `Login`, `Registro` y `SolicitarComponent` (el resto de pantallas admin quedó en español fijo, fuera del alcance pedido).

## Consumo de la API RENIEC desde el frontend

La verificación de DNI en `SolicitarComponent` llama directo a la API de RENIEC **desde Angular**, sin pasar por el backend .NET.

- **Dónde:** `ReniecService.buscarPorDni()` (`cetproFront/src/app/core/services/reniec.service.ts`) hace `GET https://api.apis.net.pe/v2/reniec/dni?numero={dni}` con `Authorization: Bearer {environment.reniecToken}`.
- **Token:** se configura en `environment.ts` / `environment.prod.ts` (clave `reniecToken`); reemplazar el placeholder `TU_TOKEN_AQUI` por un token real de apis.net.pe.
- **Disparo:** en `SolicitarComponent` (`solicitar.ts`), el campo `dni` del formulario se escucha con `debounceTime(500)` + `distinctUntilChanged()` + `filter` (solo dispara con 8 dígitos exactos), y llama a `verificarDni()`.
- **Interceptor:** `authInterceptor` solo agrega el JWT propio a peticiones hacia `environment.apiUrl`; la llamada a RENIEC no lleva ese header, para no pisar el `Authorization` que necesita RENIEC.

**Posible falla por CORS:** la API de RENIEC puede rechazar la petición hecha directo desde el navegador con un error de CORS (`No 'Access-Control-Allow-Origin' header...`), independientemente de si el token es válido — es una restricción del lado del servidor de RENIEC, no del código de este proyecto. Cuando eso ocurre, `catchError` lo captura y la UI cae al estado `no-encontrado`, dejando los campos Nombre/Apellido habilitados para completarlos manualmente. Si se necesita evitar ese error de CORS, la única solución real sería proxear la llamada a través del backend, lo cual queda fuera del alcance actual (se pidió explícitamente consumir RENIEC solo desde el frontend).

## Vista de países y lenguas (API de países)

Vista pública en `http://localhost:4200/paises` (no requiere login; hay enlace desde el login, el sidebar del admin y el menú del estudiante). Tiene dos listas desplegables, **Región** y **País**, y una tabla con **Idioma / Nombre nativo / Código ISO** del país elegido. Al elegir una región se recarga la lista de países; al elegir un país se muestra la tabla.

**Cómo se hizo:**
1. **Elección de la API.** `restcountries.com/v3.1` está deprecada (responde 301 a un JSON de error que pide migrar a la v5). La alternativa `apicountries.com` redirige (301) a **`https://countries.dev`**, que sí responde, no pide token, devuelve cada idioma con su `nativeName` y permite CORS (`access-control-allow-origin: *`, preflight 204), por lo que se consume directo desde Angular. La URL base está en `environment.countriesApiUrl` (`environment.ts` y `environment.prod.ts`).
2. **Regiones estáticas.** La API no tiene un endpoint que liste regiones, así que están fijas en `REGIONES_PAISES` (`cetproFront/src/app/core/services/paises.service.ts`): `americas`, `asia`, `europe`, `africa`, `oceania`, `antarctic`. Cada una lleva su clave de traducción.
3. **Servicio.** `PaisesService.getPorRegion(region)` hace `GET {countriesApiUrl}/region/{region}` y ordena los países por nombre. Modelos en `core/models/paises.models.ts`.
4. **Componente.** `features/paises/paises.ts` usa signals (la app no usa zone.js). Elegir una región dispara la carga mediante un `Subject` + `switchMap` (si se cambia de región antes de que responda la anterior, se descarta esa respuesta) y reinicia país y tabla. El país elegido se busca con un `computed` dentro de la lista ya cargada: la respuesta de la región ya trae los idiomas, así que no hace falta una segunda petición. Si la API falla, `catchError` muestra un mensaje y deja deshabilitada la lista de países.
5. **Ruta y textos.** Ruta `paises` en `app.routes.ts` (sin `authGuard`) y claves `PAISES.*` en `assets/i18n/{es,en}.json`, así que la vista respeta el idioma guardado. `authInterceptor` no agrega el JWT propio a esta llamada porque solo lo hace hacia `environment.apiUrl`.

**Capturas del flujo asíncrono** (cada cambio de lista dispara una llamada HTTP a la API de países):

1. **Región elegida.** La lista de regiones es estática (no hay llamada todavía).
   ![Lista de regiones](docs/capturas/02-paises-regiones.png)
2. **Países cargados.** Al elegir "América" se hizo `GET /region/americas` y el combo País se habilita con la respuesta.
   ![Países de la región](docs/capturas/03-paises-lista-por-region.png)
3. **País elegido.** Se muestra la tabla Idioma / Nombre nativo / Código ISO sin una segunda petición (los idiomas ya venían en la respuesta de la región).
   ![Perú](docs/capturas/04-paises-peru.png)
4. **País con varios idiomas.** Suiza tiene 4; Romansh no trae nombre nativo y se muestra "—".
   ![Suiza](docs/capturas/05-paises-suiza-varios-idiomas.png)
5. **Falla de la API.** `catchError` muestra el mensaje y deja deshabilitado el combo País.
   ![Error de la API](docs/capturas/06-paises-error-api.png)

**Nota:** al ser un servicio de terceros, si `countries.dev` cambia su formato o deja de estar disponible, el único punto a ajustar es `PaisesService` (y `countriesApiUrl`).

