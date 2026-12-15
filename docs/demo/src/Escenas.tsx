import React from "react";
import { Video } from "@remotion/media";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  Series,
  staticFile,
  useCurrentFrame,
} from "remotion";
import {
  C,
  DISP,
  ETAPAS,
  FONT,
  Fondo,
  FPS,
  Logo,
  MONO,
  type Icono,
} from "./tema";

const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const suave = Easing.bezier(0.16, 1, 0.3, 1);

/** Aparece desde abajo con opacidad, a partir del segundo `t`. */
const useEntrada = (t: number, d = 0.5) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [t * FPS, (t + d) * FPS], [0, 1], {
    ...cl,
    easing: suave,
  });
  return { opacity: p, translate: `0px ${(1 - p) * 24}px` };
};

const Aparece: React.FC<{
  t: number;
  d?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ t, d, style, children }) => {
  const e = useEntrada(t, d);
  return (
    <div style={{ ...style, opacity: e.opacity, translate: e.translate }}>
      {children}
    </div>
  );
};

export type Subtitulo = [number, number, string];

export const Subtitulos: React.FC<{ lineas: Subtitulo[] }> = ({ lineas }) => {
  const f = useCurrentFrame();
  const s = f / FPS;
  const l = lineas.find(([a, b]) => s >= a && s < b);
  if (!l) return null;
  const op = Math.min(
    interpolate(s, [l[0], l[0] + 0.25], [0, 1], cl),
    interpolate(s, [l[1] - 0.25, l[1]], [1, 0], cl),
  );
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom: 46,
        translate: "-50% 0px",
        maxWidth: 1620,
        width: "max-content",
        textAlign: "center",
        background: C.bg,
        borderLeft: `6px solid ${C.lima}`,
        color: C.ink,
        fontFamily: FONT,
        fontSize: 36,
        lineHeight: 1.35,
        fontWeight: 500,
        padding: "16px 34px",
        borderRadius: 10,
        boxShadow: "0 10px 34px rgba(0,0,0,.45)",
        opacity: op,
      }}
    >
      {l[2]}
    </div>
  );
};

/* ---------------- Intro ---------------- */
export const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const herr: [Icono, string][] = [
    ["github", "GitHub"],
    ["actions", "GitHub Actions"],
    ["claude", "Claude Code"],
    ["docker", "Docker"],
    ["argo", "Argo CD"],
    ["k8s", "Kubernetes"],
    ["prom", "Prometheus"],
  ];
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Fondo />
      <div
        style={{
          position: "absolute",
          left: 160,
          top: 222,
          width: 220,
          height: 8,
          background: C.lima,
          transformOrigin: "left",
          scale: `${interpolate(f, [0, 0.8 * FPS], [0, 1], { ...cl, easing: suave })} 1`,
        }}
      />
      <div style={{ position: "absolute", left: 160, top: 260 }}>
        <Aparece
          t={0.1}
          style={{
            fontSize: 28,
            letterSpacing: ".16em",
            textTransform: "uppercase",
            color: C.soft,
            fontWeight: 600,
          }}
        >
          Prueba de concepto · Trabajo Fin de Máster en IA
        </Aparece>
        <Aparece
          t={0.3}
          style={{
            fontFamily: DISP,
            fontSize: 180,
            fontWeight: 800,
            letterSpacing: "-.035em",
            lineHeight: 1,
            marginTop: 26,
          }}
        >
          Agentic <span style={{ color: C.lima }}>ALM</span>
        </Aparece>
        <Aparece
          t={0.8}
          style={{
            fontSize: 46,
            color: C.soft,
            marginTop: 30,
            maxWidth: 1350,
            lineHeight: 1.3,
          }}
        >
          Un ciclo de vida del software en el que los agentes de IA escriben y
          prueban, y las personas deciden.
        </Aparece>
        <div style={{ display: "flex", gap: 34, marginTop: 70 }}>
          {herr.map(([k, n], i) => (
            <Aparece
              key={k}
              t={1.6 + i * 0.15}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 24,
                fontWeight: 600,
                color: C.soft,
              }}
            >
              <Logo k={k} s={40} />
              {n}
            </Aparece>
          ))}
        </div>
      </div>
      <Aparece
        t={2.4}
        style={{
          position: "absolute",
          right: 96,
          bottom: 70,
          fontFamily: MONO,
          fontSize: 24,
          color: C.soft,
        }}
      >
        github.com/acbacb77
      </Aparece>
    </AbsoluteFill>
  );
};

