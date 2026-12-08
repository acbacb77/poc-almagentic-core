import React from "react";
import { Audio } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { AbsoluteFill, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { Arquitectura, BloqueDemo, CasoUso, Ciclo, Intro, segundosTomas, TarjetaCVE, type Subtitulo, type Toma } from "./Escenas";
import { FPS } from "./tema";
import DUR from "./duraciones.json";

type D = keyof typeof DUR;
const T = (src: string, seg: number, cx: number, cy: number, z0: number, z1 = z0): Toma => ({ src, seg, cx, cy, z0, z1 });

/** Reparte un texto en subtítulos proporcionales a la duración de su locución. */
const subs = (frases: string[], ini: number, dur: number, fin: number): Subtitulo[] => {
  const total = frases.reduce((a, f) => a + f.length, 0);
  let t = ini;
  return frases.map((f, i) => {
    const d = (f.length / total) * dur;
    const s: Subtitulo = [t, i === frases.length - 1 ? fin : t + d, f];
    t += d;
    return s;
  });
};

type Bloque = {
  id: string;
  seg: number;
  voces: [D, number][]; // archivo de voz y segundo de inicio dentro del bloque
  render: () => React.ReactNode;
};

const TRANS = 12; // frames de fundido entre bloques

const tomas = {
  peticion: [T("swagger_antes", 4, 950, 330, 1.3, 1.4), T("issue_form", 4, 955, 560, 1.35, 1.4), T("issue_creada", 3, 770, 560, 1.3, 1.35)],
  triage: [T("triage", 8.8, 770, 620, 1.3, 1.4), T("aprobado", 4, 700, 560, 1.4, 1.55)],
  spec: [T("actions", 2, 1130, 560, 1.35), T("pr55", 4.5, 750, 560, 1.35, 1.45), T("revisor55", 4, 780, 450, 1.45, 1.55), T("merge55", 5, 780, 500, 1.4, 1.45)],
  codigo: [T("pr56", 4, 950, 560, 1.25, 1.35), T("tests56", 4, 700, 600, 1.2, 1.3), T("merge56", 6, 780, 520, 1.35, 1.4)],
  build: [T("supply", 6, 1100, 560, 1.4, 1.5), T("gitops_lista", 4, 1100, 480, 1.45, 1.5), T("pr34", 5, 900, 620, 1.3, 1.4)],
  deploy: [T("merge34", 4, 780, 520, 1.3), T("argo_refresh", 5, 900, 450, 1.3, 1.4), T("argo_sync", 2.93, 900, 450, 1.4), T("argo_ok", 3, 900, 450, 1.4, 1.5), T("swagger_despues", 6.33, 940, 700, 1.25, 1.5)],
  parche: [T("p_pr51", 5, 900, 420, 1.35, 1.4), T("p_merge51", 4, 820, 400, 1.5), T("p_pr32", 5, 1000, 500, 1.2, 1.3), T("p_argo", 3.6, 900, 450, 1.3, 1.35)],
  flujo: [T("flujo", 4, 960, 560, 1.1, 1.2)],
};

const bloques: Bloque[] = [
  { id: "intro", seg: 8, voces: [["intro", 0.4]], render: () => <Intro /> },
  {
    id: "ciclo",
    seg: 16,
    voces: [["ciclo", 0.4]],
    render: () => (
      <Ciclo
        subs={subs(
          ["Cada cambio pasa por ocho etapas en tres repositorios de GitHub.", "Claude Code redacta la especificación y el código, GitHub Actions lo comprueba todo y Argo CD lo despliega en Kubernetes.", "Una persona aprueba en cuatro puntos."],
          0.4, DUR.ciclo, 15.6,
        )}
      />
    ),
  },
  {
    id: "caso1",
    seg: 6,
    voces: [["caso1", 0.5]],
    render: () => (
      <CasoUso n={1} titulo="Nueva funcionalidad" logo="github" quien="Una persona, con la plantilla de petición" origen="Issue creada a mano en el repo app"
        ejemplo="Issue #54 · GET /api/v2/productos/resumen" etapas={[true, true, true, true, true, true, true, true]}
        nota="Recorre el ciclo completo: el agente escribe la spec y el código."
        subs={[[0.5, 5.8, "Primer caso de uso: una funcionalidad nueva, que pide una persona."]]} />
    ),
  },
  {
    id: "peticion",
    seg: segundosTomas(tomas.peticion),
    voces: [["peticion", 0.6]],
    render: () => (
      <BloqueDemo etapa={0} titulo="01 · Petición" hora="8 dic · 12:56" tomas={tomas.peticion}
        subs={subs(["Vamos a verlo en real. Ahora mismo, el Swagger tiene dos rutas.", "Pido una ruta nueva para la API: un resumen del catálogo."], 0.6, DUR.peticion, 10.7)} />
    ),
  },
  {
    id: "triage",
    seg: segundosTomas(tomas.triage),
    voces: [["triage", 0.6]],
    render: () => (
      <BloqueDemo etapa={1} titulo="02 · Triage y decisión" hora="12:57" tomas={tomas.triage}
        subs={subs(["En menos de un minuto, el agente de triage propone tipo, prioridad y criterios de aceptación, y señala las dudas.", "Lo reviso y pongo la etiqueta aprobado."], 0.6, DUR.triage, 12.5)} />
    ),
  },
  {
    id: "spec",
    seg: segundosTomas(tomas.spec),
    voces: [["spec", 0.6]],
    render: () => (
      <BloqueDemo etapa={3} titulo="03 · Spec" hora="13:00" tomas={tomas.spec}
        subs={subs(["La etiqueta lanza a Claude Code en GitHub Actions. Escribe la especificación y abre un pull request.", "Un segundo agente la revisa contra la petición. Yo la leo y la apruebo."], 0.6, DUR.spec, 15.2)} />
    ),
  },
  {
    id: "codigo",
    seg: segundosTomas(tomas.codigo),
    voces: [["codigo", 0.6]],
    render: () => (
      <BloqueDemo etapa={4} titulo="04 · Código" hora="13:04" tomas={tomas.codigo}
        subs={subs(["Con la especificación aprobada, el agente implementa la ruta y 161 líneas de tests.", "Pasan el lint, los tipos y los escaneos de seguridad, y el revisor confirma que cumple la especificación."], 0.6, DUR.codigo, 13.7)} />
    ),
  },
  {
    id: "build",
    seg: segundosTomas(tomas.build),
    voces: [["build", 0.6]],
    render: () => (
      <BloqueDemo etapa={5} titulo="05 · Build y aceptación" hora="13:08" tomas={tomas.build}
        subs={subs(["Al fusionar, se construye la imagen, se prueba y se firma,", "y un bot propone el despliegue en el repositorio de GitOps, que verifica la firma antes de que yo lo apruebe."], 0.6, DUR.build, 14.7)} />
    ),
  },
  {
    id: "deploy",
    seg: segundosTomas(tomas.deploy),
    voces: [["deploy1", 4.3], ["deploy2", 15.1]],
    render: () => (
      <BloqueDemo etapa={7} titulo="06 · Deploy" hora="13:13" tomas={tomas.deploy}
        subs={[
          [0.3, 4.0, "Apruebo el despliegue: cuarta decisión humana."],
          ...subs(["Argo CD sincroniza el clúster y arranca el nuevo pod."], 4.3, DUR.deploy1, 14.9),
          ...subs(["La ruta ya está en staging, documentada en el Swagger.", "De la issue al despliegue, unos 18 minutos."], 15.1, DUR.deploy2, 21.0),
        ]} />
    ),
  },
  {
    id: "caso2",
    seg: 6,
    voces: [["caso2", 0.5]],
    render: () => (
      <CasoUso n={2} titulo="Parche de seguridad" logo="dependabot" quien="Dependabot, sin intervención humana" origen="Vulnerabilidad CVE-2026-126360 en una dependencia"
        ejemplo="PR #51 · opentelemetry-api 1.45.1 → 1.45.2" etapas={[false, false, false, false, true, true, true, true]}
        nota="Dependabot propone el cambio de código; pasa los mismos checks, la misma firma y la misma aprobación."
        subs={[[0.5, 5.8, "Segundo caso de uso: un parche de seguridad, que detecta Dependabot."]]} />
    ),
  },
  {
    id: "parche",
    seg: segundosTomas(tomas.parche),
    voces: [["parche", 0.6]],
    render: () => (
      <BloqueDemo etapa={-1} titulo="Mantenimiento · parche de seguridad" hora="8 dic · 12:08" tomas={tomas.parche} extra={<TarjetaCVE />}
        subs={subs(["El mantenimiento sigue el mismo camino: Dependabot detecta una vulnerabilidad y propone el parche,", "pasa los mismos controles y solo tengo que aprobarlo."], 0.6, DUR.parche, 17.3)} />
    ),
  },
  {
    id: "flujo",
    seg: segundosTomas(tomas.flujo),
    voces: [["cierre1", 0.3]],
    render: () => (
      <BloqueDemo etapa={8} titulo="Flujo ALM" hora="en vivo" tomas={tomas.flujo} subs={[[0.3, 3.9, "Todo queda trazado en GitHub y visible en Flujo ALM."]]} />
    ),
  },
  { id: "arquitectura", seg: 11, voces: [["cierre2", 7.4]], render: () => <Arquitectura subs={[]} /> },
];

const fr = (s: number) => Math.round(s * FPS);
export const duracionTotal = () => bloques.reduce((a, b) => a + fr(b.seg), 0) - TRANS * (bloques.length - 1);

export const Demo: React.FC<{ conVoz: boolean }> = ({ conVoz }) => {
  const { durationInFrames } = useVideoConfig();
  // inicio de cada bloque en la línea de tiempo global (para colocar las voces)
  const inicios: number[] = [];
  bloques.reduce((a, b) => {
    inicios.push(a);
    return a + fr(b.seg) - TRANS;
  }, 0);
  const vocesGlobales = bloques.flatMap((b, i) => b.voces.map(([k, s]) => ({ k, desde: inicios[i] + fr(s), dur: fr(DUR[k]) })));
  return (
    <AbsoluteFill style={{ background: "#f2efe8" }}>
      <TransitionSeries>
        {bloques.flatMap((b, i) => {
          const els = [
            <TransitionSeries.Sequence key={b.id} name={b.id} durationInFrames={fr(b.seg)}>
              {b.render()}
            </TransitionSeries.Sequence>,
          ];
          if (i < bloques.length - 1) {
            els.push(<TransitionSeries.Transition key={`${b.id}-t`} presentation={fade()} timing={linearTiming({ durationInFrames: TRANS })} />);
          }
          return els;
        })}
      </TransitionSeries>
      <Audio
        src={staticFile("musica.wav")}
        volume={(f) => {
          const base = conVoz ? 0.13 : 0.3;
          const hablando = conVoz && vocesGlobales.some((v) => f >= v.desde - 6 && f <= v.desde + v.dur + 6);
          const fin = interpolate(f, [durationInFrames - 2 * FPS, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (hablando ? base * 0.55 : base) * fin;
        }}
      />
      {conVoz
        ? vocesGlobales.map((v, i) => (
            <Sequence key={i} from={v.desde} durationInFrames={v.dur + 2}>
              <Audio src={staticFile(`voz/${v.k}.wav`)} volume={1} />
            </Sequence>
          ))
        : null}
    </AbsoluteFill>
  );
};
