"use client";

import Image from "next/image";
import { useRef, type Ref } from "react";
import { Ondas, type OndasApi } from "./ondas";
import banner from "./assets/banner.jpg";

/** Panel izquierdo: foto del local con velo morado, ondas animadas y mensaje de marca. */
export function PanelMarca({ ondasRef }: { ondasRef: Ref<OndasApi> }) {
  const asideRef = useRef<HTMLElement>(null);
  return (
    <aside className="dl-brand" ref={asideRef} aria-hidden="true">
      <Image className="dl-photo" src={banner} alt="" fill priority sizes="(max-width: 960px) 100vw, 60vw" placeholder="blur" />
      <Ondas ref={ondasRef} targetRef={asideRef} />
      <div className="dl-brand-copy">
        <p className="dl-brand-kicker">Ideas tecnológicas de seguridad</p>
        <h2>Protegemos el retail con tecnología que no se detiene.</h2>
        <p>Accede a la plataforma de Grupo DMC con tu cuenta.</p>
      </div>
    </aside>
  );
}