/* ---------------- Ciclo ---------------- */
export const CICLO: {
  n: string;
  quien: string;
  tipo: "persona" | "agente" | "maq";
  humano?: boolean;
  logos: Icono[];
  prueba: string;
}[] = [
  {
    n: "Petición",
    quien: "persona o alerta",
    tipo: "persona",
    logos: ["github", "prom"],
    prueba: "plantilla validada",
  },
  {
    n: "Triage",
    quien: "agente",
    tipo: "agente",
    logos: ["claude", "actions"],
    prueba: "un script valida la propuesta",
  },
  {
    n: "Decisión",
    quien: "persona",
    tipo: "persona",
    humano: true,
    logos: ["github"],
    prueba: "",
  },
  {
    n: "Spec",
    quien: "agente · aprueba persona",
    tipo: "agente",
    humano: true,
    logos: ["claude", "actions"],
    prueba: "criterios de aceptación",
  },
  {
    n: "Código",
    quien: "agente · aprueba persona",
    tipo: "agente",
    humano: true,
    logos: ["claude", "pytest"],
    prueba: "pytest, ruff, mypy y seguridad",
  },
  {
    n: "Build",
    quien: "workflow",
    tipo: "maq",
    logos: ["docker", "actions", "sello"],
    prueba: "prueba de humo de la imagen",
  },
  {
    n: "Aceptación",
    quien: "bot · aprueba persona",
    tipo: "maq",
    humano: true,
    logos: ["github", "sello"],
    prueba: "verify / images: firma y origen",
  },
  {
    n: "Deploy",
    quien: "Argo CD",
    tipo: "maq",
    logos: ["argo", "k8s"],
    prueba: "sondas /health y alertas",
  },
];
export const chipColor = {
  persona: [C.personaBg, C.persona],
  agente: [C.agenteBg, C.agente],
  maq: [C.maqBg, C.maq],
} as const;

export const Ciclo: React.FC<{ subs: Subtitulo[] }> = ({ subs }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Fondo />
      <Aparece
        t={0}
        style={{
          position: "absolute",
          left: 96,
          top: 60,
          fontSize: 22,
          letterSpacing: ".14em",
          textTransform: "uppercase",
          color: C.soft,
          fontWeight: 600,
        }}
      >
        <b style={{ color: C.lima, marginRight: 14 }}>01</b>El ciclo, sus
        herramientas y sus pruebas
      </Aparece>
      <div
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          top: 140,
          display: "flex",
          gap: 16,
        }}
      >
        {CICLO.map((e, i) => {
          const ring = interpolate(f, [4.2 * FPS, 4.7 * FPS], [0, 1], cl);
          return (
            <Aparece
              key={e.n}
              t={0.4 + i * 0.3}
              style={{ flex: 1, position: "relative" }}
            >
              <div
                style={{
                  height: 250,
                  borderRadius: 16,
                  background: C.panel,
                  border: `2px solid ${C.line}`,
                  display: "flex",
                  flexDirection: "column",
                  padding: "20px 16px",
                  position: "relative",
                }}
              >
                <div style={{ fontFamily: MONO, fontSize: 20, color: C.soft }}>
                  0{i + 1}
                </div>
                <div
                  style={{
                    fontFamily: DISP,
                    fontSize: 32,
                    fontWeight: 700,
                    marginTop: 4,
                  }}
                >
                  {e.n}
                </div>
                <Aparece
                  t={3.2 + i * 0.12}
                  style={{ display: "flex", gap: 10, marginTop: "auto" }}
                >
                  {e.logos.map((k) => (
                    <Logo key={k} k={k} s={40} />
                  ))}
                </Aparece>
                {e.humano ? (
                  <div
                    style={{
                      position: "absolute",
                      inset: -8,
                      border: `5px solid ${C.persona}`,
                      borderRadius: 22,
                      opacity: ring,
                      scale: 0.9 + 0.1 * ring,
                    }}
                  />
                ) : null}
              </div>
              <div style={{ height: 62, marginTop: 16 }}>
                <div
                  style={{
                    display: "inline-flex",
                    padding: "4px 12px",
                    borderRadius: 999,
                    fontSize: 18,
                    fontWeight: 600,
                    background: chipColor[e.tipo][0],
                    color: chipColor[e.tipo][1],
                  }}
                >
                  {e.quien}
                </div>
              </div>
              <Aparece
                t={7.6 + i * 0.2}
                style={{
                  marginTop: 70,
                  height: 140,
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 21,
                  lineHeight: 1.3,
                  fontWeight: 600,
                  background: e.prueba ? C.maqBg : "transparent",
                  border: e.prueba
                    ? `2px solid ${C.maq}55`
                    : `2px dashed ${C.line}`,
                  color: e.prueba ? C.maq : C.soft,
                }}
              >
                {e.prueba || "decisión, no prueba"}
              </Aparece>
            </Aparece>
          );
        })}
      </div>
      <Aparece
        t={7.4}
        style={{
          position: "absolute",
          left: 96,
          top: 500,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: ".1em",
          textTransform: "uppercase",
          color: C.maq,
        }}
      >
        Pruebas en cada etapa
      </Aparece>
      <Subtitulos lineas={subs} />
    </AbsoluteFill>
  );
};

