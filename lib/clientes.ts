/* Clientes de DMC y los locales que tienen con nosotros.
   Se empieza con PUMA; para sumar otro cliente basta agregar una entrada a CLIENTES.
   El logo se busca solo en public/clientes/<id>.(svg|png|webp); si no existe se
   muestra un wordmark de respaldo (ver app/(app)/cliente/page.tsx). */

export type TipoLocal = "Mall" | "Outlet";

export type LocalCliente = {
  region: string;
  comuna: string;
  nombre: string;
  tipo: TipoLocal;
};

export type Cliente = {
  id: string;
  nombre: string;       // nombre comercial, se muestra en grande
  razon: string;        // descriptor bajo el nombre
  acento: string;       // color de marca para el wordmark de respaldo
  locales: LocalCliente[];
};

const L = (region: string, comuna: string, nombre: string, tipo: TipoLocal): LocalCliente => ({ region, comuna, nombre, tipo });

export const CLIENTES: Cliente[] = [
  {
    id: "puma",
    nombre: "PUMA",
    razon: "Puma Chile · Tiendas con equipos de protección DMC",
    acento: "#e4002b",
    locales: [
      L("Región de Antofagasta", "Antofagasta", "Mall Plaza Antofagasta", "Mall"),
      L("Región de Antofagasta", "Calama", "Mall Plaza Calama", "Mall"),
      L("Región de Atacama", "Copiapó", "Mall Plaza Copiapó", "Mall"),
      L("Región de Coquimbo", "La Serena", "Mall Plaza La Serena", "Mall"),
      L("Región de Coquimbo", "Coquimbo", "Arauco Premium Outlet Coquimbo", "Outlet"),
      L("Región Metropolitana", "Huechuraba", "Mall Plaza Norte", "Mall"),
      L("Región Metropolitana", "Providencia", "Costanera Center", "Mall"),
      L("Región Metropolitana", "Las Condes", "Mall Plaza Los Dominicos", "Mall"),
      L("Región Metropolitana", "La Reina", "Mall Plaza Egaña", "Mall"),
      L("Región Metropolitana", "Estación Central", "Mall Plaza Alameda", "Mall"),
      L("Región Metropolitana", "Estación Central", "Arauco Estación", "Outlet"),
      L("Región Metropolitana", "Cerrillos", "Mall Plaza Oeste", "Mall"),
      L("Región Metropolitana", "La Florida", "Mall Plaza Vespucio", "Mall"),
      L("Región Metropolitana", "Puente Alto", "Mall Plaza Tobalaba", "Mall"),
      L("Región Metropolitana", "Puente Alto", "Vivo Outlet Los Toros", "Outlet"),
      L("Región Metropolitana", "Puente Alto", "Puma Núcleo Puente", "Outlet"),
      L("Región de O'Higgins", "Rancagua", "Mall Outlet Rancagua", "Outlet"),
      L("Región del Maule", "Talca", "Mall Plaza Maule", "Mall"),
      L("Región de Ñuble", "Chillán", "Mall Arauco Chillán", "Mall"),
      L("Región del Biobío", "Concepción", "Mall Plaza Premium Outlets Concepción (ex Mirador Bío-Bío)", "Outlet"),
      L("Región de Los Ríos", "Valdivia", "Mall Paseo Valdivia", "Mall"),
      L("Región de Los Lagos", "Puerto Montt", "Mall Paseo Costanera P.M.", "Mall"),
      L("Región de Los Lagos", "Puerto Montt", "Outlet Paseo Alerce", "Outlet"),
    ],
  },
];

/* Cliente activo del portal. Hoy es fijo (PUMA); al conectar el login por cliente
   se resolverá desde la sesión. */
export const clienteActivo = (): Cliente => CLIENTES[0];

/** Locales agrupados por región, en el orden en que aparecen en el listado. */
export function porRegion(locales: LocalCliente[]): [string, LocalCliente[]][] {
  const m = new Map<string, LocalCliente[]>();
  for (const l of locales) m.set(l.region, [...(m.get(l.region) ?? []), l]);
  return [...m];
}
