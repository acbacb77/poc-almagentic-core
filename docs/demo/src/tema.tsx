import React from "react";
import { continueRender, delayRender, staticFile } from "remotion";
import {
  siArgo,
  siClaude,
  siDependabot,
  siDocker,
  siGithub,
  siGithubactions,
  siKubernetes,
  siPrometheus,
  siPytest,
} from "simple-icons";

export const FPS = 30;

/* Tema v2 «medianoche»: fondo azul noche, acento lima y tres colores de actor. */
export const C = {
  bg: "#0b1124",
  bg2: "#111a33",
  panel: "#16213f",
  line: "#2a3760",
  ink: "#eef2ff",
  soft: "#8f9bbd",
  lima: "#c6f04d",
  persona: "#ffb547",
  personaBg: "rgba(255,181,71,.14)",
  agente: "#a08bff",
  agenteBg: "rgba(160,139,255,.16)",
  maq: "#38d9b0",
  maqBg: "rgba(56,217,176,.13)",
  rojo: "#ff6464",
};
/* Fuentes incrustadas desde public/fonts (OFL y licencia de DejaVu) con nombres propios: así el navegador no
   las busca en el sistema y ningún fotograma se pinta antes de tenerlas (en la v2 el texto parpadeaba). */
export const FONT = "AlmSans, sans-serif";
export const DISP = "AlmDisp, sans-serif";
export const MONO = "AlmMono, monospace";
const espera = delayRender("fuentes");
Promise.all(
  [
    new FontFace("AlmSans", `url(${staticFile("fonts/DMSans.ttf")})`, { weight: "100 1000" }),
    new FontFace("AlmDisp", `url(${staticFile("fonts/Montserrat.ttf")})`, { weight: "100 900" }),
    new FontFace("AlmMono", `url(${staticFile("fonts/DejaVuSansMono.ttf")})`),
  ].map((f) => f.load().then((ff) => document.fonts.add(ff))),
)
  .then(() => continueRender(espera))
  .catch((e) => {
    throw e;
  });

/** Fondo común: azul noche con una retícula tenue y un halo. */
export const Fondo: React.FC = () => (
  <div style={{ position: "absolute", inset: 0, background: `radial-gradient(1200px 700px at 78% 18%, #1b2a5c 0%, ${C.bg} 62%)` }}>
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundImage: `linear-gradient(${C.line}33 1px, transparent 1px), linear-gradient(90deg, ${C.line}33 1px, transparent 1px)`,
        backgroundSize: "64px 64px",
      }}
    />
  </div>
);

const ICONOS = {
  github: siGithub,
  actions: siGithubactions,
  claude: siClaude,
  docker: siDocker,
  argo: siArgo,
  k8s: siKubernetes,
  prom: siPrometheus,
  dependabot: siDependabot,
  pytest: siPytest,
} as const;
export type Icono = keyof typeof ICONOS | "sello";

/** Los logos muy oscuros (GitHub, Actions…) se pintan claros para que se vean sobre el fondo. */
const color = (hex: string) => {
  const n = parseInt(hex, 16);
  const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l < 90 ? C.ink : `#${hex}`;
};

export const Logo: React.FC<{ k: Icono; s: number }> = ({ k, s }) => {
  if (k === "sello") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" style={{ flex: "none" }}>
        <circle cx="12" cy="12" r="10" fill="none" stroke={C.maq} strokeWidth="2.4" />
        <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke={C.maq} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const i = ICONOS[k];
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" style={{ flex: "none" }}>
      <path d={i.path} fill={color(i.hex)} />
    </svg>
  );
};

export const ETAPAS = ["Petición", "Triage", "Decisión", "Spec", "Código", "Build", "Aceptación", "Deploy"];