/* ---------------- Bloque de demo real ---------------- */
export type Toma = {
  src: string;
  seg: number;
  cx: number;
  cy: number;
  z0: number;
  z1: number;
};

const Toma: React.FC<{ t: Toma }> = ({ t }) => {
  const f = useCurrentFrame();
  const z = interpolate(f, [0, t.seg * FPS], [t.z0, t.z1], {
    ...cl,
    easing: Easing.inOut(Easing.quad),
  });
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: "hidden" }}>
      <Video
        src={staticFile(`clips/${t.src}.mp4`)}
        muted
        style={{
          position: "absolute",
          left: 0,
          top: 22,
          width: 1920,
          height: 1036,
          transformOrigin: `${t.cx}px ${t.cy}px`,
          scale: z,
        }}
      />
    </AbsoluteFill>
  );
};

export const segundosTomas = (tomas: Toma[]) =>
  tomas.reduce((a, t) => a + t.seg, 0);

export const BloqueDemo: React.FC<{
  etapa: number; // -1 = mantenimiento
  titulo: string;
  hora: string;
  tomas: Toma[];
  subs: Subtitulo[];
  extra?: React.ReactNode;
}> = ({ etapa, titulo, hora, tomas, subs, extra }) => {
  const f = useCurrentFrame();
  const banda = interpolate(
    f,
    [0, 0.35 * FPS, 1.3 * FPS, 1.7 * FPS],
    [0, 1, 1, 0],
    cl,
  );
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Series>
        {tomas.map((t, i) => (
          <Series.Sequence key={i} durationInFrames={Math.round(t.seg * FPS)}>
            <Toma t={t} />
          </Series.Sequence>
        ))}
      </Series>
      {/* Rótulos en su propia capa por encima del vídeo: sin ella, Chrome a veces pinta el vídeo
          (un canvas escalado) encima y el rótulo desaparece en ese fotograma. */}
      <AbsoluteFill
        style={{
          zIndex: 2,
          willChange: "transform",
          transform: "translateZ(0)",
        }}
      >
        {/* chip de etapa y hora real */}
        <div
          style={{
            position: "absolute",
            left: 28,
            top: 30,
            display: "flex",
            gap: 12,
            alignItems: "center",
            background: C.bg,
            color: C.ink,
            border: `2px solid ${C.lima}`,
            borderRadius: 999,
            padding: "10px 22px",
            fontSize: 26,
            fontWeight: 700,
            boxShadow: "0 6px 20px rgba(0,0,0,.35)",
          }}
        >
          {titulo}
          <span
            style={{
              fontFamily: MONO,
              fontWeight: 400,
              fontSize: 20,
              color: C.lima,
            }}
          >
            {hora}
          </span>
        </div>
        {/* seguidor de etapas */}
        <div
          style={{
            position: "absolute",
            right: 28,
            top: 30,
            display: "flex",
            gap: 6,
            background: C.bg,
            borderRadius: 999,
            padding: "8px 10px",
          }}
        >
          {ETAPAS.map((n, i) => (
            <span
              key={n}
              style={{
                fontSize: 16,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 999,
                background: i === etapa ? C.lima : "transparent",
                color:
                  i === etapa
                    ? C.bg
                    : i < etapa || etapa === -1
                      ? C.maq
                      : C.soft,
              }}
            >
              {n}
            </span>
          ))}
        </div>
        {/* banda de entrada de etapa */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 410,
            height: 260,
            background: "rgba(11,17,36,.92)",
            borderTop: `4px solid ${C.lima}`,
            borderBottom: `4px solid ${C.lima}`,
            opacity: banda,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 28,
          }}
        >
          <span
            style={{
              fontFamily: DISP,
              fontSize: 92,
              fontWeight: 800,
              color: C.ink,
              translate: `${(1 - banda) * -40}px 0px`,
            }}
          >
            {titulo}
          </span>
        </div>
        {extra}
        <Subtitulos lineas={subs} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------------- Arquitectura y cierre ---------------- */
