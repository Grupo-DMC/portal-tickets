import type { Metadata } from "next";
import { headers } from "next/headers";
import { FormClave } from "@/components/dmc/cuenta/contrasena";
import { FormDatos } from "@/components/dmc/cuenta/datos";
import { Perfil } from "@/components/dmc/cuenta/perfil";
import { Sesiones } from "@/components/dmc/cuenta/sesiones";
import { equipoDeAgente, textoMiembroDesde, textoUltimoAcceso } from "@/lib/dmc/cuenta";
import { leerFicha } from "@/lib/dmc/servidor/cuenta";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { rutaFoto } from "@/lib/dmc/servidor/foto";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function Pagina() {
  // datosPortal exige la cuenta de cliente; todo lo demás se lee de ESA cuenta.
  const { sesion, datos, vista } = await datosPortalVista();
  const { usuario } = sesion;
  // «Ver como cliente»: Mi cuenta es de cada persona y aquí no hay ninguna. Nada que editar.
  if (vista) {
    return (
      <div className="cu-wrap">
        <h1 className="tl-h1" style={{ marginBottom: 20 }}>Mi cuenta</h1>
        <p className="vb-aviso">
          <b>Solo lectura</b>
          Mi cuenta muestra los datos personales, la contraseña y las sesiones de quien ingresa. En la vista de
          administración de {datos.empresa.nombre} no hay una cuenta de cliente, así que no se muestra ni se puede editar.
        </p>
      </div>
    );
  }
  const titular = { cuentaId: usuario.idReal, clienteId: sesion.clienteId };
  const [ficha, foto, cabeceras] = await Promise.all([
    leerFicha(titular),
    // La foto es un adorno: si no se puede leer, quedan las iniciales.
    rutaFoto(titular).catch(() => undefined),
    headers(),
  ]);
  const guardado = { nombre: usuario.nombre, correo: usuario.correo, telefono: usuario.tel };
  return (
    <div className="cu-wrap">
      <h1 className="tl-h1" style={{ marginBottom: 20 }}>Mi cuenta</h1>
      <Perfil
        r={{
          nombre: usuario.nombre,
          cargo: usuario.cargo,
          correo: usuario.correo,
          foto,
          ultimoAcceso: textoUltimoAcceso(ficha.ultimoAcceso),
          miembroDesde: textoMiembroDesde(ficha.creada),
          empresa: datos.empresa.nombre,
          tiendas: datos.tiendas.filter((t) => t.activa).length,
        }}
      />
      <div className="cu-grid">
        {/* La clave vuelve a armar el formulario cuando cambian los datos guardados. */}
        <FormDatos key={`${guardado.nombre}|${guardado.correo}|${guardado.telefono}`} guardado={guardado} />
        <FormClave correo={usuario.correo} />
      </div>
      <Sesiones equipo={equipoDeAgente(cabeceras.get("user-agent") ?? "")} />
      <p className="cu-pie">Grupo DMC, Ideas Tecnológicas de Seguridad.</p>
    </div>
  );
}
