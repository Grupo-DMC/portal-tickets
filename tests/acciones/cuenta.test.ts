import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La cookie de sesión la controla cada prueba; la sesión se resuelve de verdad
// (lib/auth) contra la base simulada.
const jarra = new Map<string, { valor: string; opciones?: { maxAge?: number } }>();
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (n: string) => (jarra.has(n) ? { name: n, value: jarra.get(n)!.valor } : undefined),
    set: (n: string, valor: string, opciones?: { maxAge?: number }) => void jarra.set(n, { valor, opciones }),
    delete: (n: string) => void jarra.delete(n),
  })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((destino: string) => {
    throw new Error(`NEXT_REDIRECT:${destino}`);
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { cambiarClaveAction, cerrarOtrasSesionesAction, guardarDatosAction, quitarFotoAction, subirFotoAction } from "@/app/actions/cuenta";
import { GET } from "@/app/api/cuenta/foto/route";
import { autenticar, getSesion, reiniciarIntentos } from "@/lib/auth";
import { BASE_ID_CLIENTE } from "@/lib/data/db/usuarios";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { exigirEscrituraAcotada } from "@/lib/db/guardias";
import { CORREO_REPETIDO, FOTO_MAX_BYTES } from "@/lib/dmc/cuenta";
import { SesionCambiada, cambiarClave, cerrarOtrasSesiones, leerFicha, leerFoto } from "@/lib/dmc/servidor/cuenta";
import { MAX_INTENTOS_CLAVE, reiniciarFreno } from "@/lib/dmc/servidor/cuenta-freno";
import { rutaFoto } from "@/lib/dmc/servidor/foto";
import { COOKIE_SESION, firmarToken, verificarToken } from "@/lib/session";
import { BaseFalsa, crearMundo } from "../dobles/base-falsa";
import { conCuenta, jpegDePrueba, registrarCuenta, type CuentaConClave, type MundoCuenta } from "../dobles/cuenta";

const ACTUAL = "clave-actual-123";
const NUEVA = "Nueva-clave-segura-9";
const HASH = bcrypt.hashSync(ACTUAL, 4);

let base: BaseFalsa;
let registro: string[];
const mundo = () => base.mundo as MundoCuenta;
const cuenta = (id: number) => mundo().cuentas.find((c) => c.id === id) as CuentaConClave;
const foto = () => JSON.parse(JSON.stringify(mundo().cuentas)) as unknown;

async function entrar(id: number, recordar = false, version = cuenta(id).sesion_version) {
  jarra.set(COOKIE_SESION, { valor: await firmarToken(BASE_ID_CLIENTE + id, version, recordar) });
}
const tokenActual = () => verificarToken(jarra.get(COOKIE_SESION)?.valor);
const escrituras = () => base.registro.filter((r) => /\b(UPDATE|INSERT|DELETE)\b/.test(r.texto.replace(/WITH \([^)]*\)/g, "")));
const formulario = (contenido: Buffer, tipo = "image/jpeg") => {
  const f = new FormData();
  f.set("foto", new Blob([new Uint8Array(contenido)], { type: tipo }), "foto.jpg");
  return f;
};

beforeEach(() => {
  jarra.clear();
  reiniciarFreno();
  reiniciarIntentos();
  const m = conCuenta(crearMundo());
  for (const c of m.cuentas) c.password_hash = HASH;
  m.usuariosDmc = [{ id: 1, email: "mesa@dmc.test", password_hash: HASH, nombre: "Mesa", activo: true, sesion_version: 0, roles: "ADMIN" }];
  base = registrarCuenta(new BaseFalsa(m));
  fijarEjecutor(base);
  registro = [];
  for (const nivel of ["log", "warn", "error"] as const) {
    vi.spyOn(console, nivel).mockImplementation((...a: unknown[]) => void registro.push(a.map(String).join(" ")));
  }
});
afterEach(() => {
  fijarEjecutor(null);
  vi.restoreAllMocks();
});

describe("quién puede usar «Mi cuenta»", () => {
  const todas = () => [
    guardarDatosAction({ nombre: "Otra Persona", correo: "otra@a.test", telefono: "" }),
    cambiarClaveAction({ actual: ACTUAL, nueva: NUEVA, repetida: NUEVA }),
    cerrarOtrasSesionesAction(),
    subirFotoAction(formulario(jpegDePrueba())),
    quitarFotoAction(),
  ];

  it("sin sesión, todas las acciones van al login y no escriben", async () => {
    const r = await Promise.allSettled(todas());
    expect(r.map((x) => x.status === "rejected" && String(x.reason.message))).toEqual(Array(5).fill("NEXT_REDIRECT:/login"));
    expect(escrituras()).toEqual([]);
  });

  it("una cuenta de tienda y el personal DMC van a su propio inicio", async () => {
    await entrar(21);
    for (const x of await Promise.allSettled(todas())) expect(x.status === "rejected" && x.reason.message).toBe("NEXT_REDIRECT:/local");
    jarra.set(COOKIE_SESION, { valor: await firmarToken(1, 0, false) });
    for (const x of await Promise.allSettled(todas())) expect(x.status === "rejected" && x.reason.message).toBe("NEXT_REDIRECT:/mesa");
    expect(escrituras()).toEqual([]);
  });
});

describe("datos de la cuenta", () => {
  beforeEach(() => entrar(11));

  it("cambia SOLO la cuenta de la sesión y guarda el teléfono como +56 y 9 dígitos", async () => {
    const antes = mundo().cuentas.filter((c) => c.id !== 11).map((c) => ({ ...c }));
    // Ids colados en la petición: se ignoran.
    const entrada = { nombre: "  Ana   Nueva ", correo: " Ana.Nueva@A.test ", telefono: "9 8765 4321", cuentaId: 31, clienteId: 2 };
    const r = await guardarDatosAction(entrada);
    expect(r).toEqual({ ok: true, aviso: "Datos guardados. Desde ahora entras con el correo nuevo." });
    expect(cuenta(11)).toMatchObject({ nombre: "Ana Nueva", email: "ana.nueva@a.test", telefono: "+56987654321" });
    expect(mundo().cuentas.filter((c) => c.id !== 11)).toEqual(antes);
    for (const q of base.registro.filter((x) => x.tag.startsWith("cuenta."))) {
      expect(q.admin).toBe(false);
      if (q.params.cliente !== undefined) expect([q.params.cliente, q.params.cuenta]).toEqual([1, 11]);
    }
    for (const q of escrituras()) expect(() => exigirEscrituraAcotada(q.texto)).not.toThrow();
    // La sesión sigue viva y ya muestra los datos nuevos.
    expect((await getSesion())?.usuario).toMatchObject({ nombre: "Ana Nueva", correo: "ana.nueva@a.test", tel: "987654321" });
  });

  it("con el mismo correo no lo vuelve a comprobar, y el teléfono vacío se borra", async () => {
    const r = await guardarDatosAction({ nombre: "Ana Oficina", correo: "ADMIN.A@a.test", telefono: "" });
    expect(r).toEqual({ ok: true, aviso: "Datos guardados" });
    expect(cuenta(11)).toMatchObject({ email: "admin.a@a.test", telefono: null });
    expect(base.registro.some((x) => x.tag === "cuenta.correo.equipo")).toBe(false);
  });

  it("no toca el «usuario» con que entran las cuentas de local ni la contraseña", async () => {
    cuenta(11).usuario = "local-uno";
    await guardarDatosAction({ nombre: "Ana Oficina", correo: "nuevo@a.test", telefono: "911112222" });
    expect(cuenta(11)).toMatchObject({ usuario: "local-uno", password_hash: HASH, sesion_version: 0 });
    expect((await autenticar("local-uno", ACTUAL)).ok).toBe(true);
    expect((await autenticar("nuevo@a.test", ACTUAL)).ok).toBe(true);
  });

  it.each([
    [{ nombre: " A ", correo: "ana@a.test", telefono: "" }, "nombre"],
    [{ nombre: "A".repeat(121), correo: "ana@a.test", telefono: "" }, "nombre"],
    [{ nombre: "Ana", correo: "ana@a", telefono: "" }, "correo"],
    [{ nombre: "Ana", correo: "ana a@a.test", telefono: "" }, "correo"],
    // Pasa la regla simple del formulario, pero con él no se podría entrar.
    [{ nombre: "Ana", correo: "ana..x@a.test", telefono: "" }, "correo"],
    [{ nombre: "Ana", correo: `${"a".repeat(115)}@a.test`, telefono: "" }, "correo"],
    [{ nombre: "Ana", correo: "ana@a.test", telefono: "91234567" }, "telefono"],
    [{ nombre: "Ana", correo: "ana@a.test", telefono: "abcdefghi" }, "telefono"],
    [{ nombre: "Ana", correo: "ana@a.test", telefono: "+56912345678" }, "telefono"],
  ])("rechaza %o en el campo %s sin escribir", async (entrada, campo) => {
    const antes = foto();
    const r = await guardarDatosAction(entrada);
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.errores ?? {})).toEqual([campo]);
    expect(foto()).toEqual(antes);
    expect(escrituras()).toEqual([]);
  });

  it("una entrada que no es texto no rompe ni escribe", async () => {
    for (const mala of [null, 42, { nombre: 5, correo: [], telefono: {} }]) {
      expect((await guardarDatosAction(mala as never)).ok).toBe(false);
    }
    expect(escrituras()).toEqual([]);
  });

  it("correo de una cuenta de OTRA empresa: lo frena la restricción única, sin leerla", async () => {
    const antes = foto();
    const r = await guardarDatosAction({ nombre: "Ana Cambiada", correo: "ADMIN.B@b.test", telefono: "900000000" });
    expect(r).toEqual({ ok: false, aviso: CORREO_REPETIDO, errores: { correo: CORREO_REPETIDO } });
    expect(foto()).toEqual(antes);
    expect(base.registro.some((x) => x.params.cliente === 2)).toBe(false);
    expect(registro.join("\n")).not.toContain("admin.b@b.test");
  });

  it("correo del equipo DMC (seguridad.usuario): también está ocupado", async () => {
    const r = await guardarDatosAction({ nombre: "Ana", correo: "mesa@dmc.test", telefono: "" });
    expect(!r.ok && r.errores?.correo).toBe(CORREO_REPETIDO);
    expect(cuenta(11).email).toBe("admin.a@a.test");
  });

  it("la ficha es la de la cuenta: con otra empresa no entrega nada", async () => {
    expect(await leerFicha({ cuentaId: 11, clienteId: 1 })).toEqual({ ultimoAcceso: "2031-03-13T18:05:00", creada: "2030-07-02T09:00:00" });
    expect(await leerFicha({ cuentaId: 31, clienteId: 1 })).toEqual({ ultimoAcceso: null, creada: null });
  });
});