const Caja: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  tit: string;
  sub: string;
  logo?: React.ReactNode;
  estilo?: React.CSSProperties;
}> = ({ x, y, w, h, t, tit, sub, logo, estilo }) => (
  <Aparece
    t={t}
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      background: C.panel,
      border: `1.5px solid ${C.line}`,
      borderRadius: 12,
      padding: "10px 16px",
      ...estilo,
    }}
  >
    <div
      style={{
        display: "flex",
        gap: 8,
        alignItems: "center",
        fontSize: 23,
        fontWeight: 700,
      }}
    >
      {logo}
      {tit}
    </div>
    <div style={{ color: C.soft, fontSize: 17, marginTop: 4, lineHeight: 1.3 }}>
      {sub}
    </div>
  </Aparece>
);
const Marco: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  tit: string;
  logo: Icono;
  col: string;
}> = ({ x, y, w, h, t, tit, logo, col }) => (
  <Aparece
    t={t}
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      border: `2px dashed ${col}`,
      borderRadius: 20,
      background: "rgba(255,255,255,.03)",
    }}
  >
    <div
      style={{
        position: "absolute",
        left: 18,
        top: -22,
        background: C.bg2,
        border: `1.5px solid ${col}`,
        borderRadius: 999,
        padding: "2px 14px",
        display: "flex",
        gap: 8,
        alignItems: "center",
        fontSize: 22,
        fontWeight: 700,
        color: col,
      }}
    >
      <Logo k={logo} s={28} />
      {tit}
    </div>
  </Aparece>
);
const RUTAS: [string, number, boolean][] = [
  ["M276,415 C310,415 310,315 350,315", 2.2, false],
  ["M660,315 L720,304", 2.5, false],
  ["M660,480 L720,456", 2.6, false],
  ["M1070,532 C1095,532 1095,355 1120,355", 2.8, false],
  ["M720,532 C690,532 690,640 660,640", 3.0, false],
  ["M505,705 V770 H1370 V275 H1420", 3.2, false],
  ["M1320,355 C1370,355 1370,385 1420,385", 3.5, false],
  ["M1610,315 V345", 3.7, false],
  ["M1610,425 V455", 3.8, false],
  ["M1510,535 V565", 3.9, false],
  ["M1420,620 H1372 V150 H505 V245", 4.1, true],
];

