import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerR2, origenR2 } from "@/lib/adjuntos/r2-config";
import { ACCEPT_ADJUNTOS, disposicion, tipoDeclarado } from "@/lib/adjuntos/tipos";
import { validarSolicitud } from "@/lib/dmc/reporte";
import { movimientos, type Ticket } from "@/lib/dmc/tickets";
import { R2_PRUEBA } from "../dobles/formulario";

// Configuración de Cloudflare R2, aviso al arrancar, tipos declarados por el navegador,
// cabeceras de descarga y la validación de «Nueva solicitud». Sin red ni base.

const BASE = { DB_SERVER: "srv.ejemplo.test", DB_NAME: "base_ficticia", DB_USER: "usuario_ficticio", DB_PASSWORD: "clave-ficticia", SESSION_SECRET: "s".repeat(40) };
const VACIAS = { R2_ACCOUNT_ID: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET: "", R2_JURISDICTION: "", ADJUNTOS_DIR: "" };
const definir = (v: Record<string, string>) => { for (const [k, x] of Object.entries(v)) vi.stubEnv(k, x); };
async function problemas(v: Record<string, string>) {
  definir({ ...VACIAS, ...BASE, ...v });
  vi.resetModules();
  return (await import("@/lib/env")).problemasDeEntorno();
}

beforeEach(() => vi.unstubAllEnvs());
afterEach(() => vi.unstubAllEnvs());

