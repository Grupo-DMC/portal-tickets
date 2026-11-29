import { z } from "zod";

// Formulario de acceso. Llega como FormData: el esquema mira los strings ya
// extraídos, sobre todo para no gastar un bcrypt en una contraseña absurda.

export const entradaLogin = z.object({
  mail: z.string().trim().toLowerCase().max(120).pipe(z.email()),
  pass: z.string().min(1).max(128),
  recordar: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});