const Ruta: React.FC<{ d: string; t: number; alerta: boolean }> = ({
  d,
  t,
  alerta,
}) => {
  const f = useCurrentFrame();
  const ref = React.useRef<SVGPathElement>(null);
  const [len, setLen] = React.useState(2000);
  React.useLayoutEffect(() => {
    if (ref.current) setLen(ref.current.getTotalLength());
  }, []);
  const p = interpolate(f, [t * FPS, (t + 0.6) * FPS], [0, 1], {
    ...cl,
    easing: suave,
  });
  const u = ((f / FPS - t - 0.4) % 2.6) / 2.6;
  let punto = null;
  if (ref.current && f / FPS > t + 0.4) {
    const pt = ref.current.getPointAtLength(len * u);
    punto = (
      <circle
        cx={pt.x}
        cy={pt.y}
        r={8}
        fill={alerta ? C.rojo : C.agente}
        opacity={0.9}
      />
    );
  }
  return (
    <>
      <path
        ref={ref}
        d={d}
        fill="none"
        stroke={C.soft}
        strokeWidth={2.5}
        strokeDasharray={len}
        strokeDashoffset={len * (1 - p)}
      />
      {punto}
    </>
  );
};

export const Arquitectura: React.FC<{ subs: Subtitulo[] }> = ({ subs }) => {
  const f = useCurrentFrame();
  const lema = interpolate(f, [7.2 * FPS, 7.8 * FPS], [0, 1], {
    ...cl,
    easing: suave,
  });
  const ag = (y: number, t: number, n: string, s: string, l: Icono) => (
    <Caja
      x={720}
      y={y}
      w={350}
      h={68}
      t={t}
      tit={n}
      sub={s}
      logo={<Logo k={l} s={24} />}
      estilo={{ padding: "8px 14px" }}
    />
  );
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Fondo />
      <Aparece
        t={0}
        style={{
          position: "absolute",
          left: 96,
          top: 56,
          fontSize: 22,
          letterSpacing: ".14em",
          textTransform: "uppercase",
          color: C.soft,
          fontWeight: 600,
        }}
      >
        <b style={{ color: C.lima, marginRight: 14 }}>10</b>La arquitectura de
        Agentic ALM
      </Aparece>
      <Aparece
        t={0.3}
        style={{
          position: "absolute",
          right: 96,
          top: 46,
          display: "flex",
          gap: 34,
          fontSize: 22,
          color: C.soft,
        }}
      >
        {[
          ["3", "repos"],
          ["4", "decisiones humanas"],
          ["161", "líneas de tests del agente"],
          ["~18 min", "issue → staging"],
        ].map(([a, b]) => (
          <span key={b}>
            <b style={{ fontFamily: DISP, fontSize: 40, color: C.ink }}>{a}</b>{" "}
            {b}
          </span>
        ))}
      </Aparece>
      <Marco
        x={320}
        y={180}
        w={1030}
        h={560}
        t={0.3}
        tit="GitHub"
        logo="github"
        col={C.soft}
      />
      <Marco
        x={1390}
        y={180}
        w={440}
        h={560}
        t={0.5}
        tit="Clúster Kubernetes"
        logo="k8s"
        col="#5b8cff"
      />
      <Marco
        x={700}
        y={235}
        w={390}
        h={345}
        t={0.9}
        tit="GitHub Actions"
        logo="actions"
        col="#4aa3ff"
      />
      <Caja
        x={96}
        y={360}
        w={180}
        h={110}
        t={0.2}
        tit="Persona"
        sub="pide, responde y aprueba"
        estilo={{ borderColor: C.persona, background: C.personaBg }}
      />
      <Caja
        x={350}
        y={245}
        w={310}
        h={140}
        t={0.7}
        tit="app"
        sub="issues, specs, código, PRs y releases"
      />
      <Caja
        x={350}
        y={410}
        w={310}
        h={140}
        t={0.8}
        tit="core"
        sub="workflows reutilizables, prompts y harness"
      />
      <Caja
        x={350}
        y={575}
        w={310}
        h={130}
        t={0.9}
        tit="gitops"
        sub="estado deseado de staging"
      />
      {ag(270, 1.1, "Triage", "propone, no actúa", "claude")}
      {ag(346, 1.2, "Spec y código", "Claude Code con harness", "claude")}
      {ag(422, 1.3, "Revisor", "compara con la spec", "claude")}
      {ag(498, 1.4, "Build y firma", "Docker, SBOM, cosign", "docker")}
      <Caja
        x={720}
        y={605}
        w={350}
        h={100}
        t={1.5}
        tit="GitHub Apps"
        sub="agente y promotor · token de 1 hora"
        logo={<Logo k="sello" s={24} />}
      />
      <Caja
        x={1120}
        y={300}
        w={200}
        h={110}
        t={1.6}
        tit="GHCR"
        sub="imagen firmada"
        logo={<Logo k="github" s={24} />}
      />
      <Caja
        x={1420}
        y={235}
        w={380}
        h={80}
        t={1.7}
        tit="Argo CD"
        sub="sincroniza gitops"
        logo={<Logo k="argo" s={26} />}
      />
      <Caja
        x={1420}
        y={345}
        w={380}
        h={80}
        t={1.8}
        tit="API en staging"
        sub="poc-almagentic-app"
        logo={<Logo k="k8s" s={26} />}
        estilo={{ borderColor: C.maq }}
      />
      <Caja
        x={1420}
        y={455}
        w={380}
        h={80}
        t={1.9}
        tit="Prometheus"
        sub="y Alertmanager"
        logo={<Logo k="prom" s={26} />}
      />
      <Caja
        x={1420}
        y={565}
        w={180}
        h={110}
        t={2.0}
        tit="puente.py"
        sub="alerta → issue"
      />
      <Caja
        x={1620}
        y={565}
        w={180}
        h={110}
        t={2.1}
        tit="Flujo ALM"
        sub="lee GitHub"
      />
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
      >
        {RUTAS.map(([d, t, a], i) => (
          <Ruta key={i} d={d} t={t} alerta={a} />
        ))}
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 830,
          textAlign: "center",
          fontFamily: DISP,
          fontSize: 50,
          fontWeight: 700,
          opacity: lema,
          translate: `0px ${(1 - lema) * 20}px`,
        }}
      >
        <span style={{ color: C.agente }}>El agente escribe.</span>{" "}
        <span style={{ color: C.maq }}>La máquina comprueba.</span>{" "}
        <span style={{ color: C.persona }}>La persona decide.</span>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 940,
          textAlign: "center",
          fontSize: 26,
          color: C.soft,
          opacity: lema,
        }}
      >
        Agentic ALM · POC del Trabajo Fin de Máster en IA
      </div>
      <Sequence from={0} durationInFrames={Math.round(7 * FPS)}>
        <Subtitulos lineas={subs} />
      </Sequence>
    </AbsoluteFill>
  );
};