describe("configuración de R2", () => {
  it("sin variables R2_* se usa el disco; con las cuatro, R2", () => {
    expect(leerR2({})).toEqual({ estado: "sin" });
    const r = leerR2(R2_PRUEBA);
    expect(r).toMatchObject({ estado: "ok", config: { bucket: "adjuntos-prueba", origen: `https://${R2_PRUEBA.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` } });
  });

  it("la jurisdicción cambia el host; una inventada no vale", () => {
    expect(origenR2({ ...R2_PRUEBA, R2_JURISDICTION: "EU" })).toBe(`https://${R2_PRUEBA.R2_ACCOUNT_ID}.eu.r2.cloudflarestorage.com`);
    expect(leerR2({ ...R2_PRUEBA, R2_JURISDICTION: "marte" }).estado).toBe("mal");
  });

  it("a medias o con valores mal puestos: error claro, nunca vuelve al disco en silencio", () => {
    const r = leerR2({ R2_ACCOUNT_ID: R2_PRUEBA.R2_ACCOUNT_ID, R2_BUCKET: "adjuntos" });
    expect(r.estado).toBe("mal");
    expect(r.estado === "mal" && r.problemas.join(" ")).toMatch(/R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY/);
    expect(leerR2({ ...R2_PRUEBA, R2_ACCOUNT_ID: "https://algo.r2.cloudflarestorage.com" }).estado).toBe("mal");
    expect(leerR2({ ...R2_PRUEBA, R2_BUCKET: "Mi_Bucket" }).estado).toBe("mal");
  });

  it("al arrancar: R2 completo no exige ADJUNTOS_DIR; sin R2 sí; R2 a medias es un problema", async () => {
    expect(await problemas(R2_PRUEBA)).toEqual([]);
    expect((await problemas({})).join("\n")).toMatch(/ADJUNTOS_DIR/);
    expect(await problemas({ ADJUNTOS_DIR: "/tmp/adjuntos" })).toEqual([]);
    const p = await problemas({ ADJUNTOS_DIR: "/tmp/adjuntos", R2_BUCKET: "adjuntos" });
    expect(p.join("\n")).toMatch(/R2 incompleta/);
  });

  it("next.config.ts permite el host de R2 en img-src, media-src y connect-src, y el video local (blob:)", async () => {
    definir({ ...VACIAS, ...R2_PRUEBA });
    vi.resetModules();
    const conf = (await import("@/next.config")).default;
    const csp = (await conf.headers!())[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    const origen = `https://${R2_PRUEBA.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    for (const d of ["img-src", "media-src", "connect-src"]) expect(csp).toMatch(new RegExp(`${d} [^;]*${origen.replace(/\./g, "\\.")}`));
    expect(csp).toMatch(/media-src 'self' blob:/);
    definir(VACIAS);
    vi.resetModules();
    const sin = (await import("@/next.config")).default;
    const csp2 = (await sin.headers!())[0].headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp2).not.toMatch(/r2\.cloudflarestorage/);
    expect(csp2).toMatch(/media-src 'self' blob:/);
  });
});

describe("tipo declarado antes de subir", () => {
  it("HEIC y MOV con tipo vacío se reconocen por la extensión", () => {
    expect(tipoDeclarado("IMG_0001.HEIC", "")).toBe("image/heic");
    expect(tipoDeclarado("video.mov", "")).toBe("video/quicktime");
    expect(tipoDeclarado("foto.jpg", "image/jpeg")).toBe("image/jpeg");
    expect(ACCEPT_ADJUNTOS).toMatch(/\.heic/);
  });
  it("SVG, PDF y lo desconocido no", () => {
    expect(tipoDeclarado("x.svg", "image/svg+xml")).toBeNull();
    expect(tipoDeclarado("x.pdf", "application/pdf")).toBeNull();
    expect(tipoDeclarado("constructor", "")).toBeNull();
  });
});

describe("Content-Disposition de un adjunto", () => {
  it("inline para lo que el navegador muestra, descarga para HEIC y lo desconocido", () => {
    expect(disposicion("image/jpeg", "foto.jpg")).toMatch(/^inline; filename="foto\.jpg"/);
    expect(disposicion("image/heic", "foto.heic")).toMatch(/^attachment;/);
    expect(disposicion("text/html", "x.html")).toMatch(/^attachment;/);
  });
  it("el nombre no puede romper la cabecera", () => {
    const d = disposicion("image/png", 'año "raro"\r\n; x=1.png');
    expect(d).not.toMatch(/[\r\n]/);
    expect(d).toMatch(/filename="ano _raro____ x_1\.png"/);
    expect(d).toMatch(/filename\*=UTF-8''a%C3%B1o%20%22raro%22%0D%0A%3B%20x%3D1\.png/);
  });
});

describe("validación de Nueva solicitud", () => {
  const ok = { sucursal: "101", tipos: ["falsa"], urgencia: "media", descripcion: "La antena suena sola", nombre: "Ana", telefono: "9 8765 4321", anterior: null };
  it("los archivos son opcionales y no hay equipo ni 'desde cuándo'", () => {
    const v = validarSolicitud(ok, 0);
    expect(v).toMatchObject({ ok: true, datos: { sucursal: 101, serie: "", desde: "", telefono: "987654321" } });
  });
  it("marca cada campo con el texto del prototipo", () => {
    const v = validarSolicitud({ sucursal: "", tipos: [], urgencia: "toString", descripcion: "corta", nombre: "A", telefono: "123", anterior: null }, 7);
    expect(v.ok).toBe(false);
    expect(!v.ok && v.errores).toEqual({
      tienda: "Elige la tienda.", tipo: "Elige al menos un tipo de falla.", prio: "Elige la prioridad.",
      desc: "Describe el problema (mínimo 10 caracteres).", nom: "Indica quién recibe al técnico.", tel: "El teléfono debe tener 9 dígitos.", files: "Máximo 6 archivos.",
    });
  });
});

describe("cierre automático guardado por la mesa", () => {
  const H = 3600e3;
  const t = (o: Partial<Ticket>): Ticket => ({
    id: "TKT-2031-0009", creado: 0, tienda: "101", tipo: "falsa", prio: "media", serie: "", desc: "x", contacto: { nombre: "", tel: "" },
    tecnico: "Técnico", asignado: H, visita: 2 * H, resuelto: 10 * H, test: false, coment: [], ...o,
  });
  const ultimo = (x: Ticket) => movimientos(x, 200 * H, "Ana").at(-1)!;
  it("con cierreAuto se ve como cierre automático, no como 'Cerrado por DMC'", () => {
    expect(ultimo(t({ cerrado: 82 * H, cierreAuto: true }))).toMatchObject({ txt: "Cerrado automáticamente a las 72 h", fecha: 82 * H });
    expect(ultimo(t({ cerrado: 30 * H }))).toMatchObject({ txt: "Cerrado por DMC" });
    expect(ultimo(t({ cerrado: 30 * H, cerradoPor: "Ana Oficina" }))).toMatchObject({ txt: "Cerrado. Ana Oficina confirmó la solución" });
  });
});
