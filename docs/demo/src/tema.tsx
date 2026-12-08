import React from "react";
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
export const C = {
  paper: "#f2efe8",
  ink: "#141a24",
  soft: "#5d6470",
  line: "#ddd8cc",
  persona: "#d99a00",
  personaBg: "#fdf0cc",
  agente: "#6a4bd6",
  agenteBg: "#ece6ff",
  maq: "#11806b",
  maqBg: "#d9f1ea",
  rojo: "#c8372d",
  amarillo: "#f5c84b",
};
export const FONT = "Inter, sans-serif";
export const DISP = '"Inter Display", Inter, sans-serif';
export const MONO = '"DejaVu Sans Mono", monospace';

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
      <path d={i.path} fill={`#${i.hex}`} />
    </svg>
  );
};

export const ETAPAS = ["Petición", "Triage", "Decisión", "Spec", "Código", "Build", "Aceptación", "Deploy"];
