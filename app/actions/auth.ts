"use server";

import { redirect } from "next/navigation";
import { MAX_INTENTOS, autenticar, cerrarSesion, crearSesion, inicioDe } from "@/lib/auth";
import { permisosDeRoles } from "@/lib/permisos";
import { log } from "@/lib/log";
import { borrarSucursal } from "@/lib/sucursal";
import { validar } from "@/lib/validacion/comun";
import { entradaLogin } from "@/lib/validacion/auth";

export type LoginState = { error?: string };

// Mensaje único para credenciales malas: no distingue entre correo inexistente,
// contraseña incorrecta y cuenta desactivada, para no confirmar qué correos existen.
const BLOQUEADA =
  "Cuenta bloqueada por 15 minutos por exceso de intentos. Intenta más tarde o contacta a tu ejecutivo de cuenta.";
const credencialesInvalidas = (restantes: number) =>
  `Correo o contraseña incorrectos. Te quedan ${restantes} intentos antes de que la cuenta se bloquee por 15 minutos.`;

export async function loginAction(_: LoginState, fd: FormData): Promise<LoginState> {
  const v = validar(entradaLogin, { mail: fd.get("mail"), pass: fd.get("pass"), recordar: fd.get("recordar") }, "login");
  // Un correo o una clave de largo absurdo no pueden ser de nadie: se rechazan sin consultar nada.
  if (!v.ok) return { error: credencialesInvalidas(MAX_INTENTOS - 1) };

  let destino = "/dashboard";
  try {
    const r = await autenticar(v.datos.mail, v.datos.pass);
    if (!r.ok) return { error: r.bloqueado ? BLOQUEADA : credencialesInvalidas(r.restantes) };
    await crearSesion(r.usuario.id, r.sesionVersion, v.datos.recordar);
    destino = inicioDe(permisosDeRoles(r.usuario.roles));
  } catch (err) {
    // Entorno mal configurado o base inalcanzable. El detalle va al log; al
    // usuario solo se le dice que avise, sin filtrar hosts, bases ni credenciales.
    log.error("login", { err });
    return { error: "No se pudo validar el acceso. Avisa al administrador del sistema." };
  }

  // redirect() lanza por dentro: tiene que quedar fuera del try/catch.
  redirect(destino);
}

export async function logoutAction() {
  await cerrarSesion();
  await borrarSucursal();
  redirect("/login");
}
