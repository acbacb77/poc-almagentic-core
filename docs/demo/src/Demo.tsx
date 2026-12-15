import React from "react";
import { Audio } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { AbsoluteFill, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { Arquitectura, BloqueDemo, CasoUso, Ciclo, Intro, Progreso, segundosTomas, TarjetaCVE, type PasoProgreso, type Subtitulo, type Toma } from "./Escenas";
import { C, FPS } from "./tema";
import DUR from "./duraciones.json";
import CLIPS from "./clips.json";

type D = keyof typeof DUR;
type K = keyof typeof CLIPS;
/** Toma de una grabación: dura lo que dura su clip (scripts/clips.sh). */
const T = (src: K, cx: number, cy: number, z0: number, z1 = z0): Toma => ({ src, seg: CLIPS[src], cx, cy, z0, z1 });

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
  peticion: [T("swagger_antes", 950, 330, 1.3, 1.4), T("issue_form", 955, 560, 1.35, 1.4), T("issue_creada", 770, 560, 1.3, 1.35)],
  triage: [T("triage", 770, 620, 1.3, 1.4), T("aprobado", 700, 560, 1.4, 1.55)],
  spec: [T("actions", 1130, 560, 1.35), T("pr55", 750, 560, 1.35, 1.45), T("revisor55", 780, 450, 1.45, 1.55), T("merge55", 780, 500, 1.4, 1.45)],
  codigo: [T("pr56", 950, 560, 1.25, 1.35), T("tests56", 700, 600, 1.2, 1.3), T("merge56", 780, 520, 1.35, 1.4)],
  build: [T("supply", 1100, 560, 1.4, 1.5), T("gitops_lista", 1100, 480, 1.45, 1.5), T("pr34", 900, 620, 1.3, 1.4)],
  deploy: [T("merge34", 780, 520, 1.3), T("argo_refresh", 900, 450, 1.3, 1.4), T("argo_sync", 900, 450, 1.4), T("argo_ok", 900, 450, 1.4, 1.5), T("swagger_despues", 940, 700, 1.25, 1.5)],
  parche: [T("p_pr51", 900, 420, 1.35, 1.4), T("p_merge51", 820, 400, 1.5), T("p_pr32", 1000, 500, 1.2, 1.3), T("p_argo", 900, 450, 1.3, 1.35)],
  flujo: [T("flujo", 960, 560, 1.1, 1.2)],
};
const seg = (k: keyof typeof tomas) => segundosTomas(tomas[k]);
const fin = (k: keyof typeof tomas) => seg(k) - 0.3;
const t0 = (k: keyof typeof tomas, n: number) => tomas[k].slice(0, n).reduce((a, t) => a + t.seg, 0);

