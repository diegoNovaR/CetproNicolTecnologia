import json, ssl, urllib.request, urllib.error

BASE = "https://localhost:7260/api"
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def llamar(metodo, ruta, cuerpo=None, token=None):
    datos = json.dumps(cuerpo).encode("utf-8") if cuerpo is not None else None
    req = urllib.request.Request(BASE + ruta, data=datos, method=metodo)
    req.add_header("Content-Type", "application/json; charset=utf-8")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=60) as r:
            txt = r.read().decode("utf-8")
            return r.status, (json.loads(txt) if txt else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8")


def ok(estado, resp, que):
    if estado not in (200, 201):
        raise SystemExit(f"FALLO {que}: {estado} {resp}")
    return resp


est, r = llamar("POST", "/auth/login", {"email": "admin@cetpronicol.com", "password": "Admin123!"})
adm = ok(est, r, "login admin")["token"]
print("login admin OK")

# --- Áreas ---
areas = {}
for nombre, desc in [
    ("Administración y Negocios", "Cursos de gestión, contabilidad y herramientas de oficina."),
    ("Tecnología e Informática", "Cursos de programación y computación."),
]:
    areas[nombre] = ok(*llamar("POST", "/areas", {"nombre": nombre, "descripcion": desc}, adm), f"area {nombre}")["id"]
print("áreas:", len(areas))

# --- Cursos ---
cursos = {}
for nombre, area, desc in [
    ("Contabilidad Básica", "Administración y Negocios", "Fundamentos de contabilidad para pequeños negocios."),
    ("Excel Avanzado", "Administración y Negocios", "Fórmulas, tablas dinámicas y reportes."),
    ("Programación Web", "Tecnología e Informática", "HTML, CSS, JavaScript y desarrollo de aplicaciones web."),
]:
    cursos[nombre] = ok(*llamar("POST", "/cursos", {"areaId": areas[area], "nombre": nombre, "descripcion": desc}, adm), f"curso {nombre}")["id"]
print("cursos:", len(cursos))

# --- Planes ---
planes = {}
for clave, curso, tipo, meses, mat, pen in [
    ("conta", "Contabilidad Básica", "carrera_completa", 6, 80, 150),
    ("excel", "Excel Avanzado", "modulo", 3, 50, 120),
    ("web_carrera", "Programación Web", "carrera_completa", 6, 100, 180),
    ("web_modulo", "Programación Web", "modulo", 2, 60, 130),
]:
    planes[clave] = ok(
        *llamar("POST", "/planes-estudio", {"cursoId": cursos[curso], "tipo": tipo, "duracionMeses": meses, "precioMatricula": mat, "pensionMensual": pen}, adm),
        f"plan {clave}",
    )["id"]
print("planes:", len(planes))

# --- Estudiantes ---
estudiantes = {}
for clave, nombre, apellido, email, tel in [
    ("ana", "Ana", "Torres", "ana.torres@example.com", "987654321"),
    ("luis", "Luis", "Pérez", "luis.perez@example.com", "976543210"),
    ("maria", "María", "Gómez", "maria.gomez@example.com", "965432109"),
    ("carlos", "Carlos", "Ruiz", "carlos.ruiz@example.com", "954321098"),
]:
    r = ok(*llamar("POST", "/auth/registrar", {"nombre": nombre, "apellido": apellido, "email": email, "telefono": tel, "password": "Estudiante123!"}), f"registrar {clave}")
    estudiantes[clave] = r["usuarioId"]
print("estudiantes:", len(estudiantes))

# --- Matrículas ---
matriculas = {}
for clave, est_, plan in [
    ("ana_conta", "ana", "conta"),
    ("ana_excel", "ana", "excel"),
    ("luis_excel", "luis", "excel"),
    ("maria_web", "maria", "web_carrera"),
    ("carlos_web", "carlos", "web_modulo"),
]:
    matriculas[clave] = ok(*llamar("POST", "/matriculas", {"usuarioId": estudiantes[est_], "planEstudioId": planes[plan]}, adm), f"matricula {clave}")["id"]
print("matrículas:", len(matriculas))

# --- Aprobar algunos pagos (matrícula + primeras cuotas) ---
aprobar = {"ana_conta": [0, 1], "luis_excel": [0], "maria_web": [0, 1, 2]}
estado, pagos = llamar("GET", "/pagos", token=adm)
pagos = ok(estado, pagos, "listar pagos")
n = 0
for p in pagos:
    for clave, cuotas in aprobar.items():
        if p["matriculaId"] == matriculas[clave] and p["numeroCuota"] in cuotas:
            ok(*llamar("PUT", f"/pagos/{p['id']}/aprobar", token=adm), f"aprobar pago {p['id']}")
            n += 1
print("pagos aprobados:", n, "de", len(pagos), "pagos totales")

# --- Consulta pública de ejemplo ---
ok(*llamar("POST", "/consultas", {"nombreContacto": "Rosa Díaz", "telefono": "943210987", "email": "rosa.diaz@example.com", "areaId": areas["Tecnología e Informática"], "mensaje": "Quisiera información de horarios de Programación Web.", "origen": "web"}), "consulta")
print("consulta: 1")