/* Tarjeta del CVE para el bloque de mantenimiento */
export const TarjetaCVE: React.FC = () => {
  const e = useEntrada(1.8, 0.5);
  const f = useCurrentFrame();
  const out = interpolate(f, [7.5 * FPS, 8 * FPS], [1, 0], cl);
  return (
    <div
      style={{
        position: "absolute",
        right: 60,
        top: 120,
        width: 560,
        background: C.panel,
        color: C.ink,
        borderRadius: 16,
        border: `2px solid ${C.rojo}`,
        boxShadow: "0 14px 40px rgba(0,0,0,.25)",
        padding: "22px 26px",
        fontFamily: FONT,
        opacity: e.opacity * out,
        translate: e.translate,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 22,
          fontWeight: 700,
          color: C.rojo,
        }}
      >
        <Logo k="dependabot" s={30} /> Alerta de seguridad
      </div>
      <div style={{ fontFamily: MONO, fontSize: 22, marginTop: 12 }}>
        CVE-2026-126360
      </div>
      <div style={{ fontSize: 22, marginTop: 8, lineHeight: 1.4 }}>
        opentelemetry-api <b>1.45.1 → 1.45.2</b>
        <br />
        <span style={{ color: C.soft }}>
          bloqueaba todos los PRs en el check de dependencias
        </span>
      </div>
    </div>
  );
};

