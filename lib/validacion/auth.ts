import { z } from "zod";

// Formulario de acceso. Llega como FormData: el esquema mira los strings ya
// extraídos, sobre todo para no gastar un bcrypt en una contraseña absurda.
//
// `mail` es un correo o, en las cuentas de local de sys_clientes, su usuario (sin @:
// letras, números, punto y guion, de 4 a 40; la misma regla que sys_clientes).
const USUARIO = /^[a-z0-9.-]{4,40}$/;

export const entradaLogin = z.object({
  mail: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .refine((v) => (v.includes("@") ? z.email().safeParse(v).success : USUARIO.test(v))),
  pass: z.string().min(1).max(128),
  recordar: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});
