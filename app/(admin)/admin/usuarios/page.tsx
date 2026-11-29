import type { Metadata } from "next";
import { PageHead } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";
import { MODULOS, MODULOS_ADMIN, permisosDeRoles } from "@/lib/permisos";
import { listarUsuariosPortal } from "@/lib/repo";
import { ETIQUETA_ROL, ROLES } from "@/lib/roles";

export const metadata: Metadata = { title: "Administración · Usuarios y permisos" };
export const dynamic = "force-dynamic";

export default async function AdminUsuarios() {
  // Permiso propio: un coordinador entra al panel pero no a esta pantalla.
  await exigirAdmin("admin.usuarios");
  const usuarios = await listarUsuariosPortal();
  const porRol = Object.fromEntries(ROLES.map((r) => [r, new Set(permisosDeRoles([r]))])) as Record<(typeof ROLES)[number], Set<string>>;
  const modulos = [...MODULOS_ADMIN, ...MODULOS];

  return (
    <>
      <PageHead kicker="Administración DMC · Accesos" title="Usuarios y permisos" />

      <section className="panel mb-3.5 overflow-hidden">
        <div className="flex items-baseline justify-between px-4 py-3.5">
          <h5 className="sec-title">Cuentas</h5>
          <span className="text-[11.5px] text-mute-2">{usuarios.length} cuenta(s) · solo lectura</span>
        </div>
        {usuarios.length === 0 ? (
          <p className="px-4 pb-6 text-[13px] text-mute">No hay cuentas registradas.</p>
        ) : (
          <div className="overflow-x-auto"><table className="table text-[13px]">
            <thead><tr><th className="!pl-4">Nombre</th><th>Correo</th><th>Roles</th><th>Portal</th><th className="!pr-4">Estado</th></tr></thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id}>
                  <td className="!pl-4 text-ink">{u.nombre}</td>
                  <td className="text-mute">{u.correo}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.length === 0 ? <span className="text-mute-3">—</span> : u.roles.map((r) => <span key={r} className="tag tag-neutral">{r}</span>)}
                    </div>
                  </td>
                  <td>{u.accesoPortal ? <span className="tag tag-accent">Con acceso</span> : <span className="text-mute-3">Sin acceso</span>}</td>
                  <td className="!pr-4">{u.activo ? <span className="text-[#1f6b45]">Activa</span> : <span className="text-[#a3312b]">Desactivada</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>

      <section className="panel overflow-hidden">
        <div className="px-4 py-3.5">
          <h5 className="sec-title">Qué puede hacer cada rol</h5>
          <p className="mt-1 mb-0 text-[12px] text-mute">Los permisos se definen en el código (lib/permisos.ts), no en la base: cambiarlos requiere un despliegue.</p>
        </div>
        <div className="overflow-x-auto"><table className="table text-[13px]">
          <thead>
            <tr>
              <th className="!pl-4">Permiso</th>
              {ROLES.map((r) => <th key={r} className="text-center">{ETIQUETA_ROL[r]}</th>)}
            </tr>
          </thead>
          <tbody>
            {modulos.map((m) => (
              <FilasModulo key={m.clave} clave={m.clave} label={m.label} acciones={m.acciones} porRol={porRol} />
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

function FilasModulo({ clave, label, acciones, porRol }: {
  clave: string; label: string; acciones: { clave: string; label: string }[]; porRol: Record<(typeof ROLES)[number], Set<string>>;
}) {
  return (
    <>
      <tr><td colSpan={ROLES.length + 1} className="!pl-4 !pt-3.5 text-[10.5px] tracking-[.08em] text-mute-2 uppercase">{label}</td></tr>
      {acciones.map((a) => (
        <tr key={`${clave}.${a.clave}`}>
          <td className="!pl-4 text-ink-2">{a.label}<div className="text-[11px] text-mute-3">{clave}.{a.clave}</div></td>
          {ROLES.map((r) => (
            <td key={r} className="text-center">
              {porRol[r].has(`${clave}.${a.clave}`)
                ? <span aria-label="Permitido" className="text-[#1f6b45]">●</span>
                : <span aria-label="No permitido" className="text-mute-3">—</span>}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