describe("contraseña", () => {
  beforeEach(() => entrar(11, true));
  const pedir = (actual: string, nueva: string, repetida = nueva) => cambiarClaveAction({ actual, nueva, repetida });

  it("cambia el hash (costo 12), sube la versión, revoca las sesiones propias y re-firma la cookie", async () => {
    cuenta(11).debe_cambiar_password = true;
    const vieja = jarra.get(COOKIE_SESION)!.valor;
    const r = await pedir(ACTUAL, NUEVA);
    expect(r.ok).toBe(true);
    expect(cuenta(11).password_hash).toMatch(/^\$2[ab]\$12\$/);
    expect(await bcrypt.compare(NUEVA, cuenta(11).password_hash)).toBe(true);
    expect(cuenta(11)).toMatchObject({ sesion_version: 1, debe_cambiar_password: false });
    expect(base.registro.find((x) => x.tag === "cuenta.clave.guardar")!.texto).toMatch(/debe_cambiar_password = 0, sesion_version = sesion_version \+ 1/);
    // Solo las sesiones de sys_clientes de ESTA cuenta.
    expect(mundo().sesionesPortal.map((s) => s.revocada)).toEqual([true, true, false, false, false]);
    expect(mundo().cuentas.filter((c) => c.id !== 11).every((c) => c.password_hash === HASH && c.sesion_version === 0)).toBe(true);
    // La cookie nueva vale (y conserva «Recordarme»); la anterior ya no.
    expect(await tokenActual()).toMatchObject({ uid: BASE_ID_CLIENTE + 11, sv: 1, rec: true });
    expect(jarra.get(COOKIE_SESION)!.opciones?.maxAge).toBeGreaterThan(0);
    expect(await getSesion()).not.toBeNull();
    jarra.set(COOKIE_SESION, { valor: vieja });
    expect(await getSesion()).toBeNull();
    for (const q of escrituras()) expect(() => exigirEscrituraAcotada(q.texto)).not.toThrow();
    expect(registro.join("\n")).not.toContain(NUEVA);
    expect(registro.join("\n")).not.toContain(ACTUAL);
  });

  it("con la actual incorrecta no cambia nada ni re-firma", async () => {
    const cookie = jarra.get(COOKIE_SESION)!.valor;
    const r = await pedir("no-es-la-clave", NUEVA);
    expect(!r.ok && r.errores?.actual).toBe("La contraseña actual no es correcta.");
    expect(cuenta(11)).toMatchObject({ password_hash: HASH, sesion_version: 0 });
    expect(escrituras()).toEqual([]);
    expect(jarra.get(COOKIE_SESION)!.valor).toBe(cookie);
    expect(registro.join("\n")).not.toContain("no-es-la-clave");
  });

  it.each([
    ["corta", "Abc-12345"],
    ["igual al correo", "admin.a@a.test"],
    ["igual a la actual", ACTUAL],
    ["de más de 72 bytes", "ñ".repeat(37)],
  ])("rechaza una nueva %s", async (_n, nueva) => {
    const r = await pedir(ACTUAL, nueva);
    expect(!r.ok && r.errores?.nueva).toBeTruthy();
    expect(cuenta(11).sesion_version).toBe(0);
    expect(base.registro.some((x) => x.tag === "cuenta.clave")).toBe(false);
  });

  it("rechaza una nueva igual a la parte del correo antes de la @", async () => {
    cuenta(11).email = "administracion@a.test";
    const r = await pedir(ACTUAL, "Administración");
    expect(!r.ok && r.errores?.nueva).toContain("distinta de tu correo");
  });

  it("exige la actual y que las dos nuevas coincidan", async () => {
    const a = await pedir("", NUEVA);
    expect(!a.ok && a.errores?.actual).toBe("Escribe tu contraseña actual.");
    const b = await pedir(ACTUAL, NUEVA, `${NUEVA}x`);
    expect(!b.ok && b.errores?.nueva).toContain("coinciden");
    expect(escrituras()).toEqual([]);
  });

  it("frena los intentos sobre la contraseña actual, incluso con la correcta", async () => {
    for (let i = 0; i < MAX_INTENTOS_CLAVE; i++) await pedir(`mala-${i}-xxxx`, NUEVA);
    const r = await pedir(ACTUAL, NUEVA);
    expect(!r.ok && r.aviso).toContain("Demasiados intentos");
    expect(cuenta(11).password_hash).toBe(HASH);
    // El freno es por cuenta.
    await entrar(31);
    expect((await pedir(ACTUAL, NUEVA)).ok).toBe(true);
  });

  it("si la base falla al guardar, no queda nada a medias y la clave no llega al log", async () => {
    base.registrar({ "cuenta.sesiones.revocar": { fn: () => { throw new Error("permiso denegado en portal.sesion"); } } });
    const cookie = jarra.get(COOKIE_SESION)!.valor;
    const r = await pedir(ACTUAL, NUEVA);
    expect(r.ok).toBe(false);
    expect(cuenta(11)).toMatchObject({ password_hash: HASH, sesion_version: 0 });
    expect(jarra.get(COOKIE_SESION)!.valor).toBe(cookie);
    expect(registro.join("\n")).toContain("permiso denegado");
    expect(registro.join("\n")).not.toContain(NUEVA);
    expect(registro.join("\n")).not.toContain(ACTUAL);
    expect(registro.join("\n")).not.toContain("$2b$12$");
  });

  it("si la versión de sesión cambió mientras tanto, no se escribe ni se revive la sesión", async () => {
    cuenta(11).sesion_version = 5;
    const t = { cuentaId: 11, clienteId: 1 };
    await expect(cambiarClave(t, 4, ACTUAL, NUEVA)).rejects.toBeInstanceOf(SesionCambiada);
    await expect(cerrarOtrasSesiones(t, 4)).rejects.toBeInstanceOf(SesionCambiada);
    expect(cuenta(11)).toMatchObject({ password_hash: HASH, sesion_version: 5 });
    expect(mundo().sesionesPortal.every((s) => !s.revocada)).toBe(true);
  });
});