/* ---------------- Diapositiva de caso de uso ---------------- */
export const CasoUso: React.FC<{
  n: number;
  titulo: string;
  origen: string;
  quien: string;
  ejemplo: string;
  etapas: boolean[]; // qué etapas recorre
  nota: string;
  logo: Icono;
  subs: Subtitulo[];
}> = ({ n, titulo, origen, quien, ejemplo, etapas, nota, logo, subs }) => {
  const f = useCurrentFrame();
  const barra = interpolate(f, [0, 0.7 * FPS], [0, 1], {
    ...cl,
    easing: suave,
  });
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Fondo />
      <div
        style={{
          position: "absolute",
          left: 160,
          top: 150,
          width: 220,
          height: 8,
          background: C.lima,
          transformOrigin: "left",
          scale: `${barra} 1`,
        }}
      />
      <div style={{ position: "absolute", left: 160, top: 190 }}>
        <Aparece
          t={0.1}
          style={{
            fontSize: 30,
            letterSpacing: ".18em",
            textTransform: "uppercase",
            color: C.lima,
            fontWeight: 700,
          }}
        >
          Caso de uso {n} de 2
        </Aparece>
        <Aparece
          t={0.3}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 30,
            marginTop: 20,
          }}
        >
          <div
            style={{
              background: C.panel,
              border: `2px solid ${C.line}`,
              borderRadius: 24,
              padding: 16,
              display: "flex",
            }}
          >
            <Logo k={logo} s={88} />
          </div>
          <span
            style={{
              fontFamily: DISP,
              fontSize: 104,
              fontWeight: 800,
              letterSpacing: "-.03em",
              lineHeight: 1,
            }}
          >
            {titulo}
          </span>
        </Aparece>
      </div>
      <div
        style={{
          position: "absolute",
          left: 160,
          right: 160,
          top: 470,
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1.3fr",
          gap: 28,
        }}
      >
        {[
          ["Lo inicia", quien],
          ["Origen", origen],
          ["Ejemplo real", ejemplo],
        ].map(([a, b], i) => (
          <Aparece
            key={a}
            t={0.9 + i * 0.25}
            style={{
              background: C.panel,
              border: `1px solid ${C.line}`,
              borderRadius: 16,
              padding: "22px 26px",
            }}
          >
            <div
              style={{
                fontSize: 20,
                letterSpacing: ".12em",
                textTransform: "uppercase",
                color: C.soft,
                fontWeight: 700,
              }}
            >
              {a}
            </div>
            <div
              style={{
                fontSize: 32,
                fontWeight: 600,
                marginTop: 10,
                lineHeight: 1.3,
              }}
            >
              {b}
            </div>
          </Aparece>
        ))}
      </div>
      <Aparece
        t={1.8}
        style={{ position: "absolute", left: 160, right: 160, top: 690 }}
      >
        <div
          style={{
            fontSize: 20,
            letterSpacing: ".12em",
            textTransform: "uppercase",
            color: C.soft,
            fontWeight: 700,
            marginBottom: 14,
          }}
        >
          Etapas que recorre
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {ETAPAS.map((e, i) => (
            <div
              key={e}
              style={{
                flex: 1,
                textAlign: "center",
                padding: "14px 6px",
                borderRadius: 12,
                fontSize: 24,
                fontWeight: 700,
                background: etapas[i] ? C.lima : "transparent",
                color: etapas[i] ? C.bg : C.soft,
                border: etapas[i] ? "none" : `2px dashed ${C.line}`,
                opacity: interpolate(
                  f,
                  [(2 + i * 0.12) * FPS, (2.3 + i * 0.12) * FPS],
                  [0, 1],
                  cl,
                ),
              }}
            >
              {e}
            </div>
          ))}
        </div>
        <div style={{ fontSize: 24, color: C.soft, marginTop: 16 }}>{nota}</div>
      </Aparece>
      <Subtitulos lineas={subs} />
    </AbsoluteFill>
  );
};

/* ---------------- Diapositiva de progreso al final de cada paso ---------------- */
export type PasoProgreso = {
  etapas: number[]; // índices de ETAPAS ya recorridas, en orden
  nuevas: number; // cuántas de las últimas se acaban de completar
  caso: string;
  paso: string;
  claves: string[]; // lo más interesante del paso
  cambio?: Partial<Record<number, { quien: string; logos: Icono[] }>>;
};

