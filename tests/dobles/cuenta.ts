// Consultas de «Mi cuenta» para el doble de la base. Aplican los mismos filtros que el
// texto SQL pide (cuenta y empresa de la sesión) e imitan lo que hace la base:
// el correo único entre TODAS las cuentas de cliente (uq_usuario_cliente_email).

import type { BaseFalsa, FCuenta, Mundo } from "./base-falsa";

export interface FFoto { mime: string; contenido: Uint8Array; marca: string }
export interface FSesionPortal { cuenta_tipo: "C" | "E"; cuenta_id: number; cliente_id: number | null; revocada: boolean }
export type CuentaConClave = FCuenta & { debe_cambiar_password?: boolean };
export type MundoCuenta = Mundo & { fotos: Record<number, FFoto>; sesionesPortal: FSesionPortal[]; relojFoto: number };

export const conCuenta = (m: Mundo): MundoCuenta =>
  Object.assign(m, {
    fotos: {},
    sesionesPortal: [
      { cuenta_tipo: "C", cuenta_id: 11, cliente_id: 1, revocada: false },
      { cuenta_tipo: "C", cuenta_id: 11, cliente_id: 1, revocada: false },
      { cuenta_tipo: "C", cuenta_id: 21, cliente_id: 1, revocada: false },
      { cuenta_tipo: "C", cuenta_id: 31, cliente_id: 2, revocada: false },
      // Un id repetido en la tabla del equipo DMC: no se debe tocar.
      { cuenta_tipo: "E", cuenta_id: 11, cliente_id: null, revocada: false },
    ] satisfies FSesionPortal[],
    relojFoto: 0,
  });

const propia = (m: Mundo, p: Record<string, unknown>) =>
  m.cuentas.find((c) => c.id === Number(p.cuenta) && c.cliente_id === Number(p.cliente)) as CuentaConClave | undefined;

const violacionUnica = () => Object.assign(new Error("Violation of UNIQUE KEY constraint 'uq_usuario_cliente_email'."), { name: "RequestError", number: 2627 });

export function registrarCuenta(base: BaseFalsa): BaseFalsa {
  const mc = (m: Mundo) => m as MundoCuenta;
  return base.registrar({
    "cuenta.ficha": { fn: (p, m) => (propia(m, p) ? [{ ultimo_acceso: "2031-03-13T18:05:00", creada: "2030-07-02T09:00:00" }] : []) },
    "cuenta.foto.version": {
      fn: (p, m) => {
        const f = propia(m, p) && mc(m).fotos[Number(p.cuenta)];
        return f ? [{ marca: f.marca, bytes: f.contenido.length }] : [];
      },
    },
    "cuenta.foto.leer": {
      fn: (p, m) => {
        const f = propia(m, p) && mc(m).fotos[Number(p.cuenta)];
        return f ? [{ mime: f.mime, contenido: Buffer.from(f.contenido) }] : [];
      },
    },
    "cuenta.bloquear": { fn: (p, m) => { const c = propia(m, p); return c ? [{ email: c.email, activo: c.activo }] : []; } },
    // seguridad.usuario (equipo DMC) no tiene empresa.
    "cuenta.correo.equipo": { ambito: "libre", fn: (p, m) => [{ n: m.usuariosDmc.filter((u) => u.email.toLowerCase() === String(p.email).toLowerCase()).length }] },
    "cuenta.datos": {
      fn: (p, m) => {
        const c = propia(m, p);
        if (!c) return [];
        if (m.cuentas.some((o) => o.id !== c.id && o.email.toLowerCase() === String(p.email).toLowerCase())) throw violacionUnica();
        c.nombre = String(p.nombre);
        c.email = String(p.email);
        return [];
      },
    },
    "cuenta.telefono": { fn: (p, m) => { const c = propia(m, p); if (c) c.telefono = p.telefono === null ? null : String(p.telefono); return []; } },
    "cuenta.clave": { fn: (p, m) => { const c = propia(m, p); return c ? [{ password_hash: c.password_hash, sesion_version: c.sesion_version, activo: c.activo }] : []; } },
    "cuenta.clave.guardar": {
      fn: (p, m) => {
        const c = propia(m, p);
        if (!c || !c.activo || c.sesion_version !== Number(p.version)) return [{ n: 0 }];
        c.password_hash = String(p.hash);
        c.debe_cambiar_password = false;
        c.sesion_version += 1;
        return [{ n: 1 }];
      },
    },
    "cuenta.sesiones.subir": {
      fn: (p, m) => {
        const c = propia(m, p);
        if (!c || !c.activo || c.sesion_version !== Number(p.version)) return [{ n: 0 }];
        c.sesion_version += 1;
        return [{ n: 1 }];
      },
    },
    "cuenta.sesiones.revocar": {
      fn: (p, m) => {
        for (const s of mc(m).sesionesPortal) {
          if (s.cuenta_tipo === "C" && s.cuenta_id === Number(p.cuenta) && s.cliente_id === Number(p.cliente)) s.revocada = true;
        }
        return [];
      },
    },
    "cuenta.foto.guardar": {
      fn: (p, m) => {
        if (!propia(m, p)) return [];
        const marca = `2031-03-14T10:00:${String((mc(m).relojFoto += 1)).padStart(2, "0")}`;
        mc(m).fotos[Number(p.cuenta)] = { mime: "image/jpeg", contenido: new Uint8Array(p.contenido as Buffer), marca };
        return [];
      },
    },
    // El texto del DELETE es fijo (no admite más filtros): la propiedad la verificó
    // `cuenta.bloquear` en la misma transacción y la base aplica la seguridad por fila.
    "cuenta.foto.quitar": {
      ambito: "libre",
      fn: (p, m) => {
        if (p.cliente === undefined) throw new Error("El borrado de la foto debe declarar la empresa (@cliente).");
        delete mc(m).fotos[Number(p.cuenta)];
        return [];
      },
    },
  });
}

/** Un JPEG mínimo (cabecera, medidas, datos y cierre) con las medidas pedidas. */
export function jpegDePrueba(ancho = 256, alto = 256, relleno = 32): Buffer {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const sos = [0xff, 0xda, 0x00, 0x0c, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0];
  return Buffer.concat([Buffer.from([0xff, 0xd8, ...app0, ...sof, ...sos]), Buffer.alloc(relleno, 0x2a), Buffer.from([0xff, 0xd9])]);
}