/* Diapositivas de progreso: el camino recorrido hasta ese paso y lo más interesante. */
const C1 = "Caso 1 · Nueva funcionalidad";
const PROGRESO: Record<string, PasoProgreso> = {
  peticion: { caso: C1, paso: "paso 1 de 6 · 12:56", etapas: [0], nuevas: 1, claves: ["Issue #54, creada con la plantilla de petición", "Pide GET /api/v2/productos/resumen", "Antes del cambio, el Swagger tiene dos rutas"] },
  triage: { caso: C1, paso: "paso 2 de 6 · 12:57", etapas: [0, 1, 2], nuevas: 2, claves: ["Triage en 41 segundos: tipo, prioridad, tamaño, criterios y dudas", "El modelo propone sin herramientas y un script valida lo que publica", "Decisión humana 1: la etiqueta aprobado"] },
  spec: { caso: C1, paso: "paso 3 de 6 · 13:00", etapas: [0, 1, 2, 3], nuevas: 1, claves: ["Claude Code escribe la spec con Spec Kit, dentro de GitHub Actions", "Un segundo agente la revisa contra la petición", "Decisión humana 2: apruebo y fusiono el PR #55"] },
  codigo: { caso: C1, paso: "paso 4 de 6 · 13:04", etapas: [0, 1, 2, 3, 4], nuevas: 1, claves: ["La ruta y 161 líneas de tests en el PR #56", "pytest, ruff, mypy y los escaneos de seguridad, en verde", "Decisión humana 3: apruebo el código"] },
  build: { caso: C1, paso: "paso 5 de 6 · 13:08", etapas: [0, 1, 2, 3, 4, 5, 6], nuevas: 2, claves: ["Imagen construida, probada y firmada con cosign, con SBOM y procedencia", "El bot promotor propone el nuevo digest en gitops#34", "verify / images comprueba la firma y el origen antes de aprobar"] },
  deploy: { caso: C1, paso: "paso 6 de 6 · 13:13", etapas: [0, 1, 2, 3, 4, 5, 6, 7], nuevas: 1, claves: ["Decisión humana 4: apruebo la promoción", "Argo CD sincroniza el clúster y arranca el nuevo pod", "Unos 18 minutos de la issue a staging"] },
  parche: {
    caso: "Caso 2 · Parche de seguridad", paso: "12:08 → 12:13", etapas: [4, 5, 6, 7], nuevas: 4,
    cambio: { 4: { quien: "Dependabot", logos: ["dependabot", "pytest"] } },
    claves: ["CVE-2026-126360 bloqueaba todos los PRs en el check de dependencias", "Dependabot propone opentelemetry-api 1.45.1 → 1.45.2", "Dos decisiones humanas y unos 5 minutos del merge a staging"],
  },
};
const SEG_PROGRESO = 4.3;
const progreso = (k: string): Bloque => ({ id: `progreso-${k}`, seg: SEG_PROGRESO, voces: [], render: () => <Progreso {...PROGRESO[k]} /> });