export const Progreso: React.FC<PasoProgreso> = ({
  etapas,
  nuevas,
  caso,
  paso,
  claves,
  cambio,
}) => {
  const f = useCurrentFrame();
  const W = 186;
  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Fondo />
      <Aparece
        t={0}
        d={0.3}
        style={{
          position: "absolute",
          left: 96,
          top: 70,
          display: "flex",
          alignItems: "baseline",
          gap: 22,
        }}
      >
        <span
          style={{
            fontSize: 22,
            letterSpacing: ".14em",
            textTransform: "uppercase",
            color: C.soft,
            fontWeight: 700,
          }}
        >
          {caso}
        </span>
        <span style={{ fontFamily: MONO, fontSize: 20, color: C.lima }}>
          {paso}
        </span>
      </Aparece>
      <div
        style={{
          position: "absolute",
          left: 96,
          top: 140,
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
        }}
      >
        {etapas.map((ix, k) => {
          const e = CICLO[ix];
          const c = cambio?.[ix];
          const nueva = k >= etapas.length - nuevas;
          const t = nueva ? 0.35 + (k - (etapas.length - nuevas)) * 0.25 : 0;
          const brillo = nueva
            ? interpolate(f, [(t + 0.2) * FPS, (t + 0.6) * FPS], [0, 1], cl)
            : 0;
          return (
            <React.Fragment key={ix}>
              {k > 0 ? (
                <Aparece
                  t={t}
                  d={0.3}
                  style={{
                    fontFamily: DISP,
                    fontSize: 40,
                    fontWeight: 800,
                    color: nueva ? C.lima : C.line,
                    marginTop: 82,
                  }}
                >
                  ›
                </Aparece>
              ) : null}
              <Aparece
                t={t}
                d={nueva ? 0.45 : 0.2}
                style={{ width: W, position: "relative" }}
              >
                <div
                  style={{
                    height: 220,
                    borderRadius: 16,
                    background: C.panel,
                    border: `2px solid ${nueva ? C.lima : C.line}`,
                    boxShadow: nueva
                      ? `0 0 ${36 * brillo}px ${C.lima}55`
                      : "none",
                    display: "flex",
                    flexDirection: "column",
                    padding: "18px 16px",
                    opacity: nueva ? 1 : 0.72,
                  }}
                >
                  <div
                    style={{
                      fontFamily: MONO,
                      fontSize: 19,
                      color: nueva ? C.lima : C.soft,
                    }}
                  >
                    0{ix + 1}
                  </div>
                  <div
                    style={{
                      fontFamily: DISP,
                      fontSize: 24,
                      fontWeight: 800,
                      marginTop: 4,
                      letterSpacing: "-.02em",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {e.n}
                  </div>
                  <div style={{ display: "flex", gap: 9, marginTop: "auto" }}>
                    {(c?.logos ?? e.logos).map((l) => (
                      <Logo key={l} k={l} s={36} />
                    ))}
                  </div>
                </div>
                <div
                  style={{
                    marginTop: 14,
                    display: "inline-flex",
                    padding: "4px 12px",
                    borderRadius: 999,
                    fontSize: 17,
                    fontWeight: 600,
                    background: chipColor[e.tipo][0],
                    color: chipColor[e.tipo][1],
                  }}
                >
                  {c?.quien ?? e.quien}
                </div>
              </Aparece>
            </React.Fragment>
          );
        })}
      </div>
      <Aparece
        t={0.9}
        style={{
          position: "absolute",
          left: 96,
          top: 520,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          color: C.lima,
        }}
      >
        Lo más interesante
      </Aparece>
      <div
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          top: 575,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        {claves.map((txt, i) => (
          <Aparece
            key={i}
            t={1.1 + i * 0.35}
            style={{
              display: "flex",
              gap: 22,
              alignItems: "center",
              background: C.panel,
              border: `1px solid ${C.line}`,
              borderRadius: 14,
              padding: "20px 28px",
            }}
          >
            <span
              style={{
                fontFamily: DISP,
                fontSize: 30,
                fontWeight: 800,
                color: C.lima,
                width: 30,
              }}
            >
              {i + 1}
            </span>
            <span style={{ fontSize: 34, fontWeight: 500, lineHeight: 1.3 }}>
              {txt}
            </span>
          </Aparece>
        ))}
      </div>
    </AbsoluteFill>
  );
};