describe("cerrar en los demás equipos", () => {
  it("sube la versión, revoca las sesiones propias y esta sigue abierta", async () => {
    await entrar(11);
    const vieja = jarra.get(COOKIE_SESION)!.valor;
    expect((await cerrarOtrasSesionesAction()).ok).toBe(true);
    expect(cuenta(11)).toMatchObject({ sesion_version: 1, password_hash: HASH });
    expect(cuenta(31).sesion_version).toBe(0);
    expect(mundo().sesionesPortal.map((s) => s.revocada)).toEqual([true, true, false, false, false]);
    expect(await tokenActual()).toMatchObject({ sv: 1, rec: false });
    expect(await getSesion()).not.toBeNull();
    jarra.set(COOKIE_SESION, { valor: vieja });
    expect(await getSesion()).toBeNull();
  });
});

describe("foto", () => {
  beforeEach(() => entrar(11));

  it("guarda el JPEG en la cuenta propia y la ruta cambia con cada foto", async () => {
    expect(await rutaFoto({ cuentaId: 11, clienteId: 1 })).toBeUndefined();
    expect(await subirFotoAction(formulario(jpegDePrueba()))).toEqual({ ok: true, aviso: "Foto actualizada" });
    const primera = await rutaFoto({ cuentaId: 11, clienteId: 1 });
    expect(primera).toMatch(/^\/api\/cuenta\/foto\?v=\d+-\d+$/);
    await subirFotoAction(formulario(jpegDePrueba(256, 256, 64)));
    expect(await rutaFoto({ cuentaId: 11, clienteId: 1 })).not.toBe(primera);
    expect(Object.keys(mundo().fotos)).toEqual(["11"]);
    for (const q of escrituras()) expect(() => exigirEscrituraAcotada(q.texto)).not.toThrow();
  });

  it.each([
    ["un PNG que dice ser JPEG", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])],
    ["un SVG", Buffer.from("<svg onload=alert(1)></svg>")],
    ["otras medidas", jpegDePrueba(512, 512)],
    ["no cuadrada", jpegDePrueba(256, 200)],
    ["cortada", jpegDePrueba().subarray(0, 40)],
    ["demasiado pesada", jpegDePrueba(256, 256, FOTO_MAX_BYTES)],
    ["vacía", Buffer.alloc(0)],
  ])("rechaza %s sin escribir", async (_n, contenido) => {
    const r = await subirFotoAction(formulario(contenido));
    expect(!r.ok && r.errores?.foto).toBeTruthy();
    expect(mundo().fotos).toEqual({});
    expect(escrituras()).toEqual([]);
  });

  it("rechaza una petición sin archivo", async () => {
    const f = new FormData();
    f.set("foto", "no-es-un-archivo");
    expect((await subirFotoAction(f)).ok).toBe(false);
    expect((await subirFotoAction({} as FormData)).ok).toBe(false);
    expect(escrituras()).toEqual([]);
  });

  it("GET /api/cuenta/foto entrega solo la foto de la cuenta de la sesión", async () => {
    const de = { 11: jpegDePrueba(256, 256, 11), 31: jpegDePrueba(256, 256, 31) };
    await subirFotoAction(formulario(de[11]));
    const r = await GET();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/jpeg");
    expect(r.headers.get("Cache-Control")).toContain("private");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(Buffer.from(await r.arrayBuffer())).toEqual(de[11]);
    // Otra cuenta (de la misma o de otra empresa) no la ve.
    await entrar(31);
    expect((await GET()).status).toBe(404);
    await subirFotoAction(formulario(de[31]));
    expect(Buffer.from(await (await GET()).arrayBuffer())).toEqual(de[31]);
    await entrar(21);
    expect((await GET()).status).toBe(404);
    expect(await leerFoto({ cuentaId: 31, clienteId: 1 })).toBeNull();
  });

  it("GET sin sesión o como personal DMC responde 404", async () => {
    jarra.clear();
    expect((await GET()).status).toBe(404);
    jarra.set(COOKIE_SESION, { valor: await firmarToken(1, 0, false) });
    expect((await GET()).status).toBe(404);
  });

  it("quitar borra solo la propia, con la única forma de borrado permitida", async () => {
    mundo().fotos = { 11: { mime: "image/jpeg", contenido: jpegDePrueba(), marca: "2031-01-01T00:00:00" }, 31: { mime: "image/jpeg", contenido: jpegDePrueba(), marca: "2031-01-01T00:00:00" } };
    expect(await quitarFotoAction()).toEqual({ ok: true, aviso: "Foto quitada" });
    expect(Object.keys(mundo().fotos)).toEqual(["31"]);
    const borrado = base.registro.find((x) => x.tag === "cuenta.foto.quitar")!;
    expect(borrado.params).toMatchObject({ cuenta: 11, cliente: 1 });
    expect(() => exigirEscrituraAcotada(borrado.texto)).not.toThrow();
  });
});