const bloques: Bloque[] = [
  { id: "intro", seg: 7.4, voces: [["intro", 0.4]], render: () => <Intro /> },
  {
    id: "ciclo",
    seg: 15,
    voces: [["ciclo", 0.4]],
    render: () => (
      <Ciclo
        subs={subs(
          ["Cada cambio pasa por ocho etapas en tres repositorios de GitHub.", "Claude Code redacta la especificación y el código, GitHub Actions lo comprueba todo y Argo CD lo despliega en Kubernetes.", "Una persona aprueba en cuatro puntos."],
          0.4, DUR.ciclo, 14.7,
        )}
      />
    ),
  },
  {
    id: "caso1",
    seg: 5.5,
    voces: [["caso1", 0.5]],
    render: () => (
      <CasoUso n={1} titulo="Nueva funcionalidad" logo="github" quien="Una persona, con la plantilla de petición" origen="Issue creada a mano en el repo app"
        ejemplo="Issue #54 · GET /api/v2/productos/resumen" etapas={[true, true, true, true, true, true, true, true]}
        nota="Recorre el ciclo completo: el agente escribe la spec y el código."
        subs={[[0.5, 5.2, "Primer caso de uso: una funcionalidad nueva, que pide una persona."]]} />
    ),
  },
  {
    id: "peticion",
    seg: seg("peticion"),
    voces: [["peticion", 0.6]],
    render: () => (
      <BloqueDemo etapa={0} titulo="01 · Petición" hora="8 dic · 12:56" tomas={tomas.peticion}
        subs={subs(["Vamos a verlo en real. Ahora mismo, el Swagger tiene dos rutas.", "Pido una ruta nueva para la API: un resumen del catálogo."], 0.6, DUR.peticion, fin("peticion"))} />
    ),
  },
  progreso("peticion"),
  {
    id: "triage",
    seg: seg("triage"),
    voces: [["triage", 0.6]],
    render: () => (
      <BloqueDemo etapa={1} titulo="02 · Triage y decisión" hora="12:57" tomas={tomas.triage}
        subs={subs(["En menos de un minuto, el agente de triage propone tipo, prioridad y criterios de aceptación, y señala las dudas.", "Lo reviso y pongo la etiqueta aprobado."], 0.6, DUR.triage, fin("triage"))} />
    ),
  },
  progreso("triage"),
  {
    id: "spec",
    seg: seg("spec"),
    voces: [["spec", 0.6]],
    render: () => (
      <BloqueDemo etapa={3} titulo="03 · Spec" hora="13:00" tomas={tomas.spec}
        subs={subs(["La etiqueta lanza a Claude Code en GitHub Actions. Escribe la especificación y abre un pull request.", "Un segundo agente la revisa contra la petición. Yo la leo y la apruebo."], 0.6, DUR.spec, fin("spec"))} />
    ),
  },
  progreso("spec"),
  {
    id: "codigo",
    seg: seg("codigo"),
    voces: [["codigo", 0.6]],
    render: () => (
      <BloqueDemo etapa={4} titulo="04 · Código" hora="13:04" tomas={tomas.codigo}
        subs={subs(["Con la especificación aprobada, el agente implementa la ruta y 161 líneas de tests.", "Pasan el lint, los tipos y los escaneos de seguridad, y el revisor confirma que cumple la especificación."], 0.6, DUR.codigo, fin("codigo"))} />
    ),
  },
  progreso("codigo"),
  {
    id: "build",
    seg: seg("build"),
    voces: [["build", 0.6]],
    render: () => (
      <BloqueDemo etapa={5} titulo="05 · Build y aceptación" hora="13:08" tomas={tomas.build}
        subs={subs(["Al fusionar, se construye la imagen, se prueba y se firma,", "y un bot propone el despliegue en el repositorio de GitOps, que verifica la firma antes de que yo lo apruebe."], 0.6, DUR.build, fin("build"))} />
    ),
  },
  progreso("build"),
  {
    id: "deploy",
    seg: seg("deploy"),
    voces: [["deploy1", t0("deploy", 1) + 0.1], ["deploy2", t0("deploy", 4) + 0.1]],
    render: () => (
      <BloqueDemo etapa={7} titulo="06 · Deploy" hora="13:13" tomas={tomas.deploy}
        subs={[
          [0.3, t0("deploy", 1), "Apruebo el despliegue: cuarta decisión humana."],
          ...subs(["Argo CD sincroniza el clúster y arranca el nuevo pod."], t0("deploy", 1) + 0.1, DUR.deploy1, t0("deploy", 4)),
          ...subs(["La ruta ya está en staging, documentada en el Swagger.", "De la issue al despliegue, unos 18 minutos."], t0("deploy", 4) + 0.1, DUR.deploy2, fin("deploy")),
        ]} />
    ),
  },
  progreso("deploy"),
  {
    id: "caso2",
    seg: 5.5,
    voces: [["caso2", 0.5]],
    render: () => (
      <CasoUso n={2} titulo="Parche de seguridad" logo="dependabot" quien="Dependabot, sin intervención humana" origen="Vulnerabilidad CVE-2026-126360 en una dependencia"
        ejemplo="PR #51 · opentelemetry-api 1.45.1 → 1.45.2" etapas={[false, false, false, false, true, true, true, true]}
        nota="Dependabot propone el cambio de código; pasa los mismos checks, la misma firma y la misma aprobación."
        subs={[[0.5, 5.2, "Segundo caso de uso: un parche de seguridad, que detecta Dependabot."]]} />
    ),
  },
  {
    id: "parche",
    seg: seg("parche"),
    voces: [["parche", 0.6]],
    render: () => (
      <BloqueDemo etapa={-1} titulo="Mantenimiento · parche de seguridad" hora="8 dic · 12:08" tomas={tomas.parche} extra={<TarjetaCVE />}
        subs={subs(["El mantenimiento sigue el mismo camino: Dependabot detecta una vulnerabilidad y propone el parche,", "pasa los mismos controles y solo tengo que aprobarlo."], 0.6, DUR.parche, fin("parche"))} />
    ),
  },
  progreso("parche"),
  {
    id: "flujo",
    seg: seg("flujo"),
    voces: [["cierre1", 0.3]],
    render: () => (
      <BloqueDemo etapa={8} titulo="Flujo ALM" hora="en vivo" tomas={tomas.flujo} subs={subs(["Todo queda trazado en GitHub", "y visible desde la herramienta que he creado para supervisar el flujo del ALM."], 0.3, DUR.cierre1, fin("flujo"))} />
    ),
  },
  { id: "arquitectura", seg: 11.8, voces: [["cierre2", 7.4]], render: () => <Arquitectura subs={[]} /> },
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
    <AbsoluteFill style={{ background: C.bg }}>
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
